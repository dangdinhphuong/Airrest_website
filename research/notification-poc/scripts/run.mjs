import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const root = join(project, 'research/notification-poc');
const evidence = join(root, 'evidence');
const container = 'airrest_notification_poc001_db';
const database = 'airrest_notification_poc001';
const label = 'AIRREST-NOTIFICATION-POC-001';
const image = 'postgres:16-alpine';

const ids = {
  guestA: '10000000-0000-4000-8000-000000000001',
  guestB: '10000000-0000-4000-8000-000000000002',
  userA: '10000000-0000-4000-8000-000000000003',
  userB: '10000000-0000-4000-8000-000000000004',
  partnerA: '10000000-0000-4000-8000-000000000005',
  partnerB: '10000000-0000-4000-8000-000000000006',
  admin: '10000000-0000-4000-8000-000000000007',
  tenantA: '20000000-0000-4000-8000-000000000001',
  tenantB: '20000000-0000-4000-8000-000000000002',
  bookingA: '30000000-0000-4000-8000-000000000001',
  bookingB: '30000000-0000-4000-8000-000000000002',
};
const tests = [];
const findings = [];
const metrics = {};
const timestamp = new Date().toISOString();

function command(args, options = {}) {
  const result = spawnSync('docker', args, {
    encoding: 'utf8', input: options.input, timeout: options.timeout ?? 30000,
    maxBuffer: 8 * 1024 * 1024, windowsHide: true,
  });
  return {
    ok: result.status === 0 && !result.error,
    output: (result.stdout ?? '').trim(),
    error: (result.stderr ?? result.error?.message ?? '').trim().slice(0, 400),
  };
}

function docker(args) {
  const r = command(args);
  if (!r.ok) throw new Error(`Docker command failed (${args[0]} ${args[1] ?? ''}): ${r.error}`);
  return r.output;
}

function assertIsolatedContainer() {
  const name = docker(['inspect', container, '--format', '{{.Name}}']).replace(/^\//, '');
  const actualLabel = docker(['inspect', container, '--format', '{{index .Config.Labels "airrest.poc"}}']);
  const mode = docker(['inspect', container, '--format', '{{.HostConfig.NetworkMode}}']);
  const actualImage = docker(['inspect', container, '--format', '{{.Config.Image}}']);
  const published = docker(['inspect', container, '--format', '{{json .HostConfig.PortBindings}}']);
  if (name !== container || actualLabel !== label || mode !== 'none' || actualImage !== image || !['null', '{}'].includes(published)) {
    throw new Error('POC safety guard rejected container name/label/network/image/port state.');
  }
}

function psql(sql, { allowFailure = false, timeout = 30000 } = {}) {
  assertIsolatedContainer();
  const r = command(['exec', '-i', container, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'poc_admin', '-d', database], { input: sql, timeout });
  if (!r.ok && !allowFailure) throw new Error(`POC SQL failed: ${r.error}`);
  return r;
}

async function psqlAsync(sql) {
  assertIsolatedContainer();
  return await new Promise((done) => {
    const proc = spawn('docker', ['exec', '-i', container, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'poc_admin', '-d', database], { windowsHide: true });
    const chunks = [];
    const errors = [];
    proc.stdout.on('data', (chunk) => chunks.push(chunk));
    proc.stderr.on('data', (chunk) => errors.push(chunk));
    proc.on('error', (err) => done({ ok: false, error: err.message, output: '' }));
    proc.on('close', (code) => done({ ok: code === 0, output: Buffer.concat(chunks).toString('utf8').trim(), error: Buffer.concat(errors).toString('utf8').slice(0, 400) }));
    proc.stdin.end(sql);
  });
}

function checkDatabaseTarget() {
  const r = psql('SELECT current_database(), current_user, current_setting(\'server_version_num\');');
  const [actualDb, actualUser, version] = r.output.split('|');
  if (actualDb !== database || actualUser !== 'poc_admin' || Number(version) < 160000 || Number(version) >= 170000) {
    throw new Error('Database name/user/version mismatch; refusing any POC schema mutation.');
  }
  return { database: actualDb, postgresMajor: 16, user: actualUser };
}

function startContainer() {
  if (!command(['image', 'inspect', image]).ok) {
    throw new Error(`Required cached Docker image ${image} is missing. No image download has been authorized.`);
  }
  if (!command(['container', 'inspect', container]).ok) {
    docker(['run', '-d', '--name', container, '--label', `airrest.poc=${label}`, '--network', 'none',
      '--env', `POSTGRES_DB=${database}`, '--env', 'POSTGRES_USER=poc_admin',
      '--env', 'POSTGRES_HOST_AUTH_METHOD=trust', image]);
  }
  assertIsolatedContainer();
  const inspectStatus = docker(['inspect', container, '--format', '{{.State.Status}}']);
  if (inspectStatus !== 'running') docker(['start', container]);
  for (let i = 0; i < 50; i++) {
    if (command(['exec', container, 'pg_isready', '-U', 'poc_admin', '-d', database]).ok) break;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
  if (!command(['exec', container, 'pg_isready', '-U', 'poc_admin', '-d', database]).ok) throw new Error('Isolated PostgreSQL did not become ready.');
  return checkDatabaseTarget();
}

function record(id, phase, passed, detail, extra = {}) {
  const result = { id, phase, status: passed === null ? 'BLOCKED' : passed ? 'PASS' : 'FAIL', detail, ...extra };
  tests.push(result);
  if (result.status === 'FAIL') findings.push({ id, detail });
  return result;
}

function equal(sql, expected) {
  const actual = psql(sql);
  return actual.ok && actual.output.split('\n').at(-1) === String(expected);
}

function asClient(principal, sql, kind = 'GUEST', tenant = ids.tenantA) {
  const claim = principal ? `SET LOCAL "request.jwt.claim.sub" = '${principal}';` : '';
  return `BEGIN; SET LOCAL ROLE poc001_client; ${claim} SET LOCAL "request.jwt.claim.is_anonymous" = '${kind === 'GUEST' ? 'true' : 'false'}'; SET LOCAL "request.jwt.claim.tenant_id" = '${tenant}'; ${sql} ROLLBACK;`;
}

function seedIdentities() {
  const rows = [
    [ids.guestA, 'GUEST', ids.tenantA], [ids.guestB, 'GUEST', ids.tenantB],
    [ids.userA, 'REGISTERED', ids.tenantA], [ids.userB, 'REGISTERED', ids.tenantB],
    [ids.partnerA, 'PARTNER', ids.tenantA], [ids.partnerB, 'PARTNER', ids.tenantB],
    [ids.admin, 'ADMIN', ids.tenantA],
  ];
  const tuples = rows.map(([id, kind, tenant]) => `('${id}','${kind}','${tenant}')`).join(',');
  psql(`INSERT INTO poc001.principals (id,kind,tenant_id) VALUES ${tuples};
    INSERT INTO poc001.bookings (id,code,owner_id,tenant_id) VALUES
      ('${ids.bookingA}','FAKE-BOOK-A','${ids.guestA}','${ids.tenantA}'),
      ('${ids.bookingB}','FAKE-BOOK-B','${ids.guestB}','${ids.tenantB}');
    INSERT INTO poc001.partner_alerts (tenant_id,label) VALUES ('${ids.tenantA}','A'),('${ids.tenantB}','B');
    INSERT INTO poc001.notification_inbox (event_id,recipient_id,tenant_id) VALUES
      (gen_random_uuid(),'${ids.guestA}','${ids.tenantA}'),(gen_random_uuid(),'${ids.guestA}','${ids.tenantA}'),
      (gen_random_uuid(),'${ids.guestB}','${ids.tenantB}'),(gen_random_uuid(),'${ids.userA}','${ids.tenantA}'),
      (gen_random_uuid(),'${ids.userB}','${ids.tenantB}'),(gen_random_uuid(),'${ids.partnerA}','${ids.tenantA}'),
      (gen_random_uuid(),'${ids.partnerB}','${ids.tenantB}');`);
}

function guestTests() {
  const count = (who, target, kind, tenant) => asClient(who,
    `SELECT count(*) FROM poc001.notification_inbox WHERE recipient_id='${target}';`, kind, tenant);
  record('GI-001','RLS',equal(count(ids.guestA,ids.guestA),2)
    && equal(asClient(ids.guestA,'SELECT count(*) FROM poc001.principals;'),1),'Guest A can read own test inbox and own principal only.');
  record('GI-002','RLS',equal(count(ids.guestA,ids.guestB),0),'Guest A cannot read Guest B inbox.');
  record('GI-003','RLS',equal(asClient(ids.guestA,`WITH changed AS (UPDATE poc001.notification_inbox SET read_at=now() WHERE recipient_id='${ids.guestB}' RETURNING id) SELECT count(*) FROM changed;`),0),'Guest A cannot mark Guest B inbox as read.');
  record('GI-004','RLS',equal(count(ids.guestA,ids.userA),0),'Guest A cannot read registered user inbox.');
  record('GI-005','RLS',equal(count(ids.userA,ids.userB,'REGISTERED'),0),'Registered A cannot read Registered B inbox.');
  record('GI-006','RLS',equal(asClient(null,'SELECT count(*) FROM poc001.notification_inbox;'),0)
    && equal(asClient(null,'SELECT count(*) FROM poc001.principals;'),0),'Missing subject claim yields zero visible rows, including principal inventory.');
  record('GI-007','RLS',equal(asClient(ids.guestA,`SELECT count(*) FROM poc001.notification_inbox WHERE recipient_id='${ids.guestB}';`),0),'Client-chosen target ID does not bypass recipient filter.');
  record('GI-008','RLS',equal(asClient(ids.guestA,'SELECT count(*) FROM poc001.partner_alerts;'),0),'Anonymous claim cannot use registered-only partner alert policy.');
  record('GI-009','RLS',equal(asClient(ids.partnerA,'SELECT count(*) FROM poc001.partner_alerts;','PARTNER',ids.tenantA),1)
    && equal(asClient(ids.partnerB,`SELECT count(*) FROM poc001.partner_alerts WHERE tenant_id='${ids.tenantA}';`,'PARTNER',ids.tenantB),0),'Partner policies isolate tenants in simulated claim context.');
  record('GI-010','RLS',!psql(asClient(ids.guestA,`INSERT INTO poc001.notification_inbox (event_id,recipient_id,tenant_id) VALUES (gen_random_uuid(),'${ids.guestA}','${ids.tenantA}');`),{allowFailure:true}).ok,'Client INSERT without grant is rejected.');
  record('GI-011','AUTH',null,'Supabase/Auth credential expiry, refresh and revocation require a real provider token and environment.');
  record('GI-012','AUTH',null,'Deep-link permission enforcement requires the real HTTP UI/API flow.');
  record('GI-013','RLS',equal(asClient(ids.guestA,`SELECT count(*) FROM poc001.bookings WHERE code='FAKE-BOOK-B';`),0)
    && equal(asClient(null,"SELECT count(*) FROM poc001.bookings WHERE code='FAKE-BOOK-A';"),0),'A booking code alone is insufficient under simulated server-established subject.');
  record('GI-014','RLS',equal(asClient(ids.guestA,"SELECT count(*) FROM poc001.notification_inbox WHERE read_at IS NULL;"),2),'Own unread count is correct.');
  record('GI-015','RLS',equal(asClient(ids.guestA,`WITH changed AS (UPDATE poc001.notification_inbox SET read_at=now() WHERE recipient_id='${ids.guestA}' AND read_at IS NULL RETURNING id) SELECT count(*) FROM changed;`),2),'Authorized mark-read modifies exactly own two rows inside rollback test transaction.');
  const fakeClaim = equal(asClient(ids.guestB,`SELECT count(*) FROM poc001.notification_inbox WHERE recipient_id='${ids.guestB}';`),1);
  findings.push({ id:'GUEST-TRUST-BOUNDARY', detail:'Direct PostgreSQL clients able to set arbitrary request.jwt.claim.* session variables could impersonate principals; only a trusted JWT-auth gateway may set those claims. No Supabase Auth guarantee established.' });
  record('GI-016','AUTH',null,`Provider JWT integrity and client claim-spoof prevention remain unverified (synthetic RLS scenario present=${fakeClaim}).`);
  for (const id of ['GI-017','GI-018','GI-019','GI-020']) record(id,'SESSION',null,'Supabase session persistence, multi-tab refresh, cross-device recovery, conversion/account linking need a real anonymous Auth provider and business approval.');
}

function business(recipient = ids.guestA) {
  const id = randomUUID();
  psql(`INSERT INTO poc001.business_state(id,state,revision,recipient_id,tenant_id) VALUES ('${id}','PENDING',0,'${recipient}','${ids.tenantA}');`);
  return id;
}

function insertEvent(aggregate, recipient = ids.guestA, version = 1, type = 'BOOKING_CONFIRMED', key = randomUUID()) {
  const id = randomUUID();
  psql(`INSERT INTO poc001.notification_outbox(event_id,aggregate_id,aggregate_version,event_type,recipient_id,tenant_id,idempotency_key)
    VALUES ('${id}','${aggregate}',${version},'${type}','${recipient}','${ids.tenantA}','${key}');`);
  return id;
}

function claimSql(worker = 'workerA', size = 10, prefix = '') {
  if (!/^[A-Za-z0-9_-]{1,30}$/.test(worker)) throw new Error('Unsafe test worker label.');
  if (prefix && !/^[A-Za-z0-9_-]{1,80}$/.test(prefix)) throw new Error('Unsafe POC benchmark filter.');
  return `WITH picked AS (
    SELECT event_id FROM poc001.notification_outbox
    WHERE ((status IN ('PENDING','RETRY') AND available_at<=clock_timestamp())
      OR (status='PROCESSING' AND lease_until<=clock_timestamp()))
    ${prefix ? `AND idempotency_key LIKE '${prefix}-%'` : ''}
    ORDER BY created_at,event_id LIMIT ${size} FOR UPDATE SKIP LOCKED
  ) UPDATE poc001.notification_outbox o
    SET status='PROCESSING',attempt_count=attempt_count+1,processing_owner='${worker}',lease_until=clock_timestamp()+interval '5 seconds'
    FROM picked WHERE o.event_id=picked.event_id RETURNING o.event_id;`;
}

function claim(worker, size) {
  const out = psql(claimSql(worker,size)).output;
  return out ? out.split(/\s+/).filter(Boolean) : [];
}

function processClaim(id, worker, { noAck = false, fail = false } = {}) {
  const r = psql(`BEGIN;
    INSERT INTO poc001.notification_inbox(event_id,recipient_id,tenant_id)
      SELECT event_id,recipient_id,tenant_id FROM poc001.notification_outbox
      WHERE event_id='${id}' AND status='PROCESSING' AND processing_owner='${worker}'
      ${fail ? 'AND false' : ''}
      ON CONFLICT(event_id,recipient_id) DO NOTHING;
    ${noAck ? '' : `UPDATE poc001.notification_outbox SET status='DONE',processed_at=clock_timestamp(),lease_until=NULL,processing_owner=NULL WHERE event_id='${id}' AND processing_owner='${worker}';`}
    COMMIT;`);
  return r.ok;
}

function retry(id, worker, maxAttempts = 3) {
  return psql(`UPDATE poc001.notification_outbox
    SET status=CASE WHEN attempt_count>=${maxAttempts} THEN 'DEAD' ELSE 'RETRY' END,
        available_at=clock_timestamp(),lease_until=NULL,processing_owner=NULL,last_error='synthetic failure'
    WHERE event_id='${id}' AND processing_owner='${worker}' RETURNING status;`).output;
}

function stateOf(id) {
  return psql(`SELECT status FROM poc001.notification_outbox WHERE event_id='${id}';`).output;
}

function inboxCount(id) {
  return Number(psql(`SELECT count(*) FROM poc001.notification_inbox WHERE event_id='${id}';`).output);
}

function captureDbState(testId, stage, aggregateId, eventId) {
  metrics.databaseSnapshots ??= {};
  metrics.databaseSnapshots[testId] ??= {};
  const state = psql(`SELECT state || ':' || revision FROM poc001.business_state WHERE id='${aggregateId}';`).output;
  const event = psql(`SELECT status || ':' || attempt_count FROM poc001.notification_outbox WHERE event_id='${eventId}';`).output;
  const recipients = inboxCount(eventId);
  metrics.databaseSnapshots[testId][stage] = { business: state || 'ABSENT', outbox: event || 'ABSENT', recipients };
}

async function outboxTests() {
  const a = business(); const e1 = randomUUID();
  captureDbState('OB-001','before',a,e1);
  psql(`BEGIN; UPDATE poc001.business_state SET state='CONFIRMED',revision=1 WHERE id='${a}' AND state='PENDING';
    INSERT INTO poc001.notification_outbox(event_id,aggregate_id,aggregate_version,event_type,recipient_id,tenant_id,idempotency_key)
    VALUES('${e1}','${a}',1,'BOOKING_CONFIRMED','${ids.guestA}','${ids.tenantA}','tx-${e1}'); COMMIT;`);
  captureDbState('OB-001','after',a,e1);
  record('OB-001','OUTBOX',equal(`SELECT count(*) FROM poc001.business_state WHERE id='${a}' AND state='CONFIRMED' AND revision=1;`,1) && stateOf(e1)==='PENDING','Committed transition and event exist.');

  const b=business(); const e2=randomUUID();
  captureDbState('OB-002','before',b,e2);
  const rejected=psql(`BEGIN; DO $$ BEGIN UPDATE poc001.business_state SET state='CONFIRMED' WHERE id='${b}' AND state='WRONG'; IF NOT FOUND THEN RAISE EXCEPTION 'test transition guard rejected'; END IF; END $$;
    INSERT INTO poc001.notification_outbox(event_id,aggregate_id,aggregate_version,event_type,recipient_id,tenant_id,idempotency_key)
    VALUES('${e2}','${b}',1,'BOOKING_CONFIRMED','${ids.guestA}','${ids.tenantA}','tx-${e2}'); COMMIT;`,{allowFailure:true});
  captureDbState('OB-002','after',b,e2);
  record('OB-002','OUTBOX',!rejected.ok && equal(`SELECT count(*) FROM poc001.notification_outbox WHERE event_id='${e2}';`,0),'Rejected business transition rolls back event.');

  const c=business(); const e3=randomUUID();
  captureDbState('OB-003','before',c,e3);
  const collision=psql(`BEGIN; UPDATE poc001.business_state SET state='CONFIRMED',revision=1 WHERE id='${c}';
    INSERT INTO poc001.notification_outbox(event_id,aggregate_id,aggregate_version,event_type,recipient_id,tenant_id,idempotency_key)
    VALUES('${e3}','${c}',1,'BOOKING_CONFIRMED','${ids.guestA}','${ids.tenantA}','tx-${e1}'); COMMIT;`,{allowFailure:true});
  captureDbState('OB-003','after',c,e3);
  record('OB-003','OUTBOX',!collision.ok && equal(`SELECT count(*) FROM poc001.business_state WHERE id='${c}' AND state='PENDING' AND revision=0;`,1),'Unique-key event insert failure rolls back business update.');

  const d=business(); const e4=randomUUID();
  captureDbState('OB-004','before',d,e4);
  psql(`BEGIN; UPDATE poc001.business_state SET state='CANCELLED',revision=1 WHERE id='${d}';
    INSERT INTO poc001.notification_outbox(event_id,aggregate_id,aggregate_version,event_type,recipient_id,tenant_id,idempotency_key)
    VALUES('${e4}','${d}',1,'BOOKING_CANCELLED','${ids.guestA}','${ids.tenantA}','tx-${e4}'); ROLLBACK;`);
  captureDbState('OB-004','after',d,e4);
  record('OB-004','OUTBOX',equal(`SELECT count(*) FROM poc001.business_state WHERE id='${d}' AND state='PENDING';`,1) && equal(`SELECT count(*) FROM poc001.notification_outbox WHERE event_id='${e4}';`,0),'Explicit transaction rollback leaves no event.');

  const pending=insertEvent(randomUUID());
  captureDbState('OB-005','before',pending,pending);
  record('OB-005','OUTBOX',stateOf(pending)==='PENDING' && inboxCount(pending)===0,'Event persists with no running consumer.');
  captureDbState('OB-005','after',pending,pending);
  captureDbState('OB-006','before',pending,pending);
  const got=claim('ob6',50); got.forEach(id=>processClaim(id,'ob6'));
  captureDbState('OB-006','after',pending,pending);
  record('OB-006','OUTBOX',stateOf(pending)==='DONE' && inboxCount(pending)===1,'Previously pending event processed when consumer starts.');

  const uncommitted=randomUUID();const agg=randomUUID();
  captureDbState('OB-007','before',agg,uncommitted);
  const sleeper=psqlAsync(`BEGIN;
    INSERT INTO poc001.notification_outbox(event_id,aggregate_id,aggregate_version,event_type,recipient_id,tenant_id,idempotency_key)
    VALUES('${uncommitted}','${agg}',1,'BOOKING_CONFIRMED','${ids.guestA}','${ids.tenantA}','tx-${uncommitted}');
    SELECT pg_sleep(1.2); ROLLBACK;`);
  await new Promise(ok=>setTimeout(ok,300));
  const invisible=equal(`SELECT count(*) FROM poc001.notification_outbox WHERE event_id='${uncommitted}';`,0);
  await sleeper;
  captureDbState('OB-007','after',agg,uncommitted);
  record('OB-007','OUTBOX',invisible && stateOf(uncommitted)==='','Uncommitted event remains invisible and rollback clears it.');

  const crashed=insertEvent(randomUUID()); const picked=claim('beforeCrash',50);
  const hasCrash=picked.includes(crashed);
  psql(`UPDATE poc001.notification_outbox SET lease_until=clock_timestamp()-interval '1 second' WHERE event_id='${crashed}' AND processing_owner='beforeCrash';`);
  const recovered=claim('afterCrash',50);
  recovered.forEach(id=>processClaim(id,'afterCrash'));
  record('OB-008','RECOVERY',hasCrash && recovered.includes(crashed) && inboxCount(crashed)===1,'Lease expiry reclaims event after simulated pre-insert crash.');

  const crashAck=insertEvent(randomUUID());
  const claimed=claim('beforeAck',50);
  processClaim(crashAck,'beforeAck',{noAck:true});
  psql(`UPDATE poc001.notification_outbox SET lease_until=clock_timestamp()-interval '1 second' WHERE event_id='${crashAck}';`);
  const afterAck=claim('afterAck',50); afterAck.forEach(id=>processClaim(id,'afterAck'));
  record('OB-009','RECOVERY',claimed.includes(crashAck) && afterAck.includes(crashAck) && inboxCount(crashAck)===1 && stateOf(crashAck)==='DONE','Crash after recipient commit before ACK does not duplicate recipient row.');
  processClaim(crashAck,'afterAck');
  record('OB-010','OUTBOX',inboxCount(crashAck)===1,'Repeated delivery has idempotent recipient effect.');

  const race=insertEvent(randomUUID(),ids.guestA,1,'BOOKING_CONFIRMED',`race-${randomUUID()}`);
  const [w1,w2]=await Promise.all([psqlAsync(claimSql('race1',1,'race')),psqlAsync(claimSql('race2',1,'race'))]);
  const rids=[...w1.output.split(/\s+/),...w2.output.split(/\s+/)].filter(x=>x===race);
  record('OB-011','RECOVERY',w1.ok&&w2.ok&&rids.length===1,'Two concurrent workers claim one event exactly once within lease.',{claims:rids.length});
  if (w1.output.includes(race)) processClaim(race,'race1');
  else if (w2.output.includes(race)) processClaim(race,'race2');

  const transient=insertEvent(randomUUID());
  const stopped=docker(['stop', '-t', '2',container])===container;
  const dbDown=!command(['exec',container,'pg_isready','-U','poc_admin','-d',database]).ok;
  docker(['start',container]);
  for(let i=0;i<50;i++) {
    if(command(['exec',container,'pg_isready','-U','poc_admin','-d',database]).ok) break;
    await new Promise(ok=>setTimeout(ok,200));
  }
  checkDatabaseTarget();
  const respawn=claim('restartWorker',50);respawn.forEach(id=>processClaim(id,'restartWorker'));
  record('OB-012','RECOVERY',stopped && dbDown && respawn.includes(transient) && stateOf(transient)==='DONE','Network-isolated POC database stop/start recovers pending event.');

  const templateError=insertEvent(randomUUID());
  const templateClaim=claim('templateFail',50);
  const firstRetry=retry(templateError,'templateFail');
  const retried=claim('templateRetry',50); retried.forEach(id=>processClaim(id,'templateRetry'));
  record('OB-013','RECOVERY',templateClaim.includes(templateError)&&firstRetry==='RETRY'&&retried.includes(templateError)&&inboxCount(templateError)===1,'Simulated template error triggers retry and eventual delivery.');

  const resolverError=insertEvent(randomUUID());
  const resolverClaim=claim('resolverFail',50); const failedState=retry(resolverError,'resolverFail');
  record('OB-014','RECOVERY',resolverClaim.includes(resolverError)&&failedState==='RETRY'&&inboxCount(resolverError)===0,'Resolver failure creates no notification for wrong recipient.');

  const lease=insertEvent(randomUUID()); const leaseClaim=claim('leaseOwner',50);
  psql(`UPDATE poc001.notification_outbox SET lease_until=clock_timestamp()-interval '1 second' WHERE event_id='${lease}';`);
  const leaseReclaimed=claim('leaseRecover',50);
  leaseReclaimed.forEach(id=>processClaim(id,'leaseRecover'));
  record('OB-015','RECOVERY',leaseClaim.includes(lease)&&leaseReclaimed.includes(lease)&&stateOf(lease)==='DONE','Expired lease is reclaimed.');

  const poison=insertEvent(randomUUID());
  for(let i=0;i<3;i++) {const c=claim(`poison${i}`,50); if(!c.includes(poison)) break;retry(poison,`poison${i}`,3);}
  record('OB-016','RECOVERY',stateOf(poison)==='DEAD'&&inboxCount(poison)===0,'Max retries lead to inspectable DEAD state.');

  const dupAgg=randomUUID();const dupEvent=insertEvent(dupAgg,ids.guestA,1,'PAYMENT_SUCCEEDED','callback-once');
  psql(`INSERT INTO poc001.notification_outbox(aggregate_id,aggregate_version,event_type,recipient_id,tenant_id,idempotency_key)
    VALUES('${dupAgg}',1,'PAYMENT_SUCCEEDED','${ids.guestA}','${ids.tenantA}','callback-once') ON CONFLICT DO NOTHING;`);
  record('OB-017','OUTBOX',equal(`SELECT count(*) FROM poc001.notification_outbox WHERE aggregate_id='${dupAgg}' AND event_type='PAYMENT_SUCCEEDED';`,1),'Repeated payment callback enqueues one stable event.');

  const oldAgg=business();
  psql(`UPDATE poc001.business_state SET state='CONFIRMED',revision=2 WHERE id='${oldAgg}';`);
  insertEvent(oldAgg,ids.guestA,2,'BOOKING_CONFIRMED');
  insertEvent(oldAgg,ids.guestA,1,'BOOKING_PENDING');
  const oldClaims=claim('outOfOrder',50);oldClaims.forEach(id=>processClaim(id,'outOfOrder'));
  record('OB-018','OUTBOX',equal(`SELECT count(*) FROM poc001.business_state WHERE id='${oldAgg}' AND state='CONFIRMED' AND revision=2;`,1),'Out-of-order inbox fanout never mutates newer business state; UI staleness still requires revision checks.');

  metrics.coreOutboxTests = tests.filter(t=>t.id.startsWith('OB-')).length;
  metrics.syntheticRecipientInserts = Number(psql('SELECT count(*) FROM poc001.notification_inbox;').output);
  metrics.workerStyle = 'PostgreSQL SKIP LOCKED + lease + retry + INSERT ON CONFLICT';
}

async function benchmark() {
  const results=[];
  for (const [count,workerCount] of [[100,1],[1000,2]]) {
    const prefix=`bench-${count}-${randomUUID().slice(0,8)}`;
    psql(`INSERT INTO poc001.notification_outbox (aggregate_id,aggregate_version,event_type,recipient_id,tenant_id,idempotency_key)
      SELECT gen_random_uuid(),1,'BENCH_EVENT','${ids.guestA}','${ids.tenantA}', '${prefix}-'||g
      FROM generate_series(1,${count}) AS g;`);
    const start=performance.now();
    let processed=0;
    const consume=async (workerId)=>{
      let total=0;
      while(true) {
        const answer=await psqlAsync(claimSql(workerId,100,prefix));
        if(!answer.ok) throw new Error(`POC benchmark claim failure: ${answer.error}`);
        const batch=answer.output.split(/\s+/).filter(Boolean);
        if(!batch.length) break;
        const quoted=batch.map(id=>`'${id}'`).join(',');
        const applied=await psqlAsync(`BEGIN;
          INSERT INTO poc001.notification_inbox(event_id,recipient_id,tenant_id)
          SELECT event_id,recipient_id,tenant_id FROM poc001.notification_outbox
          WHERE event_id IN (${quoted}) AND processing_owner='${workerId}'
          ON CONFLICT (event_id,recipient_id) DO NOTHING;
          UPDATE poc001.notification_outbox SET status='DONE',processed_at=clock_timestamp(),lease_until=NULL,processing_owner=NULL
          WHERE event_id IN (${quoted}) AND processing_owner='${workerId}';
          COMMIT;`);
        if(!applied.ok) throw new Error(`POC benchmark inbox failure: ${applied.error}`);
        total+=batch.length;
      }
      return total;
    };
    processed=(await Promise.all(Array.from({length:workerCount},(_,i)=>consume(`bench${count}w${i}`)))).reduce((a,b)=>a+b,0);
    const seconds=(performance.now()-start)/1000;
    const status=psql(`SELECT count(*),count(*) FILTER (WHERE status='DONE') FROM poc001.notification_outbox WHERE idempotency_key LIKE '${prefix}-%';`).output;
    const inbox=psql(`SELECT count(*) FROM poc001.notification_inbox i JOIN poc001.notification_outbox o ON o.event_id=i.event_id WHERE o.idempotency_key LIKE '${prefix}-%';`).output;
    const latency=psql(`SELECT round((percentile_cont(0.5) WITHIN GROUP(ORDER BY extract(epoch from (i.created_at-o.created_at))*1000))::numeric,1),
      round((percentile_cont(0.95) WITHIN GROUP(ORDER BY extract(epoch from (i.created_at-o.created_at))*1000))::numeric,1),
      round((percentile_cont(0.99) WITHIN GROUP(ORDER BY extract(epoch from (i.created_at-o.created_at))*1000))::numeric,1)
      FROM poc001.notification_inbox i JOIN poc001.notification_outbox o ON o.event_id=i.event_id WHERE o.idempotency_key LIKE '${prefix}-%';`).output;
    const [total,done]=status.split('|').map(Number);
    const [p50,p95,p99]=latency.split('|').map(Number);
    const sample={batch:count,workers:workerCount,processed,total,done,inbox:Number(inbox),seconds:Number(seconds.toFixed(3)),throughput:Number((processed/seconds).toFixed(2)),p50ms:p50,p95ms:p95,p99ms:p99};
    results.push(sample);
    record(`PERF-${count}`,'PERFORMANCE',total===count && done===count && processed===count && Number(inbox)===count,'Synthetic DB worker batch processed, no missing or duplicate recipients.',sample);
  }
  metrics.benchmarks=results;
  const concurrents=[];
  for(const n of [10,50]) {
    const started=performance.now();
    const sql=asClient(ids.guestA,'SELECT count(*) FROM poc001.notification_inbox;');
    const responses=await Promise.all(Array.from({length:n},()=>psqlAsync(sql)));
    const passed=responses.filter(r=>r.ok && Number(r.output.split('\n').at(-1))>=2).length;
    concurrents.push({clients:n,passed,wallMs:Number((performance.now()-started).toFixed(1))});
    record(`CLIENT-${n}`,'PERFORMANCE',passed===n,`${passed}/${n} synthetic concurrent authenticated RLS reads succeeded.`);
  }
  metrics.concurrentClients=concurrents;
  const stats=command(['stats','--no-stream','--format','CPU={{.CPUPerc}} MEMORY={{.MemUsage}}',container]);
  metrics.dbContainerStats=stats.ok ? stats.output : 'UNAVAILABLE';
  const unreadStart=performance.now();
  const unread=psql(asClient(ids.guestA,'SELECT count(*) FROM poc001.notification_inbox WHERE read_at IS NULL;'));
  metrics.singleQueryUnreadMs=Number((performance.now()-unreadStart).toFixed(1));
  const states=psql(`SELECT status,count(*) FROM poc001.notification_outbox GROUP BY status ORDER BY status;`).output;
  const checks=psql(`SELECT
    (SELECT count(*) FROM (SELECT event_id,recipient_id,count(*) c FROM poc001.notification_inbox GROUP BY event_id,recipient_id HAVING count(*)>1) d),
    (SELECT count(*) FROM poc001.notification_outbox o WHERE o.status='DONE' AND NOT EXISTS (SELECT 1 FROM poc001.notification_inbox i WHERE i.event_id=o.event_id)),
    (SELECT count(*) FROM poc001.notification_outbox o WHERE o.status='DEAD' AND EXISTS (SELECT 1 FROM poc001.notification_inbox i WHERE i.event_id=o.event_id));`).output;
  const [duplicateRecipientPairs,doneWithoutInbox,deadWithInbox]=checks.split('|').map(Number);
  metrics.finalDbState={outboxByStatus:Object.fromEntries(states.split('\n').filter(Boolean).map(row=>{const [status,count]=row.split('|');return [status,Number(count)];})),duplicateRecipientPairs,doneWithoutInbox,deadWithInbox};
  record('E2E-DB','E2E',unread.ok&&Number(unread.output.split('\n').at(-1))>=2,'Synthetic business event → durable outbox → worker → inbox → RLS client list/unread.');
  record('E2E-HTTP','E2E',null,'AIRREST application guest login, API, templates and real Supabase Auth cannot be validated from isolated database-only POC.');
  record('RT-001','REALTIME',null,'Supabase Private Broadcast, token refresh, unauthorized joins and missed-event replay need separate Supabase testing stack.');
  record('AUTH-001','AUTH',null,'Local PostgreSQL does not supply Supabase Auth identities, JWT signatures, conversion or recovery.');
}

function persist(result) {
  mkdirSync(evidence,{recursive:true});
  writeFileSync(join(evidence,'results.json'),JSON.stringify(result,null,2)+'\n');
  if (result.environment) writeFileSync(join(evidence,'environment-manifest.json'),JSON.stringify({taskId:label,createdAt:timestamp,...result.environment,provider:'isolated-postgresql-only',supabaseAuthPresent:false,supabaseRealtimePresent:false},null,2)+'\n');
  if (result.metrics?.databaseSnapshots) writeFileSync(join(evidence,'database-evidence.json'),JSON.stringify({taskId:label,createdAt:timestamp,description:'Pre/post reads performed within guarded isolated POC database',snapshots:result.metrics.databaseSnapshots},null,2)+'\n');
  const failures=tests.filter(t=>t.status==='FAIL');
  const totals=Object.fromEntries(['PASS','FAIL','BLOCKED'].map(k=>[k,tests.filter(t=>t.status===k).length]));
  writeFileSync(join(evidence,'sanitized-runtime.log'),[
    `timestamp=${timestamp}`,
    `database=${database} docker_network=none provider=postgres16-only`,
    `tests=${tests.length} pass=${totals.PASS} fail=${totals.FAIL} blocked=${totals.BLOCKED}`,
    `failures=${failures.map(t=>t.id).join(',')||'none'}`,
    `host_app_containers_touched=0`,
  ].join('\n')+'\n');
}

async function main() {
  mkdirSync(evidence,{recursive:true});
  const preflight=startContainer();
  // The destructive operation below is protected by the exact POC container, database, label and network guard.
  const schema=readFileSync(join(root,'db/001_schema.sql'),'utf8');
  psql(schema);
  seedIdentities();
  guestTests();
  await outboxTests();
  await benchmark();
  const final={ taskId:label,createdAt:timestamp,environment:{...preflight,container,network:'none',publishedPorts:0,image},
    scope:'synthetic PostgreSQL-only isolated technical POC; Supabase Auth and Realtime blocked',
    tests,findings,metrics,sourceFiles:['db/001_schema.sql','scripts/run.mjs','scripts/cleanup.ps1'] };
  persist(final);
  const totals=Object.fromEntries(['PASS','FAIL','BLOCKED'].map(k=>[k,tests.filter(t=>t.status===k).length]));
  console.log(JSON.stringify({environment:final.environment,tests:tests.length,totals,benchmarks:metrics.benchmarks,artifacts:'research/notification-poc/evidence/'},null,2));
}

main().catch((error)=>{
  findings.push({id:'RUNNER_ERROR',detail:String(error?.message??error).slice(0,350)});
  persist({taskId:label,createdAt:timestamp,partial:true,tests,findings,metrics});
  console.error('POC execution failed. See sanitized evidence for diagnostics.');
  process.exitCode=1;
});
