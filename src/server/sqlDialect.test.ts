import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getPostgresConnectionString,
  resolveDatabaseMode,
  resolvePostgresPoolConfig,
  toPgPlaceholders,
} from './sqlDialect.ts';

test('toPgPlaceholders converts positional ? placeholders to $1..$n and ignores literals', () => {
  const input = `SELECT * FROM products WHERE category = ? AND name LIKE ? AND note != 'why?' AND note != 'it''s ?' AND id = ?`;
  const expected = `SELECT * FROM products WHERE category = $1 AND name LIKE $2 AND note != 'why?' AND note != 'it''s ?' AND id = $3`;
  assert.equal(toPgPlaceholders(input), expected);
});

test('getPostgresConnectionString checks DATABASE_URL then Vercel POSTGRES_URL fallbacks', () => {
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

test('resolvePostgresPoolConfig enables SSL for cloud hosts and disables for localhost by default', () => {
  const cloud = resolvePostgresPoolConfig(
    'postgresql://u:p@ep-cool-cake.us-east-2.aws.neon.tech/neondb?sslmode=require',
    { VERCEL: '1' }
  );
  assert.deepEqual(cloud.ssl, { rejectUnauthorized: false });
  assert.equal(cloud.max, 5);

  const strictCloud = resolvePostgresPoolConfig(
    'postgresql://u:p@db.supabase.co:5432/postgres?sslmode=verify-full',
    {}
  );
  assert.deepEqual(strictCloud.ssl, { rejectUnauthorized: true });
  assert.equal(strictCloud.max, 10);

  const local = resolvePostgresPoolConfig('postgresql://postgres:postgres@localhost:5432/bakery', {});
  assert.equal(local.ssl, false);
});
