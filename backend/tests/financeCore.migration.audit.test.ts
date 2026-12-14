import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDb, connectDb, db, withTransaction } from '../database/pg';
import { resetDatabaseForTest, runMigrations } from '../database/migrate';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const migrationsDir = join(__dirname, '..', 'database', 'migrations');

async function resetThrough040(): Promise<void> {
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.query('CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const files = (await readdir(migrationsDir))
    .filter((name) => name.endsWith('.sql') && name.localeCompare('041_financial_core.sql') < 0)
    .sort();
  for (const file of files) {
    const sql = await readFile(join(migrationsDir, file), 'utf8');
    await withTransaction(async (tx) => {
      await tx.query(sql);
      await tx.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
  }
}

run('FIS-01 migration compatibility audit', () => {
  beforeAll(async () => connectDb());
  afterAll(async () => closeDb());

  it('MIG-AUD-01 applies 041 successfully on a clean database', async () => {
    await resetDatabaseForTest();
    const applied = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM schema_migrations WHERE name = '041_financial_core.sql'",
    );
    expect(applied.rows[0]!.n).toBe(1);
    const tables = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n
       FROM information_schema.tables
       WHERE table_schema = 'public'
         AND table_name IN ('finance_legal_entities','finance_periods','finance_events','finance_journals','finance_journal_lines','finance_audit_events','finance_outbox')`,
    );
    expect(tables.rows[0]!.n).toBe(7);
  });

  it('MIG-AUD-02 upgrades a database with existing pre-041 data without changing that data', async () => {
    await resetThrough040();
    const payer = (
      await db.query<{ id: string; code: string; name: string; kind: string; status: string }>(
        "INSERT INTO payers (code, name, kind) VALUES ('AUD041','Audit Existing Payer','AIRLINE') RETURNING id, code, name, kind, status",
      )
    ).rows[0]!;
    const before = JSON.stringify(payer);

    const applied = await runMigrations();
    expect(applied[0]).toBe('041_financial_core.sql');
    expect(applied).toContain('041_financial_core.sql');
    expect(applied.every((name) => name.localeCompare('041_financial_core.sql') >= 0)).toBe(true);

    const after = (
      await db.query<{ id: string; code: string; name: string; kind: string; status: string }>(
        'SELECT id, code, name, kind, status FROM payers WHERE id = $1',
        [payer.id],
      )
    ).rows[0]!;
    expect(JSON.stringify(after)).toBe(before);
    expect(await runMigrations()).toEqual([]);

    const financeRows = await db.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM finance_legal_entities',
    );
    expect(financeRows.rows[0]!.n).toBe(0);
  });
});
