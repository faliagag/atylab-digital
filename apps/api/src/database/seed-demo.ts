/**
 * Datos de DEMOSTRACIÓN — sólo para desarrollo, pruebas y capacitación.
 * Se niega a ejecutarse con NODE_ENV=production. Crea un usuario por rol base con el dominio
 * reservado "demo.atylab.local" para que sean fácilmente identificables y eliminables.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { BASE_ROLES } from '@atylab/permissions';
import { PrismaClient } from '../generated/prisma/client';
import { runSeed } from './seed';

async function main() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('La semilla de demostración no puede ejecutarse en producción');
  const password = process.env.DEMO_PASSWORD ?? 'Demo#Atylab2026';
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });
  try {
    await runSeed(prisma);
    const lab = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const branch = await prisma.branch.findFirstOrThrow({ where: { organizationId: lab.id } });
    let clientOrg = await prisma.organization.findFirst({
      where: { kind: 'CLIENTE', legalName: 'Constructora Demostración SpA' },
    });
    clientOrg ??= await prisma.organization.create({
      data: { kind: 'CLIENTE', legalName: 'Constructora Demostración SpA', tradeName: 'Demo' },
    });
    const hash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
    for (const role of BASE_ROLES.filter((r) => r.key !== 'superadministrador')) {
      const email = `${role.key.replace(/_/g, '.')}@demo.atylab.local`;
      if (await prisma.user.findUnique({ where: { email } })) continue;
      const dbRole = await prisma.role.findUniqueOrThrow({ where: { key: role.key } });
      await prisma.user.create({
        data: {
          email,
          fullName: `Demo ${role.name}`,
          type: role.external ? 'CLIENTE' : 'INTERNO',
          organizationId: role.external ? clientOrg.id : lab.id,
          passwordHash: hash,
          roles: { create: { roleId: dbRole.id } },
          ...(role.external ? {} : { branches: { create: { branchId: branch.id } } }),
        },
      });
      console.log(`Usuario demo: ${email}`);
    }
    console.log(`Contraseña de usuarios demo: ${password}`);
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
