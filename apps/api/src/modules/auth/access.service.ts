import { Injectable } from '@nestjs/common';
import { mergeGrants, type GrantedPermission, type Scope } from '@atylab/permissions';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface UserAccess {
  roleKeys: string[];
  roles: { id: string; key: string; name: string }[];
  grants: GrantedPermission[];
  branchIds: string[];
}

/** Resuelve roles, permisos efectivos (alcance más amplio) y sucursales de un usuario. */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(userId: string): Promise<UserAccess> {
    const [roles, branches] = await Promise.all([
      this.prisma.userRole.findMany({
        where: { userId, role: { active: true } },
        select: {
          role: {
            select: {
              id: true,
              key: true,
              name: true,
              permissions: { select: { scope: true, permission: { select: { code: true } } } },
            },
          },
        },
      }),
      this.prisma.userBranch.findMany({ where: { userId }, select: { branchId: true } }),
    ]);
    const grants = mergeGrants(
      roles.flatMap((r) =>
        r.role.permissions.map((p) => ({ code: p.permission.code, scope: p.scope as Scope })),
      ),
    );
    return {
      roleKeys: roles.map((r) => r.role.key),
      roles: roles.map((r) => ({ id: r.role.id, key: r.role.key, name: r.role.name })),
      grants,
      branchIds: branches.map((b) => b.branchId),
    };
  }
}
