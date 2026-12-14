import { env } from '../../config/env';
import { db } from '../../database/pg';
import { AppError } from '../../lib/errors';

// Legal entity của finance: env FINANCE_LEGAL_ENTITY_ID, hoặc đúng một entity trong DB (MVP một pháp nhân).
export async function legalEntityId(): Promise<string> {
  if (env.FINANCE_LEGAL_ENTITY_ID) {
    const found = (await db.query<{ id: string }>('SELECT id FROM finance_legal_entities WHERE id = $1', [env.FINANCE_LEGAL_ENTITY_ID])).rows[0];
    if (!found) throw new AppError(503, 'FINANCE_ENTITY_NOT_CONFIGURED', 'FINANCE_LEGAL_ENTITY_ID không tồn tại');
    return found.id;
  }
  const rows = (await db.query<{ id: string }>('SELECT id FROM finance_legal_entities ORDER BY created_at, id LIMIT 2')).rows;
  if (rows.length !== 1) throw new AppError(503, 'FINANCE_ENTITY_NOT_CONFIGURED', 'Cần cấu hình FINANCE_LEGAL_ENTITY_ID khi hệ thống không có đúng một finance legal entity');
  return rows[0]!.id;
}
