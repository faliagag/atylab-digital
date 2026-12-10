import 'dotenv/config';
import path from 'node:path';
import { defineConfig, env } from 'prisma/config';

// El esquema vive en /prisma (raíz del monorepo) para ser compartido por todas las apps.
export default defineConfig({
  schema: path.join(__dirname, '../../prisma/schema.prisma'),
  migrations: {
    path: path.join(__dirname, '../../prisma/migrations'),
    seed: 'tsx src/database/seed.ts',
  },
  // Las migraciones usan el rol dueño del esquema; la app usa DATABASE_URL (rol sin DDL).
  datasource: { url: env('DATABASE_MIGRATION_URL') },
});
