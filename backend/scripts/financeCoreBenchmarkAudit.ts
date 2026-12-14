import { mkdtempSync, rmSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir, totalmem, freemem, cpus } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import EmbeddedPostgres from 'embedded-postgres';

type TierResult = {
  journals: number;
  concurrency: number;
  elapsedMs: number;
  throughputPerSec: number;
  latencyMs: { p50: number; p95: number; p99: number; max: number };
  cpuMs: { user: number; system: number };
  nodeRssBytes: { start: number; peak: number; end: number };
  hostFreeMemBytes: { start: number; end: number };
  counts: { events: number; journals: number; lines: number; audits: number; outbox: number };
  balance: { debit: number; credit: number; delta: number };
  errors: number;
};

const arg = (name: string): string | undefined => {
  const prefix = `--${name}=`;
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length);
};

const percentile = (sorted: number[], p: number): number => {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[index]!;
};

async function main(): Promise<void> {
  const requestedTiers = (arg('tiers') ?? '100,10000,100000')
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((value) => Number.isInteger(value) && value > 0);
  const concurrency = Number(arg('concurrency') ?? '12');
  const output = resolve(arg('output') ?? join(process.cwd(), 'finance-core-benchmark-audit.json'));
  const pgDir = mkdtempSync(join(tmpdir(), 'airrest-fis01-bench-pg-'));
  const port = 56000 + Math.floor(Math.random() * 500);
  const pg = new EmbeddedPostgres({
    databaseDir: pgDir,
    user: 'postgres',
    password: 'postgres',
    port,
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => undefined,
    onError: () => undefined,
  });

  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = `postgres://postgres:postgres@localhost:${port}/airrest_bench`;
  process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-test-secret-test-secret';
  process.env.DATA_ENC_KEY = process.env.DATA_ENC_KEY ?? 'test-data-key-test-data-key';
  process.env.R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID ?? 'testaccount';
  process.env.R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID ?? 'testkey';
  process.env.R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY ?? 'testsecret';
  process.env.R2_BUCKET = process.env.R2_BUCKET ?? 'test-bucket';
  process.env.R2_PUBLIC_BASE_URL = process.env.R2_PUBLIC_BASE_URL ?? 'https://pub-test.r2.dev';
  process.env.SEPAY_ENABLED = 'true';
  process.env.SEPAY_MODE = 'mock';
  process.env.LOG_LEVEL = 'silent';

  await pg.initialise();
  await pg.start();
  await pg.createDatabase('airrest_bench');

  const { connectDb, closeDb, db } = await import('../database/pg');
  const { resetDatabaseForTest } = await import('../database/migrate');
  const { postFinancialJournal } = await import('../services/finance/core');

  const results: TierResult[] = [];
  try {
    await connectDb();
    await resetDatabaseForTest();

    for (const journals of requestedTiers) {
      await db.query(`TRUNCATE TABLE finance_outbox, finance_audit_events, finance_journal_lines, finance_journals,
        finance_events, finance_periods, finance_legal_entities RESTART IDENTITY CASCADE`);
      const entityId = randomUUID();
      const periodId = randomUUID();
      await db.query('INSERT INTO finance_legal_entities (id, entity_ref, display_name) VALUES ($1,$2,$3)', [entityId, `BENCH-${journals}-${entityId}`, `Benchmark ${journals}`]);
      await db.query(
        `INSERT INTO finance_periods (id, legal_entity_id, period_key, starts_on, ends_on, status)
         VALUES ($1,$2,$3,'2026-01-01','2026-12-31','OPEN')`,
        [periodId, entityId, `BENCH-${journals}`],
      );

      const latencies = new Array<number>(journals);
      let next = 0;
      let errors = 0;
      const rssStart = process.memoryUsage().rss;
      let rssPeak = rssStart;
      const hostFreeStart = freemem();
      const cpuStart = process.cpuUsage();
      const started = performance.now();
      const monitor = setInterval(() => {
        rssPeak = Math.max(rssPeak, process.memoryUsage().rss);
      }, 50);

      const worker = async () => {
        for (;;) {
          const index = next++;
          if (index >= journals) return;
          const amount = 100_000 + (index % 10_000);
          const t0 = performance.now();
          try {
            await postFinancialJournal({
              event: {
                legalEntityId: entityId,
                eventType: 'FIS01.BENCHMARK_POST',
                sourceType: 'BENCHMARK',
                sourceId: `BENCH-${journals}-${index}`,
                idempotencyKey: `bench-${journals}-${index}`,
                payload: { amountMinor: amount, index },
                occurredAt: new Date('2026-06-01T00:00:00Z'),
                effectiveAt: new Date('2026-06-01T00:00:00Z'),
              },
              financePeriodId: periodId,
              lines: [
                { accountCode: 'BENCH.DR', currency: 'VND', debitMinor: amount },
                { accountCode: 'BENCH.CR', currency: 'VND', creditMinor: amount },
              ],
              actor: { type: 'BENCHMARK' },
            });
          } catch (error) {
            errors += 1;
            if (errors <= 3) console.error(error);
          } finally {
            latencies[index] = performance.now() - t0;
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(concurrency, journals) }, () => worker()));
      clearInterval(monitor);
      const elapsedMs = performance.now() - started;
      const cpu = process.cpuUsage(cpuStart);
      const rssEnd = process.memoryUsage().rss;
      rssPeak = Math.max(rssPeak, rssEnd);
      const hostFreeEnd = freemem();
      const sorted = [...latencies].sort((a, b) => a - b);
      const counts = (
        await db.query<{ events: number; journals: number; lines: number; audits: number; outbox: number }>(
          `SELECT
            (SELECT count(*) FROM finance_events)::int AS events,
            (SELECT count(*) FROM finance_journals)::int AS journals,
            (SELECT count(*) FROM finance_journal_lines)::int AS lines,
            (SELECT count(*) FROM finance_audit_events)::int AS audits,
            (SELECT count(*) FROM finance_outbox)::int AS outbox`,
        )
      ).rows[0]!;
      const balance = (
        await db.query<{ debit: number; credit: number }>(
          `SELECT COALESCE(sum(debit_minor),0)::bigint AS debit, COALESCE(sum(credit_minor),0)::bigint AS credit
           FROM finance_journal_lines WHERE legal_entity_id = $1`,
          [entityId],
        )
      ).rows[0]!;
      const result: TierResult = {
        journals,
        concurrency,
        elapsedMs: Number(elapsedMs.toFixed(3)),
        throughputPerSec: Number((journals / (elapsedMs / 1000)).toFixed(3)),
        latencyMs: {
          p50: Number(percentile(sorted, 0.50).toFixed(3)),
          p95: Number(percentile(sorted, 0.95).toFixed(3)),
          p99: Number(percentile(sorted, 0.99).toFixed(3)),
          max: Number(sorted[sorted.length - 1]!.toFixed(3)),
        },
        cpuMs: { user: cpu.user / 1000, system: cpu.system / 1000 },
        nodeRssBytes: { start: rssStart, peak: rssPeak, end: rssEnd },
        hostFreeMemBytes: { start: hostFreeStart, end: hostFreeEnd },
        counts,
        balance: { debit: balance.debit, credit: balance.credit, delta: balance.debit - balance.credit },
        errors,
      };
      results.push(result);
      console.log(JSON.stringify(result));
    }

    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify({
      generatedAt: new Date().toISOString(),
      database: 'temporary embedded PostgreSQL',
      node: process.version,
      cpuLogical: cpus().length,
      hostTotalMemBytes: totalmem(),
      tiers: results,
    }, null, 2));
  } finally {
    await closeDb().catch(() => undefined);
    await pg.stop().catch(() => undefined);
    rmSync(pgDir, { recursive: true, force: true });
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
