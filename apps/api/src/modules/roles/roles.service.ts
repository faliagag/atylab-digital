import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { allPermissions, hasPermission, isValidPermission, type Scope } from '@atylab/permissions';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { AuditService } from '../audit/audit.service';
import type { ActionContext } from '../users/users.service';
import type { CreateRoleDto, GrantDto, UpdateRoleDto } from './dto/role.dto';

const SUPERADMIN = 'superadministrador';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const roles = await this.prisma.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { users: true, permissions: true } } },
    });
    return roles.map(({ _count, ...r }) => ({
      ...r,
      userCount: _count.users,
      permissionCount: _count.permissions,
    }));
  }

  async get(id: string) {
    const role = await this.prisma.role.findUnique({
      where: { id },
      include: {
        permissions: { include: { permission: true } },
        users: {
          include: { user: { select: { id: true, fullName: true, email: true, status: true } } },
        },
      },
    });
    if (!role) throw new NotFoundException('Rol no encontrado');
    return {
      ...role,
      permissions: role.permissions.map((p) => ({
        code: p.permission.code,
        module: p.permission.module,
        action: p.permission.action,
        scope: p.scope,
      })),
      users: role.users.map((u) => u.user),
    };
  }

  async create(dto: CreateRoleDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          key: dto.key,
          name: dto.name,
          description: dto.description,
          isExternal: dto.isExternal ?? false,
        },
      });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'crear_rol',
          entity: 'Role',
          entityId: role.id,
          after: role,
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return role;
    });
  }

  async update(id: string, dto: UpdateRoleDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.role.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Rol no encontrado');
      if (before.key === SUPERADMIN)
        throw new BusinessError('ROL_PROTEGIDO', 'El rol Superadministrador no puede modificarse');
      if (dto.active === false && before.isSystem)
        throw new BusinessError(
          'ROL_PROTEGIDO',
          'Los roles base del sistema no pueden desactivarse',
        );
      const { version, ...changes } = dto;
      const res = await tx.role.updateMany({
        where: { id, version },
        data: { ...changes, version: { increment: 1 } },
      });
      if (res.count !== 1) throw new ConcurrencyError();
      const after = await tx.role.findUniqueOrThrow({ where: { id } });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'editar_rol',
          entity: 'Role',
          entityId: id,
          before,
          after,
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return after;
    });
  }

  /**
   * Reemplaza los permisos de un rol. Reglas:
   *  - El rol Superadministrador es inmutable.
   *  - No se puede otorgar un permiso (o alcance) que el actor no posea, salvo Superadministrador.
   *  - Roles externos (clientes): sólo alcance "propio" y nunca permisos de administración.
   *  - "firma:firmar" nunca se otorga con alcance distinto de "propio": la firma es personal.
   */
  async setPermissions(id: string, grants: GrantDto[], version: number, ctx: ActionContext) {
    const unique = new Map<string, Scope>();
    for (const g of grants) {
      if (!isValidPermission(g.code))
        throw new BusinessError('PERMISO_INVALIDO', `Permiso inexistente: ${g.code}`);
      unique.set(g.code, g.scope);
    }
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.findUnique({
        where: { id },
        include: { permissions: { include: { permission: true } } },
      });
      if (!role) throw new NotFoundException('Rol no encontrado');
      if (role.key === SUPERADMIN)
        throw new BusinessError('ROL_PROTEGIDO', 'El rol Superadministrador no puede modificarse');
      if (ctx.actor.roleKeys.includes(role.key) && !ctx.actor.roleKeys.includes(SUPERADMIN))
        throw new ForbiddenException(
          'No puede modificar los permisos de un rol que usted mismo tiene asignado',
        );
      const actorIsSuper = ctx.actor.roleKeys.includes(SUPERADMIN);
      for (const [code, scope] of unique) {
        if (!actorIsSuper && !hasPermission(ctx.actor.grants, code as never, scope))
          throw new ForbiddenException(
            `No puede otorgar ${code} (${scope}): usted no posee ese permiso`,
          );
        if (
          role.isExternal &&
          (scope !== 'propio' ||
            code.endsWith(':administrar') ||
            code.startsWith('usuarios:') ||
            code.startsWith('configuracion:'))
        )
          throw new BusinessError(
            'PERMISO_NO_PERMITIDO_EXTERNO',
            `El permiso ${code} no puede otorgarse a un rol de clientes`,
          );
        if (code === 'firma:firmar' && scope !== 'propio')
          throw new BusinessError(
            'FIRMA_PERSONAL',
            'La firma sólo puede otorgarse con alcance propio',
          );
      }
      const res = await tx.role.updateMany({
        where: { id, version },
        data: { version: { increment: 1 } },
      });
      if (res.count !== 1) throw new ConcurrencyError();
      const perms = await tx.permission.findMany({ where: { code: { in: [...unique.keys()] } } });
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.rolePermission.createMany({
        data: perms.map((p) => ({ roleId: id, permissionId: p.id, scope: unique.get(p.code)! })),
      });
      const before = role.permissions
        .map((p) => ({ code: p.permission.code, scope: p.scope }))
        .sort((a, b) => a.code.localeCompare(b.code));
      const after = [...unique]
        .map(([code, scope]) => ({ code, scope }))
        .sort((a, b) => a.code.localeCompare(b.code));
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'editar_permisos_rol',
          entity: 'Role',
          entityId: id,
          before,
          after,
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return this.getTx(tx, id);
    });
  }

  private async getTx(tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0], id: string) {
    const role = await tx.role.findUniqueOrThrow({
      where: { id },
      include: { permissions: { include: { permission: true } } },
    });
    return {
      ...role,
      permissions: role.permissions.map((p) => ({ code: p.permission.code, scope: p.scope })),
    };
  }

  async remove(id: string, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.findUnique({
        where: { id },
        include: { _count: { select: { users: true } } },
      });
      if (!role) throw new NotFoundException('Rol no encontrado');
      if (role.isSystem)
        throw new BusinessError('ROL_PROTEGIDO', 'Los roles base del sistema no pueden eliminarse');
      if (role._count.users > 0)
        throw new BusinessError(
          'ROL_EN_USO',
          'El rol tiene usuarios asignados; desactívelo o reasigne los usuarios',
        );
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.role.delete({ where: { id } });
      await this.audit.record(
        {
          userId: ctx.actor.id,
          ip: ctx.ip,
          module: 'usuarios',
          action: 'eliminar_rol',
          entity: 'Role',
          entityId: id,
          before: role,
          correlationId: ctx.correlationId,
        },
        tx,
      );
      return { ok: true };
    });
  }

  catalog() {
    return allPermissions();
  }
}
