import express, { Router } from 'express';
import { z } from 'zod';
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  isLocalMediaStorage,
  storeLocalImageUpload,
  type ImageType,
} from '../../../lib/storage';
import { AppError } from '../../../lib/errors';

export const localMediaUploadRouter = Router();

const uploadQuery = z.object({
  key: z.string().min(1),
  contentType: z.enum(Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]]),
  expires: z.coerce.number().int().positive(),
  signature: z.string().regex(/^[0-9a-f]{64}$/),
});

const rawImage = express.raw({
  type: Object.keys(IMAGE_TYPES),
  limit: MAX_IMAGE_BYTES,
});

localMediaUploadRouter.put('/', rawImage, async (req, res) => {
  if (!isLocalMediaStorage()) {
    throw new AppError(404, 'LOCAL_MEDIA_DISABLED', 'Lưu ảnh local đang tắt');
  }

  const parsed = uploadQuery.safeParse(req.query);
  if (!parsed.success) {
    throw new AppError(400, 'LOCAL_MEDIA_UPLOAD_INVALID', 'URL upload local không hợp lệ');
  }

  const actualType = (String(req.headers['content-type'] ?? '').split(';', 1)[0] ?? '')
    .trim()
    .toLowerCase();
  if (actualType !== parsed.data.contentType) {
    throw new AppError(415, 'LOCAL_MEDIA_CONTENT_TYPE_MISMATCH', 'Content-Type không khớp URL upload đã cấp');
  }
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    throw new AppError(400, 'LOCAL_MEDIA_EMPTY_FILE', 'Tệp ảnh rỗng hoặc không hợp lệ');
  }

  const out = await storeLocalImageUpload({
    ...parsed.data,
    body: req.body,
  });
  res.status(201).json(out);
});
