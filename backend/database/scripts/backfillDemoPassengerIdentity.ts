import { legacySimulatedIdentity } from '../../services/delay/demoPassengers';
import { closeDb, connectDb, db, withTransaction } from '../pg';

async function main() {
  await connectDb();
  try {
    const result = await withTransaction(async (tx) => {
      const rows = (
        await tx.query<{ id: string; fullName: string; age: number }>(
          `SELECT id, full_name, age
           FROM delay_flight_pax
           WHERE simulated
             AND (gender IS NULL OR (age >= 18 AND citizen_id IS NULL))
           ORDER BY seq
           FOR UPDATE`,
        )
      ).rows;

      let updated = 0;
      for (const pax of rows) {
        const identity = legacySimulatedIdentity(pax.fullName, pax.age, pax.id);
        const changed = await tx.query(
          `UPDATE delay_flight_pax
           SET gender = COALESCE(gender, $2),
               citizen_id = CASE WHEN age >= 18 THEN COALESCE(citizen_id, $3) ELSE citizen_id END,
               updated_at = now()
           WHERE id = $1 AND simulated`,
          [pax.id, identity.gender, identity.citizenId ?? null],
        );
        updated += changed.rowCount ?? 0;
      }

      const verify = (
        await tx.query<{
          total: number;
          missingGender: number;
          missingAdultCitizenId: number;
          withGender: number;
          adultsWithValidCitizenId: number;
        }>(
          `SELECT
             count(*) FILTER (WHERE simulated)::int AS total,
             count(*) FILTER (WHERE simulated AND gender IS NULL)::int AS missing_gender,
             count(*) FILTER (WHERE simulated AND age >= 18 AND citizen_id IS NULL)::int AS missing_adult_citizen_id,
             count(*) FILTER (WHERE simulated AND gender IS NOT NULL)::int AS with_gender,
             count(*) FILTER (WHERE simulated AND age >= 18 AND citizen_id ~ '^[0-9]{12}$')::int AS adults_with_valid_citizen_id
           FROM delay_flight_pax`,
        )
      ).rows[0]!;

      return { scanned: rows.length, updated, verify };
    });
    console.log(JSON.stringify(result));
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
