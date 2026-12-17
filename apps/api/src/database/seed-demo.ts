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
  // En un servidor de DEMOSTRACIÓN (base propia, sólo datos ficticios) se habilita con
  // ALLOW_DEMO_SEED=true. Nunca en el ambiente productivo de ATYLAB.
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true')
    throw new Error('La semilla de demostración no puede ejecutarse en producción');
  const password = process.env.DEMO_PASSWORD ?? 'Demo#Atylab2026';
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });
  try {
    await runSeed(prisma);
    const lab = await prisma.organization.findFirstOrThrow({ where: { kind: 'LABORATORIO' } });
    const branch = await prisma.branch.findFirstOrThrow({ where: { organizationId: lab.id } });
    // Cliente ficticio del portal (Fase 8): el usuario demo "cliente" pertenece a su organización
    // y ve sus cotizaciones, órdenes e informes de demostración.
    const DEMO_RUT = '76543210-3';
    let demoClient = await prisma.client.findUnique({ where: { rut: DEMO_RUT } });
    if (!demoClient) {
      const org = await prisma.organization.create({
        data: { kind: 'CLIENTE', rut: DEMO_RUT, legalName: 'Constructora Cordillera (demo) SpA' },
      });
      demoClient = await prisma.client.create({
        data: {
          organizationId: org.id,
          rut: DEMO_RUT,
          legalName: 'Constructora Cordillera (demo) SpA',
          commune: 'Las Condes',
          city: 'Santiago',
          region: 'Metropolitana',
          notes: 'Cliente ficticio de demostración.',
        },
      });
    }
    const clientOrg = { id: demoClient.organizationId };
    // Instalaciones demo anteriores: el usuario cliente estaba en una organización sin ficha.
    await prisma.user.updateMany({
      where: { email: 'cliente@demo.atylab.local', organizationId: { not: clientOrg.id } },
      data: { organizationId: clientOrg.id },
    });
    const hash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });
    // Incluye un superadministrador demo (admin@demo.atylab.local) para presentar todos los
    // módulos y cargar el contenido de demostración.
    for (const role of BASE_ROLES) {
      const email =
        role.key === 'superadministrador'
          ? 'admin@demo.atylab.local'
          : `${role.key.replace(/_/g, '.')}@demo.atylab.local`;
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
