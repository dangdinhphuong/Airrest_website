import { env } from '../../config/env';
import { closeDb, connectDb } from '../pg';
import { runMigrations } from '../migrate';
import { seedCatalog } from './seedCatalog';

async function main() {
  await connectDb();
  try {
    await runMigrations();
    const result = await seedCatalog(env.SEED_PASSWORD, { withAccounts: false });
    console.log(`Room catalog seeded for ${result.hotels} hotels.`);
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
