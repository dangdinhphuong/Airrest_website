import { readFile } from 'node:fs/promises';
import { connectDb, db, closeDb } from '../database/pg';

async function main() {
  await connectDb();
  await db.query(await readFile(new URL('../database/migrations/046_payment_mvp_controls.sql', import.meta.url), 'utf8'));
  await closeDb();
  console.log('046 applied');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
