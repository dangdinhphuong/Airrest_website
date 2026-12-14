import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { env, publicWebUrl } from '../../config/env';
import { localMediaDir, MAX_IMAGE_BYTES } from '../../lib/storage';
import { closeDb, connectDb, db, json, withTransaction } from '../pg';

const SOURCE_ROOT = join(__dirname, '..', '..', '..', 'apps', 'web', 'public', 'images', 'hotel');
const HOTEL_FILES = ['05-ben-ngoai.jpg', '02-sanh.jpg', '04-nha-hang.jpg'] as const;
const ROOM_FILES = ['01-phong-ngu.jpg', '03-phong-tam.jpg'] as const;
const ALL_FILES = [...HOTEL_FILES, ...ROOM_FILES] as const;

function requireR2() {
  const accountId = env.R2_ACCOUNT_ID;
  const accessKeyId = env.R2_ACCESS_KEY_ID;
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY;
  const bucket = env.R2_BUCKET;
  const publicBaseUrl = env.R2_PUBLIC_BASE_URL;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicBaseUrl) {
    throw new Error('R2 chưa được cấu hình đủ R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_BASE_URL');
  }
  return {
    kind: 'r2' as const,
    bucket,
    publicBaseUrl,
    s3: new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}

type StorageTarget =
  | ReturnType<typeof requireR2>
  | { kind: 'local'; root: string; publicBaseUrl: string };

function storageTarget(): StorageTarget {
  if (env.MEDIA_STORAGE === 'local') {
    return {
      kind: 'local',
      root: localMediaDir(),
      publicBaseUrl: `${publicWebUrl}/api/v1/media/files`,
    };
  }
  return requireR2();
}

async function putImage(
  target: StorageTarget,
  key: string,
  body: Buffer,
  sha256: string,
): Promise<boolean> {
  if (target.kind === 'local') {
    const filePath = join(target.root, ...key.split('/'));
    try {
      const existing = await readFile(filePath);
      if (
        existing.length === body.length &&
        createHash('sha256').update(existing).digest('hex') === sha256
      ) {
        return false;
      }
    } catch (error) {
      const e = error as NodeJS.ErrnoException;
      if (e.code !== 'ENOENT') throw error;
    }
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, body);
    return true;
  }

  let same = false;
  try {
    const head = await target.s3.send(new HeadObjectCommand({ Bucket: target.bucket, Key: key }));
    same = head.ContentLength === body.length && head.Metadata?.sha256 === sha256;
  } catch (error) {
    const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (e.name !== 'NotFound' && e.$metadata?.httpStatusCode !== 404) throw error;
  }
  if (same) return false;
  await target.s3.send(new PutObjectCommand({
    Bucket: target.bucket,
    Key: key,
    Body: body,
    ContentType: 'image/jpeg',
    Metadata: { sha256 },
  }));
  return true;
}

function stableUuid(input: string): string {
  const chars = createHash('sha256').update(input).digest('hex').slice(0, 32).split('');
  chars[12] = '5';
  chars[16] = ((parseInt(chars[16]!, 16) & 0x3) | 0x8).toString(16);
  const h = chars.join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function objectKey(hotelCode: string, file: string): string {
  const folder = ROOM_FILES.includes(file as (typeof ROOM_FILES)[number]) ? 'rooms' : 'hotels';
  const uuid = stableUuid(`airrest-demo-hotel-image:${hotelCode}:${file}`);
  return `${folder}/${new Date().getUTCFullYear()}/${uuid}.jpg`;
}

async function main() {
  const target = storageTarget();
  const dirs = (await readdir(SOURCE_ROOT, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  if (!dirs.length) throw new Error(`Không tìm thấy thư mục ảnh tại ${SOURCE_ROOT}`);

  await connectDb();
  try {
    const hotels = (await db.query<{ id: string; code: string; name: string }>(
      'SELECT id, code, name FROM hotels ORDER BY code',
    )).rows;
    const byName = new Map(hotels.map((hotel) => [hotel.name, hotel]));
    const plans: Array<{ hotelId: string; code: string; name: string; hotelKeys: string[]; roomKeys: string[] }> = [];
    let uploaded = 0;
    let unchanged = 0;

    for (const dir of dirs) {
      const hotel = byName.get(dir.name);
      if (!hotel) throw new Error(`Không có khách sạn trong DB khớp thư mục ảnh: ${dir.name}`);
      const keys = new Map<string, string>();
      for (const file of ALL_FILES) {
        const path = join(SOURCE_ROOT, dir.name, file);
        const info = await stat(path);
        if (!info.isFile()) throw new Error(`Thiếu ảnh ${path}`);
        if (info.size > MAX_IMAGE_BYTES) throw new Error(`Ảnh vượt 5 MB: ${path}`);
        const body = await readFile(path);
        const sha256 = createHash('sha256').update(body).digest('hex');
        const key = objectKey(hotel.code, file);
        if (await putImage(target, key, body, sha256)) uploaded++;
        else unchanged++;
        keys.set(file, key);
      }
      plans.push({
        hotelId: hotel.id,
        code: hotel.code,
        name: hotel.name,
        hotelKeys: [...HOTEL_FILES, ...ROOM_FILES].map((file) => keys.get(file)!),
        roomKeys: ROOM_FILES.map((file) => keys.get(file)!),
      });
    }

    await withTransaction(async (tx) => {
      for (const plan of plans) {
        await tx.query('UPDATE hotels SET images = $2::jsonb, updated_at = now() WHERE id = $1', [plan.hotelId, json(plan.hotelKeys)]);
        await tx.query('UPDATE room_types SET images = $2::jsonb, updated_at = now() WHERE hotel_id = $1', [plan.hotelId, json(plan.roomKeys)]);
        await tx.query('UPDATE rooms SET images = $2::jsonb, updated_at = now() WHERE hotel_id = $1', [plan.hotelId, json(plan.roomKeys)]);
      }
    });

    const verified = (await db.query<{ hotels: number; roomTypes: number; rooms: number }>(
      `SELECT
         (SELECT count(*)::int FROM hotels WHERE jsonb_array_length(images) > 0) AS hotels,
         (SELECT count(*)::int FROM room_types WHERE jsonb_array_length(images) > 0) AS room_types,
         (SELECT count(*)::int FROM rooms WHERE jsonb_array_length(images) > 0) AS rooms`,
    )).rows[0]!;
    console.log(JSON.stringify({
      sourceHotels: dirs.length,
      objects: plans.length * ALL_FILES.length,
      uploaded,
      unchanged,
      updated: verified,
      storage: target.kind,
      publicBaseUrl: target.publicBaseUrl,
    }));
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
