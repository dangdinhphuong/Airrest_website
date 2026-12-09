# AIRREST — isolated Notification POC (AIRREST-NOTIFICATION-POC-001)

Run from `E:/Airrest_website` using installed Node.js and Docker Desktop.

```powershell
node research/notification-poc/scripts/run.mjs
node research/notification-poc/scripts/validate.mjs
```

This starts a **new and separately labeled** `postgres:16-alpine` container named `airrest_notification_poc001_db` and a dedicated database `airrest_notification_poc001`. The container uses Docker `--network none` and **publishes no ports**. It uses Unix-socket-only PostgreSQL access via `docker exec` and local trust authentication inside the network-isolated POC container. No production environment variables, credentials, data or containers are used. It needs the *already cached* Docker image (435 MB on this machine), plus existing Node.js. No `npm install` or image pull is used.

The runner verifies the name, label, network mode, database name and image before each destructive schema reset. It writes reproducible JSON evidence under `research/notification-poc/evidence/`. The reviewed reports are under `docs/notification-center/poc-001/`. Its schema reset only affects schema `poc001` inside the dedicated database. To remove the POC container after review, run:

```powershell
pwsh -File research/notification-poc/scripts/cleanup.ps1
```

If PowerShell 7 is unavailable, use `powershell -File research/notification-poc/scripts/cleanup.ps1`. Cleanup checks the POC-specific Docker label and name before removal. It never deletes an AIRREST container or shared Docker volume.

The guest RLS exercise injects synthetic claim values into PostgreSQL session settings. This proves isolated PostgreSQL policy and row-ownership behavior under a **trusted JWT-claims-injection assumption**. It does **not** validate Supabase Anonymous Sign-In, Auth JWT signatures, refresh, real Supabase RLS grant topology, channel authorization or production service-role behavior. Those items remain BLOCKED until a separate, approved Supabase test environment exists. Only mock identities and fictional bookings are generated.

The outbox worker is implemented as a script driver executing transactions in the POC PostgreSQL through `docker exec psql`. It tests locking, retry, crash/reclaim and idempotent recipient inserts. No application API or business service is modified. Performance figures include `docker exec` overhead and are unsuitable as production throughput estimates.
