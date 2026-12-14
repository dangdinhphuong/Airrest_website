import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { SUPPORT_ATTACHMENT, type SupportAttachmentType } from '@airrest/validation';
import { env, publicWebUrl } from '../config/env';
import { AppError } from './errors';

// Cloudflare R2 qua API S3. Trình duyệt tải thẳng lên R2 bằng URL ký sẵn, file không đi qua API.
export const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
export type ImageType = keyof typeof IMAGE_TYPES;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const UPLOAD_URL_TTL_SECONDS = 300;
export const MEDIA_FOLDERS = ['hotels', 'rooms', 'drivers'] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];
const LOCAL_IMAGE_KEY_RE = /^(hotels|rooms|drivers)\/\d{4}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export const isLocalMediaStorage = (): boolean => env.MEDIA_STORAGE === 'local';
export const localMediaDir = (): string => path.resolve(process.cwd(), env.LOCAL_MEDIA_DIR);

const localUploadSignature = (key: string, type: ImageType, expires: number): string =>
  createHmac('sha256', env.DATA_ENC_KEY).update(`${key}\n${type}\n${expires}`).digest('hex');

const sameSignature = (expected: string, actual: string): boolean => {
  if (!/^[0-9a-f]{64}$/i.test(actual)) return false;
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(actual, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
};

const localPathForKey = (key: string): string => {
  if (!LOCAL_IMAGE_KEY_RE.test(key)) {
    throw new AppError(400, 'LOCAL_MEDIA_KEY_INVALID', 'Khóa ảnh local không hợp lệ');
  }
  const root = localMediaDir();
  const target = path.resolve(root, ...key.split('/'));
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (!target.startsWith(prefix)) {
    throw new AppError(400, 'LOCAL_MEDIA_KEY_INVALID', 'Khóa ảnh local không hợp lệ');
  }
  return target;
};

let client: { s3: S3Client; bucket: string } | undefined;
function r2() {
  if (client) return client;
  const { R2_ACCOUNT_ID: acc, R2_ACCESS_KEY_ID: key, R2_SECRET_ACCESS_KEY: secret, R2_BUCKET: bucket } = env;
  if (!acc || !key || !secret || !bucket) throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Chưa cấu hình lưu trữ media (R2_*)');
  client = { bucket, s3: new S3Client({ region: 'auto', endpoint: `https://${acc}.r2.cloudflarestorage.com`, credentials: { accessKeyId: key, secretAccessKey: secret } }) };
  return client;
}

// Khóa object do server đặt (không dùng tên file của client): chống ghi đè và ký tự lạ.
export const newMediaKey = (folder: MediaFolder, type: ImageType): string => `${folder}/${new Date().getUTCFullYear()}/${randomUUID()}.${IMAGE_TYPES[type]}`;

/**
 * URL PUT có chữ ký, hết hạn sau 5 phút, buộc đúng Content-Type đã khai báo.
 * shortcut: kích thước chỉ kiểm theo số client khai (R2 không ép trong URL ký này); chặn thật bằng lifecycle/quota của bucket khi cần.
 */
export async function presignImageUpload(folder: MediaFolder, type: ImageType) {
  const key = newMediaKey(folder, type);
  if (isLocalMediaStorage()) {
    const expires = Math.floor(Date.now() / 1000) + UPLOAD_URL_TTL_SECONDS;
    const signature = localUploadSignature(key, type, expires);
    const query = new URLSearchParams({
      key,
      contentType: type,
      expires: String(expires),
      signature,
    });
    return {
      key,
      uploadUrl: `/api/v1/media/local-upload?${query.toString()}`,
      method: 'PUT' as const,
      headers: { 'Content-Type': type },
      expiresIn: UPLOAD_URL_TTL_SECONDS,
      publicUrl: publicUrl(key),
    };
  }

  const { s3, bucket } = r2();
  const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: type }), { expiresIn: UPLOAD_URL_TTL_SECONDS });
  return { key, uploadUrl, method: 'PUT' as const, headers: { 'Content-Type': type }, expiresIn: UPLOAD_URL_TTL_SECONDS, publicUrl: publicUrl(key) };
}

export async function storeLocalImageUpload(input: {
  key: string;
  contentType: ImageType;
  expires: number;
  signature: string;
  body: Buffer;
}): Promise<{ key: string; size: number; publicUrl: string }> {
  if (!isLocalMediaStorage()) {
    throw new AppError(404, 'LOCAL_MEDIA_DISABLED', 'Lưu ảnh local đang tắt');
  }

  const now = Math.floor(Date.now() / 1000);
  if (input.expires < now) {
    throw new AppError(403, 'LOCAL_MEDIA_UPLOAD_EXPIRED', 'URL upload local đã hết hạn');
  }
  if (input.expires > now + UPLOAD_URL_TTL_SECONDS + 30) {
    throw new AppError(403, 'LOCAL_MEDIA_UPLOAD_INVALID', 'Thời hạn URL upload local không hợp lệ');
  }
  const expected = localUploadSignature(input.key, input.contentType, input.expires);
  if (!sameSignature(expected, input.signature)) {
    throw new AppError(403, 'LOCAL_MEDIA_UPLOAD_INVALID', 'Chữ ký URL upload local không hợp lệ');
  }
  if (input.body.length < 1 || input.body.length > MAX_IMAGE_BYTES) {
    throw new AppError(413, 'LOCAL_MEDIA_FILE_TOO_LARGE', 'Ảnh vượt quá giới hạn cho phép');
  }

  const ext = IMAGE_TYPES[input.contentType];
  if (!input.key.endsWith(`.${ext}`)) {
    throw new AppError(415, 'LOCAL_MEDIA_CONTENT_TYPE_MISMATCH', 'Định dạng ảnh không khớp khóa đã cấp');
  }

  const target = localPathForKey(input.key);
  await mkdir(path.dirname(target), { recursive: true });
  try {
    await writeFile(target, input.body, { flag: 'wx' });
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === 'EEXIST') {
      throw new AppError(409, 'LOCAL_MEDIA_ALREADY_EXISTS', 'Ảnh đã tồn tại');
    }
    throw e;
  }
  return { key: input.key, size: input.body.length, publicUrl: publicUrl(input.key)! };
}

// Tệp đính kèm hỗ trợ của khách (ảnh/video): khóa do server đặt, URL PUT hết hạn sau 5 phút. Kích thước thật được kiểm ở bước xác nhận bằng headMedia.
export async function presignSupportUpload(type: SupportAttachmentType) {
  const { s3, bucket } = r2();
  const key = `support/${new Date().getUTCFullYear()}/${randomUUID()}.${SUPPORT_ATTACHMENT.types[type]}`;
  const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: type }), { expiresIn: UPLOAD_URL_TTL_SECONDS });
  return { key, uploadUrl, method: 'PUT' as const, headers: { 'Content-Type': type }, expiresIn: UPLOAD_URL_TTL_SECONDS };
}

// Kích thước và loại THẬT của object đã tải lên; null nếu chưa có.
export async function headMedia(key: string): Promise<{ size: number; contentType?: string } | null> {
  const { s3, bucket } = r2();
  try {
    const h = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { size: h.ContentLength ?? 0, contentType: h.ContentType };
  } catch (e) {
    const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

// Ảnh khách sạn/phòng/tài xế có thể phục vụ từ local. Support attachment vẫn dùng R2 riêng tư.
export const publicUrl = (key: string): string | undefined => {
  if (isLocalMediaStorage() && LOCAL_IMAGE_KEY_RE.test(key)) {
    return `${publicWebUrl}/api/v1/media/files/${key}`;
  }
  return env.R2_PUBLIC_BASE_URL ? `${env.R2_PUBLIC_BASE_URL}/${key}` : undefined;
};

export async function presignDownload(key: string, expiresIn = 600): Promise<string> {
  const { s3, bucket } = r2();
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn });
}

export async function deleteMedia(key: string): Promise<void> {
  const { s3, bucket } = r2();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

// Dùng cho script kiểm tra kết nối: ghi một object nhỏ, đọc lại, xóa.
export async function roundTripCheck(): Promise<{ bucket: string; ok: boolean }> {
  const { s3, bucket } = r2();
  const key = `healthcheck/${randomUUID()}.txt`;
  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: 'ok', ContentType: 'text/plain' }));
  const got = await (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body?.transformToString();
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  return { bucket, ok: got === 'ok' };
}
