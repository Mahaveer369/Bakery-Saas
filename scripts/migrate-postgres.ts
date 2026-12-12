import 'dotenv/config';
import {
  checkDatabaseHealth,
  closeDbConnections,
  ensureDbReady,
  getCatalogVersion,
} from '../src/server/db.ts';
import { resolveDatabaseMode } from '../src/server/sqlDialect.ts';

async function main() {
  const mode = resolveDatabaseMode(process.env);
  if (mode.mode !== 'postgres') {
    console.error(
      'ERROR: No PostgreSQL connection string found. Set DATABASE_URL or POSTGRES_URL before running npm run db:migrate.'
    );
    process.exit(1);
  }

  try {
    console.log('Connecting to PostgreSQL and applying Gurukrupa Bakery schema + catalog seed...');
    await ensureDbReady();
    const [health, version] = await Promise.all([checkDatabaseHealth(), getCatalogVersion()]);
    console.log(
      JSON.stringify({
        ok: health.ok,
        database: health.database,
        catalogItems: health.catalogItems,
        catalogVersion: version,
      })
    );
  } finally {
    await closeDbConnections();
  }
}

main().catch((err) => {
  console.error('PostgreSQL migration failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
