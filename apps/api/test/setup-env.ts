import { config } from 'dotenv';
import path from 'node:path';

config({ path: path.join(__dirname, '../.env'), quiet: true });
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://atylab_app:dev_app_local@localhost:5432/atylab_test';
process.env.TEST_DATABASE_MIGRATION_URL ??=
  'postgresql://atylab_owner:dev_owner_local@localhost:5432/atylab_test';
process.env.SEED_SUPERADMIN_EMAIL = 'super@atylab.test';
process.env.SEED_SUPERADMIN_PASSWORD = 'Prueba#Segura2026';
process.env.MAX_FAILED_LOGINS = '3';
process.env.RATE_LIMIT_PER_MINUTE = '10000';
process.env.FILES_DIR = path.join(require('node:os').tmpdir(), `atylab-files-test-${process.pid}`);
