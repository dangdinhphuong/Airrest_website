import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const reportsRoot = join(repository, 'docs', 'notification-center', 'poc-001');
const evidenceRoot = join(repository, 'research', 'notification-poc', 'evidence');
const reports = [
  '00_EXECUTIVE_SUMMARY.md',
  '01_ENVIRONMENT_PREFLIGHT.md',
  '02_TEST_ENVIRONMENT.md',
  '03_GUEST_IDENTITY_POC_REPORT.md',
  '04_RLS_SECURITY_TEST_REPORT.md',
  '05_GUEST_SESSION_LIFECYCLE_REPORT.md',
  '06_TRANSACTIONAL_OUTBOX_POC_REPORT.md',
  '07_FAILURE_INJECTION_REPORT.md',
  '08_REALTIME_POC_REPORT.md',
  '09_END_TO_END_POC_REPORT.md',
  '10_PERFORMANCE_BENCHMARK.md',
  '11_ADR_REVALIDATION.md',
  '12_REQUIREMENT_TEST_COVERAGE.md',
  '13_REMAINING_RISKS.md',
  '14_FINAL_REPORT.md',
];
const requiredEvidence = ['results.json', 'sanitized-runtime.log', 'environment-manifest.json', 'database-evidence.json'];
const failures = [];

for (const name of requiredEvidence) {
  if (!existsSync(join(evidenceRoot, name))) failures.push(`Missing evidence ${name}`);
}

const results = JSON.parse(readFileSync(join(evidenceRoot, 'results.json'), 'utf8'));
const environment = JSON.parse(readFileSync(join(evidenceRoot, 'environment-manifest.json'), 'utf8'));
const snapshots = JSON.parse(readFileSync(join(evidenceRoot, 'database-evidence.json'), 'utf8'));
const totals = Object.fromEntries(['PASS', 'FAIL', 'BLOCKED'].map(status => [
  status, results.tests.filter(test => test.status === status).length,
]));

if (results.tests.length !== 46 || totals.PASS !== 36 || totals.FAIL !== 0 || totals.BLOCKED !== 10) {
  failures.push(`Unexpected test totals ${JSON.stringify(totals)}`);
}
if (new Set(results.tests.map(test => test.id)).size !== results.tests.length) failures.push('Duplicate test IDs');
if (environment.database !== 'airrest_notification_poc001' || environment.network !== 'none' || environment.publishedPorts !== 0) {
  failures.push('POC environment guard mismatch');
}
for (let id = 1; id <= 7; id++) {
  const key = `OB-${String(id).padStart(3, '0')}`;
  if (!snapshots.snapshots[key]?.before || !snapshots.snapshots[key]?.after) failures.push(`Missing pre/post DB evidence ${key}`);
}

let checkedLinks = 0;
for (const report of reports) {
  const path = join(reportsRoot, report);
  if (!existsSync(path)) {
    failures.push(`Missing report ${report}`);
    continue;
  }
  const content = readFileSync(path, 'utf8');
  for (const link of content.matchAll(/\]\(([^)]+)\)/g)) {
    const target = link[1].split('#')[0];
    if (!target || /^\w+:/.test(target)) continue;
    checkedLinks++;
    if (!existsSync(resolve(dirname(path), decodeURIComponent(target)))) failures.push(`Broken link in ${report}: ${target}`);
  }
  if (/(?:SUPABASE_SERVICE_ROLE_KEY|JWT_SECRET|DATABASE_URL)\s*[:=]\s*\S+|postgres(?:ql)?:\/\/\S+|sk_[A-Za-z0-9]{20,}/i.test(content)) {
    failures.push(`Potential secret string in ${report}`);
  }
}

const benchmarkDoc = readFileSync(join(reportsRoot, '10_PERFORMANCE_BENCHMARK.md'), 'utf8');
for (const sample of results.metrics.benchmarks) {
  if (!benchmarkDoc.includes(sample.throughput.toFixed(2))) failures.push(`Benchmark documentation stale for ${sample.batch} events`);
}

console.log(JSON.stringify({ reports: reports.length, verifiedLinks: checkedLinks, tests: results.tests.length, totals, missingOrInvalid: failures }, null, 2));
if (failures.length > 0) process.exitCode = 1;
