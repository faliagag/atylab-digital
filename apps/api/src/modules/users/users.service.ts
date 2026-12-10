import { ForbiddenException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { hasPermission, type Scope } from '@atylab/permissions';
import { normalizeRut } from '@atylab/validation';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { orderBy, paginate } from '../../common/http/pagination';
import type { AuthUser } from '../../common/http/request-context';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';
import type { CreateUserDto, UpdateUserDto, UserQueryDto } from './dto/user.dto';

export interface ActionContext {
  actor: AuthUser;
  scope: Scope;
  ip?: string;
  correlationId?: string;
}

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  rut: true,
  phone: true,
  position: true,
  type: true,
  status: true,
  organizationId: true,
  organization: { select: { id: true, legalName: true, kind: true } },
  mfaEnabled: true,
  mustChangePassword: true,
  lastLoginAt: true,
  lockedUntil: true,
  blockedReason: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  roles: { select: { role: { select: { id: true, key: true, name: true } } } },
  branches: { select: { branch: { select: { id: true, code: true, name: true } } } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof PUBLIC_USER_SELECT }>;

function present(u: UserRow) {
  return {
    ...u,
    roles: u.roles.map((r) => r.role),
    branches: u.branches.map((b) => b.branch),
    temporarilyLocked: !!u.lockedUntil && u.lockedUntil > new Date(),
  };
}

const SUPERADMIN = 'superadministrador';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
  ) {}

  /** Filtro de datos según el alcance del permiso (propio / sucursal / global). */
  scopeWhere(actor: AuthUser, scope: Scope): Prisma.UserWhereInput {
    if (scope === 'global') return {};
    if (scope === 'sucursal') return { branches: { some: { branchId: { in: actor.branchIds } } } };
    return { id: actor.id };
  }

  async list(q: UserQueryDto, ctx: ActionContext) {
    const where: Prisma.UserWhereInput = {
      AND: [
        this.scopeWhere(ctx.actor, ctx.scope),
        q.status ? { status: q.status } : {},
        q.type ? { type: q.type } : {},
        q.roleId ? { roles: { some: { roleId: q.roleId } } } : {},
        q.branchId ? { branches: { some: { branchId: q.branchId } } } : {},
        q.q
          ? {
              OR: [
                { fullName: { contains: q.q, mode: 'insensitive' } },
                { email: { contains: q.q, mode: 'insensitive' } },
                { rut: { contains: q.q } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: PUBLIC_USER_SELECT,
        orderBy: orderBy(
          q.sort,
          ['fullName', 'email', 'createdAt', 'lastLoginAt', 'status'] as const,
          { fullName: 'asc' },
        ),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginate(rows.map(present), total, q);
  }

  async get(id: string, ctx: ActionContext) {
    const user = await this.prisma.user.findFirst({
      where: { AND: [{ id }, this.scopeWhere(ctx.actor, ctx.scope)] },
      select: PUBLIC_USER_SELECT,
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return present(user);
  }

  /**
   * Reglas anti-escalamiento de privilegios al asignar roles:
   *  - Nadie modifica sus propios roles.
   *  - Sólo un Superadministrador asigna el rol Superadministrador.
   *  - Fuera del Superadministrador, no se puede asignar un rol con permisos que el actor no posee.
   *  - Roles externos (Cliente) sólo a usuarios CLIENTE, e internos sólo a usuarios INTERNO.
   */
  private async assertAssignableRoles(
    actor: AuthUser,
    targetType: 'INTERNO' | 'CLIENTE',
    roleIds: string[],
    tx: Tx,
  ) {
    if (roleIds.length === 0) return [];
    const roles = await tx.role.findMany({
      where: { id: { in: roleIds } },
      include: { permissions: { include: { permission: { select: { code: true } } } } },
    });
    if (roles.length !== new Set(roleIds).size)
      throw new BusinessError('ROL_INEXISTENTE', 'Uno o más roles no existen');
    const actorIsSuper = actor.roleKeys.includes(SUPERADMIN);
    for (const role of roles) {
      if (!role.active)
        throw new BusinessError('ROL_INACTIVO', `El rol ${role.name} está inactivo`);
      if (role.isExternal !== (targetType === 'CLIENTE'))
        throw new BusinessError(
          'ROL_INCOMPATIBLE',
          `El rol ${role.name} no es compatible con un usuario ${targetType.toLowerCase()}`,
        );
      if (role.key === SUPERADMIN && !actorIsSuper)
        throw new ForbiddenException('Sólo un Superadministrador puede asignar ese rol');
      if (!actorIsSuper) {
        const missing = role.permissions.filter(
          (p) => !hasPermission(actor.grants, p.permission.code as never, p.scope),
        );
        if (missing.length)
          throw new ForbiddenException(
            `No puede asignar el rol ${role.name}: otorga permisos que usted no posee`,
          );
      }
    }
    return roles;
  }

  private async assertBranches(branchIds: string[], tx: Tx) {
    if (!branchIds.length) return;
    const count = await tx.branch.count({ where: { id: { in: branchIds }, active: true } });
    if (count !== new Set(branchIds).size)
      throw new BusinessError(
        'SUCURSAL_INVALIDA',
        'Una o más sucursales no existen o están inactivas',
      );
  }

  private async assertCanManage(actor: AuthUser, targetId: string, tx: Tx) {
    if (targetId === actor.id)
      throw new BusinessError(
        'ACCION_SOBRE_SI_MISMO',
        'No puede ejecutar esta acción sobre su propia cuenta',
        HttpStatus.FORBIDDEN,
      );
    const isSuper = await tx.userRole.count({
      where: { userId: targetId, role: { key: SUPERADMIN } },
    });
    if (isSuper && !actor.roleKeys.includes(SUPERADMIN))
      throw new ForbiddenException(
        'Sólo un Superadministrador puede administrar a otro Superadministrador',
      );
  }

  private async assertKeepsOneSuperadmin(tx: Tx, excludingUserId: string) {
    const remaining = await tx.user.count({
      where: {
        id: { not: excludingUserId },
        status: 'ACTIVO',
        roles: { some: { role: { key: SUPERADMIN } } },
      },
    });
    if (remaining === 0)
      throw new BusinessError(
        'ULTIMO_SUPERADMIN',
        'Debe existir al menos un Superadministrador activo',
      );
  }

  async create(dto: CreateUserDto, ctx: ActionContext) {
    const type = dto.type ?? 'INTERNO';
    const temporaryPassword = this.passwords.generateTemporary();
    const passwordHash = await this.passwords.hash(temporaryPassword);

    const created = await this.prisma.$transaction(async (tx) => {
      let organizationId: string;
      if (type === 'CLIENTE') {
        if (!dto.organizationId)
          throw new BusinessError(
            'ORGANIZACION_REQUERIDA',
            'Debe indicar la organización del cliente',
          );
        const org = await tx.organization.findUnique({ where: { id: dto.organizationId } });
        if (!org || org.kind !== 'CLIENTE')
          throw new BusinessError(
            'ORGANIZACION_INVALIDA',
            'La organización indicada no corresponde a un cliente',
          );
        organizationId = org.id;
      } else {
        organizationId = ctx.actor.organizationId;
      }
      await this.assertAssignableRoles(ctx.actor, type, dto.roleIds, tx);
      await this.assertBranches(dto.branchIds ?? [], tx);
      const user = await tx.user.create({
        data: {
          email: dto.email,
          fullName: dto.fullName,
          rut: dto.rut ? normalizeRut(dto.rut) : null,
          phone: dto.phone,
          position: dto.position,
          type,
          organizationId,
          passwordHash,
          mustChangePassword: true,
          createdById: ctx.actor.id,
          roles: {
            create: [...new Set(dto.roleIds)].map((roleId) => ({
              roleId,
              assignedById: ctx.actor.id,
            })),
          },
          branches: { create: [...new Set(dto.branchIds ?? [])].map((branchId) => ({ branchId })) },
        },
        select: PUBLIC_USER_SELECT,
      });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'crear',
          entity: 'User',
          entityId: user.id,
          after: present(user),
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return user;
    });
    // La contraseña temporal se entrega una sola vez y nunca se almacena en texto plano.
    return { user: present(created), temporaryPassword };
  }

  async update(id: string, dto: UpdateUserDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findFirst({
        where: { AND: [{ id }, this.scopeWhere(ctx.actor, ctx.scope)] },
        select: PUBLIC_USER_SELECT,
      });
      if (!before) throw new NotFoundException('Usuario no encontrado');
      if (id !== ctx.actor.id) await this.assertCanManage(ctx.actor, id, tx);
      const { version, ...changes } = dto;
      const res = await tx.user.updateMany({
        where: { id, version },
        data: {
          ...changes,
          rut:
            changes.rut === undefined ? undefined : changes.rut ? normalizeRut(changes.rut) : null,
          version: { increment: 1 },
        },
      });
      if (res.count !== 1) throw new ConcurrencyError();
      const after = await tx.user.findUniqueOrThrow({ where: { id }, select: PUBLIC_USER_SELECT });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'editar',
          entity: 'User',
          entityId: id,
          before: present(before),
          after: present(after),
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return present(after);
    });
  }

  async setRoles(id: string, roleIds: string[], ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id }, select: PUBLIC_USER_SELECT });
      if (!target) throw new NotFoundException('Usuario no encontrado');
      await this.assertCanManage(ctx.actor, id, tx);
      await this.assertAssignableRoles(ctx.actor, target.type, roleIds, tx);
      const removing = target.roles.filter((r) => !roleIds.includes(r.role.id));
      for (const r of removing) {
        if (r.role.key === SUPERADMIN) {
          if (!ctx.actor.roleKeys.includes(SUPERADMIN))
            throw new ForbiddenException('Sólo un Superadministrador puede quitar ese rol');
          await this.assertKeepsOneSuperadmin(tx, id);
        }
      }
      await tx.userRole.deleteMany({ where: { userId: id, roleId: { notIn: roleIds } } });
      const existing = new Set(target.roles.map((r) => r.role.id));
      const toAdd = [...new Set(roleIds)].filter((r) => !existing.has(r));
      if (toAdd.length)
        await tx.userRole.createMany({
          data: toAdd.map((roleId) => ({ userId: id, roleId, assignedById: ctx.actor.id })),
        });
      await tx.user.update({ where: { id }, data: { version: { increment: 1 } } });
      const after = await tx.user.findUniqueOrThrow({ where: { id }, select: PUBLIC_USER_SELECT });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'asignar_roles',
          entity: 'User',
          entityId: id,
          before: { roles: present(target).roles },
          after: { roles: present(after).roles },
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return present(after);
    });
  }

  async setBranches(id: string, branchIds: string[], ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id }, select: PUBLIC_USER_SELECT });
      if (!target) throw new NotFoundException('Usuario no encontrado');
      await this.assertCanManage(ctx.actor, id, tx);
      await this.assertBranches(branchIds, tx);
      await tx.userBranch.deleteMany({ where: { userId: id } });
      if (branchIds.length)
        await tx.userBranch.createMany({
          data: [...new Set(branchIds)].map((branchId) => ({ userId: id, branchId })),
        });
      await tx.user.update({ where: { id }, data: { version: { increment: 1 } } });
      const after = await tx.user.findUniqueOrThrow({ where: { id }, select: PUBLIC_USER_SELECT });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'asignar_sucursales',
          entity: 'User',
          entityId: id,
          before: { branches: present(target).branches },
          after: { branches: present(after).branches },
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return present(after);
    });
  }

  /** Cambios de estado: activar, desactivar, bloquear, desbloquear. Siempre con motivo. */
  async changeStatus(
    id: string,
    action: 'activar' | 'desactivar' | 'bloquear' | 'desbloquear',
    reason: string,
    ctx: ActionContext,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const before = await tx.user.findUnique({ where: { id }, select: PUBLIC_USER_SELECT });
      if (!before) throw new NotFoundException('Usuario no encontrado');
      await this.assertCanManage(ctx.actor, id, tx);
      let data: Prisma.UserUpdateInput;
      switch (action) {
        case 'activar':
          if (before.status !== 'INACTIVO')
            throw new BusinessError('ESTADO_INVALIDO', 'Sólo se puede activar un usuario inactivo');
          data = { status: 'ACTIVO' };
          break;
        case 'desactivar':
          if (before.status === 'INACTIVO')
            throw new BusinessError('ESTADO_INVALIDO', 'El usuario ya está inactivo');
          await this.assertKeepsOneSuperadmin(tx, id).catch((e) => {
            if (before.roles.some((r) => r.role.key === SUPERADMIN)) throw e;
          });
          data = { status: 'INACTIVO' };
          break;
        case 'bloquear':
          if (before.status === 'BLOQUEADO')
            throw new BusinessError('ESTADO_INVALIDO', 'El usuario ya está bloqueado');
          await this.assertKeepsOneSuperadmin(tx, id).catch((e) => {
            if (before.roles.some((r) => r.role.key === SUPERADMIN)) throw e;
          });
          data = { status: 'BLOQUEADO', blockedReason: reason };
          break;
        case 'desbloquear':
          if (
            before.status !== 'BLOQUEADO' &&
            !(before.lockedUntil && before.lockedUntil > new Date())
          )
            throw new BusinessError('ESTADO_INVALIDO', 'El usuario no está bloqueado');
          data = {
            status: before.status === 'BLOQUEADO' ? 'ACTIVO' : before.status,
            blockedReason: null,
            lockedUntil: null,
            failedLoginCount: 0,
          };
          break;
      }
      const after = await tx.user.update({
        where: { id },
        data: { ...data, version: { increment: 1 } },
        select: PUBLIC_USER_SELECT,
      });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action,
          entity: 'User',
          entityId: id,
          before: { status: before.status },
          after: { status: after.status },
          reason,
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return present(after);
    });
    if (action === 'desactivar' || action === 'bloquear')
      await this.sessions.revokeAllForUser(
        id,
        `Usuario ${action === 'bloquear' ? 'bloqueado' : 'desactivado'}`,
      );
    return result;
  }

  async resetPassword(id: string, reason: string, ctx: ActionContext) {
    const temporaryPassword = this.passwords.generateTemporary();
    const hash = await this.passwords.hash(temporaryPassword);
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.user.findUnique({ where: { id } })))
        throw new NotFoundException('Usuario no encontrado');
      await this.assertCanManage(ctx.actor, id, tx);
      await tx.user.update({
        where: { id },
        data: {
          passwordHash: hash,
          mustChangePassword: true,
          failedLoginCount: 0,
          lockedUntil: null,
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'restablecer_clave',
          entity: 'User',
          entityId: id,
          reason,
          correlationId: ctx.correlationId,
        },
        tx,
      );
    });
    await this.sessions.revokeAllForUser(id, 'Contraseña restablecida por administrador');
    return { temporaryPassword };
  }

  async resetMfa(id: string, reason: string, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.findUnique({ where: { id } });
      if (!u) throw new NotFoundException('Usuario no encontrado');
      if (!u.mfaEnabled) throw new BusinessError('MFA_INACTIVO', 'El usuario no tiene MFA activo');
      await this.assertCanManage(ctx.actor, id, tx);
      await tx.user.update({
        where: { id },
        data: {
          mfaEnabled: false,
          mfaSecretEnc: null,
          mfaPendingSecretEnc: null,
          version: { increment: 1 },
        },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: id } });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'restablecer_mfa',
          entity: 'User',
          entityId: id,
          reason,
          correlationId: ctx.correlationId,
        },
        tx,
      );
    });
    await this.sessions.revokeAllForUser(id, 'MFA restablecido por administrador');
    return { ok: true };
  }

  async activity(id: string, ctx: ActionContext) {
    await this.get(id, ctx);
    const [loginEvents, actions, sessions] = await Promise.all([
      this.prisma.loginEvent.findMany({
        where: { userId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.auditLog.findMany({
        where: { OR: [{ userId: id }, { entity: 'User', entityId: id }] },
        orderBy: { occurredAt: 'desc' },
        take: 50,
        select: {
          id: true,
          sequence: true,
          occurredAt: true,
          module: true,
          action: true,
          entity: true,
          entityId: true,
          result: true,
          reason: true,
          userId: true,
          ip: true,
        },
      }),
      this.sessions.listActive(id),
    ]);
    return {
      loginEvents,
      actions: actions.map((a) => ({ ...a, sequence: a.sequence.toString() })),
      sessions,
    };
  }

  async revokeSessions(id: string, reason: string, ctx: ActionContext) {
    await this.prisma.$transaction(async (tx) => {
      await this.assertCanManage(ctx.actor, id, tx);
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'cerrar_sesiones',
          entity: 'User',
          entityId: id,
          reason,
          correlationId: ctx.correlationId,
        },
        tx,
      );
    });
    const r = await this.sessions.revokeAllForUser(
      id,
      `Cerradas por administrador: ${reason}`.slice(0, 200),
    );
    return { revoked: r.count };
  }
}
