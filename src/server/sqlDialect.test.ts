import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  describePostgresTarget,
  getPostgresConnectionString,
  resolveDatabaseMode,
  resolvePostgresPoolConfig,
  toPgPlaceholders,
} from './sqlDialect.js';

const require = createRequire(import.meta.url);

test('toPgPlaceholders converts positional ? placeholders to $1..$n and ignores literals', () => {
  const input = `SELECT * FROM products WHERE category = ? AND name LIKE ? AND note != 'why?' AND note != 'it''s ?' AND id = ?`;
  const expected = `SELECT * FROM products WHERE category = $1 AND name LIKE $2 AND note != 'why?' AND note != 'it''s ?' AND id = $3`;
  assert.equal(toPgPlaceholders(input), expected);
});

test('getPostgresConnectionString checks DATABASE_URL then Vercel/Supabase fallbacks', () => {
  assert.equal(
    getPostgresConnectionString({
      DATABASE_URL: 'postgres://user:pass@ep-123.neon.tech/neondb',
      POSTGRES_URL: 'postgres://other/db',
    }),
    'postgres://user:pass@ep-123.neon.tech/neondb'
  );
  assert.equal(
    getPostgresConnectionString({
      DATABASE_URL: '   ',
      POSTGRES_URL: 'postgres://vercel-user:pass@host/db?sslmode=require',
    }),
    'postgres://vercel-user:pass@host/db?sslmode=require'
  );
  assert.equal(
    getPostgresConnectionString({
      SUPABASE_POOLER_URL: 'postgres://postgres.ref:pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
      DIRECT_URL: 'postgres://postgres:pass@db.ref.supabase.co:5432/postgres',
    }),
    'postgres://postgres.ref:pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres'
  );
  assert.equal(
    getPostgresConnectionString({
      SUPABASE_DB_URL: 'postgres://postgres:pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
    }),
    'postgres://postgres:pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres'
  );
  assert.equal(
    getPostgresConnectionString({
      DIRECT_URL: 'postgres://postgres:pass@db.ref.supabase.co:5432/postgres',
    }),
    'postgres://postgres:pass@db.ref.supabase.co:5432/postgres'
  );
  assert.equal(
    getPostgresConnectionString({
      POSTGRES_POOLER_HOST: 'aws-0-ap-south-1.pooler.supabase.com',
      POSTGRES_USER: 'postgres.projref',
      POSTGRES_PASSWORD: 'p@ss/word#1',
      POSTGRES_DATABASE: 'postgres',
      POSTGRES_URL_NON_POOLING: 'postgres://postgres:secret@db.projref.supabase.co:5432/postgres',
    }),
    'postgresql://postgres.projref:p%40ss%2Fword%231@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true'
  );
});

test('describePostgresTarget returns safe non-secret metadata for Supabase and Postgres targets', () => {
  assert.deepEqual(
    describePostgresTarget('postgres://postgres.secretref:secretpw@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true'),
    { provider: 'supabase', poolMode: 'transaction' }
  );
  assert.deepEqual(
    describePostgresTarget('postgres://postgres:secretpw@db.secretref.supabase.co:5432/postgres?sslmode=require'),
    { provider: 'supabase', poolMode: 'direct' }
  );
  assert.deepEqual(
    describePostgresTarget('postgresql://u:p@ep-123.neon.tech:5432/neondb'),
    { provider: 'postgres', poolMode: 'direct' }
  );
  assert.deepEqual(
    describePostgresTarget('postgresql://postgres:postgres@localhost:5432/bakery'),
    { provider: 'postgres', poolMode: 'local' }
  );
});

test('resolveDatabaseMode selects postgres when URL present, sqlite locally, and fails fast on Vercel without URL', () => {
  assert.deepEqual(
    resolveDatabaseMode({ DATABASE_URL: 'postgresql://u:p@db.example.com/bakery' }),
    { mode: 'postgres', connectionString: 'postgresql://u:p@db.example.com/bakery' }
  );
  assert.deepEqual(resolveDatabaseMode({}), { mode: 'sqlite' });
  assert.throws(
    () => resolveDatabaseMode({ VERCEL: '1' }),
    /Set DATABASE_URL or POSTGRES_URL/
  );
});

test('resolvePostgresPoolConfig prevents pg v8 sslmode=require from overriding rejectUnauthorized: false on Supabase pooler', () => {
  const supabasePoolerUrl =
    'postgres://postgres.projref:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require&pgbouncer=true&supa=base-pooler.x';
  const cfg = resolvePostgresPoolConfig(supabasePoolerUrl, { VERCEL: '1' });
  assert.deepEqual(cfg.ssl, { rejectUnauthorized: false });
  assert.equal(cfg.max, 5);
  assert.equal(cfg.keepAlive, true);
  assert.equal(cfg.query_timeout, 15000);
  assert.equal(cfg.allowExitOnIdle, true);
  assert.equal(cfg.connectionString.includes('sslmode='), false);
  assert.equal(cfg.connectionString.includes('pgbouncer=true'), true);
  assert.equal(cfg.connectionString.includes('supa=base-pooler.x'), true);

  // Verify actual pg ConnectionParameters does NOT clobber rejectUnauthorized: false
  const ConnectionParameters = require('pg/lib/connection-parameters');
  const resolvedPgParams = new ConnectionParameters(cfg);
  assert.deepEqual(resolvedPgParams.ssl, { rejectUnauthorized: false });

  const strictCloud = resolvePostgresPoolConfig(
    'postgresql://u:p@db.supabase.co:5432/postgres?sslmode=verify-full',
    {}
  );
  assert.deepEqual(strictCloud.ssl, { rejectUnauthorized: true });
  assert.equal(strictCloud.max, 10);
  assert.equal(strictCloud.allowExitOnIdle, false);

  const local = resolvePostgresPoolConfig('postgresql://postgres:postgres@localhost:5432/bakery', {});
  assert.equal(local.ssl, false);
});
