/**
 * Prepara la base de datos de pruebas: la recrea vacía y aplica las migraciones con
 * `prisma migrate deploy`. Sólo opera sobre bases cuyo nombre termina en "_test".
 */
const path = require('node:path');
const { execSync } = require('node:child_process');
const { Client } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

module.exports = async function setup() {
  const url = new URL(
    process.env.TEST_DATABASE_MIGRATION_URL ??
      'postgresql://atylab_owner:dev_owner_local@localhost:5432/atylab_test',
  );
  const dbName = url.pathname.slice(1);
  if (!/_test$/.test(dbName))
    throw new Error('Las pruebas sólo pueden ejecutarse contra una base *_test');

  const admin = new URL(url);
  admin.pathname = '/postgres';
  const c = new Client({ connectionString: admin.toString() });
  await c.connect();
  await c.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await c.query(`CREATE DATABASE "${dbName}"`);
  await c.end();

  const db = new Client({ connectionString: url.toString() });
  await db.connect();
  await db.query(
    require('node:fs').readFileSync(
      path.join(__dirname, '../../../infrastructure/docker/postgres/02-grants.sql.tpl'),
      'utf8',
    ),
  );
  await db.end();

  execSync('npx prisma migrate deploy', {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATABASE_MIGRATION_URL: url.toString() },
    stdio: 'inherit',
  });
};
