import EmbeddedPostgres from 'embedded-postgres';
import { mkdirSync, existsSync, openSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
const SP = '/tmp/claude-1001/-home-phuongdd-data-portal/d69cc0a5-2543-42e4-b9a8-5a89cc190950/scratchpad';
const dir = join(SP, 'pgdata'); const PG_PORT = 54329;
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
await pg.initialise(); await pg.start(); await pg.createDatabase('airrest_e2e');
const base = { ...process.env, DATABASE_URL: `postgres://postgres:postgres@localhost:${PG_PORT}/airrest_e2e`, DATABASE_SSL: 'false', NODE_ENV: 'development', JWT_SECRET: 'e2e-jwt-secret-e2e-jwt-secret', DATA_ENC_KEY: 'e2e-data-key-e2e-data-key', SEPAY_MODE: 'mock', PUBLIC_WEB_URL: 'http://127.0.0.1:5199', SEPAY_RETURN_URL: 'http://127.0.0.1:5199/payment/result', SEPAY_IPN_URL: 'http://127.0.0.1:3100/api/v1/payments/sepay/ipn', SEPAY_ENABLED: 'true', AI_CHAT_ENABLED: 'false', PORT: '3100', CORS_ORIGINS: 'http://127.0.0.1:5199,http://localhost:5199', LOG_LEVEL: 'warn' };
for (const sc of ['seedSubsidyDemo', 'seedAccounts', 'seedFinanceDemo']) {
  const r = spawnSync('npx', ['tsx', `database/scripts/${sc}.ts`], { env: base, encoding: 'utf8', cwd: process.cwd() });
  console.log(`seed ${sc} exit ${r.status}`); if (r.status) console.log((r.stderr || '').slice(0, 600));
}
const out = (f) => openSync(join(SP, f), 'w');
const api = spawn('npx', ['tsx', 'api/server.ts'], { env: base, stdio: ['ignore', out('api.log'), out('api.log')], cwd: process.cwd() });
const web = spawn('npx', ['vite', '--port', '5199', '--host', '127.0.0.1', '--strictPort'], { env: { ...process.env, VITE_API_BASE_URL: '/', VITE_PROXY_TARGET: 'http://localhost:3100' }, stdio: ['ignore', out('web.log'), out('web.log')], cwd: join(process.cwd(), '..', 'apps', 'web') });
console.log('STACK_STARTED api:3100 web:5199 pg:' + PG_PORT);
const stop = async () => { api.kill(); web.kill(); await pg.stop().catch(() => {}); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
setInterval(() => {}, 1 << 30);
