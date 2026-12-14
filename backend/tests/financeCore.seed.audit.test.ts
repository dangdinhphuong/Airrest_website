import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupFinanceCoreSeed, FIS01_IDS, seedFinanceCore } from '../database/scripts/seedFinanceCore';
import { closeDb, db, freshDb } from './support/db';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;

async function counts() {
  return (
    await db.query<{ entities: number; periods: number; events: number; journals: number; lines: number; audits: number; outbox: number }>(
      `SELECT
         (SELECT count(*) FROM finance_legal_entities)::int AS entities,
         (SELECT count(*) FROM finance_periods)::int AS periods,
         (SELECT count(*) FROM finance_events)::int AS events,
         (SELECT count(*) FROM finance_journals)::int AS journals,
         (SELECT count(*) FROM finance_journal_lines)::int AS lines,
         (SELECT count(*) FROM finance_audit_events)::int AS audits,
         (SELECT count(*) FROM finance_outbox)::int AS outbox`,
    )
  ).rows[0]!;
}

run('FIS-01 seed validation audit', () => {
  beforeAll(async () => freshDb());
  afterAll(async () => closeDb());

  it('SEED-AUD-01 seed rerun is reproducible, balanced, scoped and cleanup removes all seed rows', async () => {
    const first = await seedFinanceCore();
    expect(first.duplicateReplayRejected).toBe(1);
    expect(first.unbalancedRejected).toBe(1);
    const expected = { entities: 2, periods: 3, events: 4, journals: 3, lines: 6, audits: 4, outbox: 3 };
    expect(await counts()).toEqual(expected);

    const balance = (
      await db.query<{ debit: number; credit: number }>(
        'SELECT sum(debit_minor)::bigint AS debit, sum(credit_minor)::bigint AS credit FROM finance_journal_lines',
      )
    ).rows[0]!;
    expect(balance.debit).toBe(balance.credit);

    const role = `fis_seed_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const password = `P-${randomUUID()}`;
    await db.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password.replaceAll("'", "''")}'`);
    await db.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await db.query(`GRANT SELECT ON finance_legal_entities, finance_periods, finance_events, finance_journals, finance_journal_lines, finance_audit_events, finance_outbox TO ${role}`);
    const url = new URL(process.env.DATABASE_URL!);
    url.username = role;
    url.password = password;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    try {
      await client.query(`SET app.finance_legal_entity_id = '${FIS01_IDS.entityA}'`);
      expect((await client.query('SELECT id FROM finance_events')).rowCount).toBe(3);
      await client.query(`SET app.finance_legal_entity_id = '${FIS01_IDS.entityB}'`);
      expect((await client.query('SELECT id FROM finance_events')).rowCount).toBe(1);
    } finally {
      await client.end();
      await db.query(`REVOKE ALL PRIVILEGES ON finance_legal_entities, finance_periods, finance_events, finance_journals, finance_journal_lines, finance_audit_events, finance_outbox FROM ${role}`);
      await db.query(`REVOKE USAGE ON SCHEMA public FROM ${role}`);
      await db.query(`DROP ROLE ${role}`);
    }

    await seedFinanceCore();
    expect(await counts()).toEqual(expected);

    await cleanupFinanceCoreSeed();
    expect(await counts()).toEqual({ entities: 0, periods: 0, events: 0, journals: 0, lines: 0, audits: 0, outbox: 0 });
  });
});
