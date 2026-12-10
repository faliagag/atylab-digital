/**
 * Semilla de PRODUCCIÓN (idempotente). Crea únicamente datos estructurales:
 *  - Catálogo de permisos (sincronizado con @atylab/permissions).
 *  - 14 roles base (sección 6.2). Si un rol base ya existe, NO se sobrescriben sus permisos
 *    (pueden haber sido ajustados por la organización), salvo el Superadministrador.
 *  - Organización ATYLAB y sucursal casa matriz.
 *  - Superadministrador inicial (sólo si no existe ninguno), con cambio de clave obligatorio.
 *  - Identidad visual por defecto.
 * No crea datos de demostración (ver seed-demo.ts).
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { allPermissions, BASE_ROLES } from '@atylab/permissions';
import { checkPassword } from '@atylab/validation';
import { PrismaClient } from '../generated/prisma/client';
import { AuditService } from '../modules/audit/audit.service';
import type { PrismaService } from '../common/prisma/prisma.service';

export const DEFAULT_VISUAL_IDENTITY = {
  primary: '#163B65',
  secondary: '#2563EB',
  background: '#F4F6F8',
  surface: '#FFFFFF',
  text: '#334155',
  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
};

export async function runSeed(prisma: PrismaClient, log: (m: string) => void = console.log) {
  const audit = new AuditService(prisma as unknown as PrismaService);

  // 1. Permisos
  const catalog = allPermissions();
  for (const p of catalog) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: { description: p.description, module: p.module, action: p.action },
      create: { code: p.code, module: p.module, action: p.action, description: p.description },
    });
  }
  const permIds = new Map((await prisma.permission.findMany()).map((p) => [p.code, p.id]));
  log(`Permisos sincronizados: ${catalog.length}`);

  // 2. Roles base
  for (const base of BASE_ROLES) {
    const existing = await prisma.role.findUnique({ where: { key: base.key } });
    if (existing && base.key !== 'superadministrador') continue;
    await prisma.$transaction(async (tx) => {
      const role = await tx.role.upsert({
        where: { key: base.key },
        update: {
          name: base.name,
          description: base.description,
          isSystem: true,
          isExternal: !!base.external,
        },
        create: {
          key: base.key,
          name: base.name,
          description: base.description,
          isSystem: true,
          isExternal: !!base.external,
        },
      });
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      await tx.rolePermission.createMany({
        data: base.grants.map((g) => ({
          roleId: role.id,
          permissionId: permIds.get(g.code)!,
          scope: g.scope,
        })),
        skipDuplicates: true,
      });
    });
    log(`Rol ${existing ? 'actualizado' : 'creado'}: ${base.name}`);
  }

  // 3. Organización y sucursal
  let org = await prisma.organization.findFirst({ where: { kind: 'LABORATORIO' } });
  if (!org) {
    org = await prisma.organization.create({
      data: {
        kind: 'LABORATORIO',
        legalName: process.env.SEED_ORG_LEGAL_NAME ?? 'ATYLAB',
        tradeName: 'ATYLAB',
      },
    });
    log('Organización ATYLAB creada');
  }
  let branch = await prisma.branch.findFirst({ where: { organizationId: org.id } });
  if (!branch) {
    branch = await prisma.branch.create({
      data: { organizationId: org.id, code: 'MATRIZ', name: 'Casa matriz' },
    });
    log('Sucursal casa matriz creada');
  }

  // 4. Superadministrador inicial
  const superRole = await prisma.role.findUniqueOrThrow({ where: { key: 'superadministrador' } });
  const hasSuper = await prisma.userRole.count({ where: { roleId: superRole.id } });
  if (!hasSuper) {
    const email = process.env.SEED_SUPERADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.SEED_SUPERADMIN_PASSWORD;
    if (!email || !password)
      throw new Error(
        'Defina SEED_SUPERADMIN_EMAIL y SEED_SUPERADMIN_PASSWORD para crear el primer Superadministrador',
      );
    const check = checkPassword(password, { email });
    if (!check.valid)
      throw new Error(`SEED_SUPERADMIN_PASSWORD no cumple la política: ${check.errors.join('; ')}`);
    const user = await prisma.user.create({
      data: {
        email,
        fullName: process.env.SEED_SUPERADMIN_NAME ?? 'Superadministrador ATYLAB',
        organizationId: org.id,
        passwordHash: await argon2.hash(password, {
          type: argon2.argon2id,
          memoryCost: 65536,
          timeCost: 3,
          parallelism: 1,
        }),
        mustChangePassword: true,
        roles: { create: { roleId: superRole.id } },
        branches: { create: { branchId: branch.id } },
      },
    });
    await audit.record({
      module: 'usuarios',
      action: 'crear_superadmin_inicial',
      entity: 'User',
      entityId: user.id,
      after: { email },
      reason: 'Semilla inicial del sistema',
    });
    log(`Superadministrador inicial creado: ${email} (deberá cambiar la contraseña al ingresar)`);
  }

  // 5. Identidad visual
  await prisma.systemSetting.upsert({
    where: { key: 'identidad_visual' },
    update: {},
    create: {
      key: 'identidad_visual',
      value: DEFAULT_VISUAL_IDENTITY,
      description: 'Paleta institucional (ajustable a la identidad oficial de ATYLAB)',
    },
  });
}

if (require.main === module) {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });
  runSeed(prisma)
    .then(() => console.log('Semilla completada'))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
