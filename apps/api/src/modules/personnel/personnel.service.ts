import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService, type Tx } from '../../common/prisma/prisma.service';
import { BusinessError, ConcurrencyError } from '../../common/http/errors';
import { auditBase, type ActionContext } from '../../common/http/action-context';
import { AuditService } from '../audit/audit.service';
import { chileToday } from '../equipment/fitness';
import type {
  AuthorizationActionDto,
  AuthorizationDto,
  AuthorizationQueryDto,
  TrainingDto,
} from './personnel.dto';

const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);

/** Configuración del laboratorio: por defecto se exige autorización vigente para ejecutar ensayos. */
export async function requireAuthorizationSetting(tx: Tx): Promise<boolean> {
  const s = await tx.systemSetting.findUnique({ where: { key: 'laboratorio' } });
  const v = (s?.value as { exigirAutorizacionPersonal?: boolean } | null)
    ?.exigirAutorizacionPersonal;
  return v !== false;
}

/** Autorización vigente de una persona para un método a la fecha de hoy (Chile). */
export function activeAuthorizationWhere(
  userId: string,
  methodId: string,
  today = chileToday(),
): Prisma.PersonnelAuthorizationWhereInput {
  return {
    userId,
    methodId,
    status: 'VIGENTE',
    authorizedAt: { lte: today },
    OR: [{ validUntil: null }, { validUntil: { gte: today } }],
  };
}

export async function assertAuthorized(tx: Tx, userId: string, methodId: string, who: string) {
  if (!(await requireAuthorizationSetting(tx))) return;
  const ok = await tx.personnelAuthorization.findFirst({
    where: activeAuthorizationWhere(userId, methodId),
    select: { id: true },
  });
  if (!ok)
    throw new BusinessError(
      'SIN_AUTORIZACION',
      `${who} no tiene autorización vigente para ejecutar este método de ensayo`,
    );
}

const AUTH_INCLUDE = {
  user: { select: { id: true, fullName: true, email: true } },
  method: { select: { id: true, code: true, name: true, area: true } },
  grantedBy: { select: { id: true, fullName: true } },
  revokedBy: { select: { id: true, fullName: true } },
} satisfies Prisma.PersonnelAuthorizationInclude;

@Injectable()
export class PersonnelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Personal interno activo con su resumen de autorizaciones y formación. */
  async people() {
    const today = chileToday();
    const users = await this.prisma.user.findMany({
      where: { type: 'INTERNO' },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        status: true,
        branches: { select: { branch: { select: { name: true } } } },
        authorizations: {
          where: { status: { not: 'REVOCADA' } },
          select: { status: true, validUntil: true, method: { select: { code: true } } },
        },
        _count: { select: { trainings: true } },
      },
    });
    return users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      status: u.status,
      branches: u.branches.map((b) => b.branch.name),
      trainings: u._count.trainings,
      authorizedMethods: u.authorizations
        .filter((a) => a.status === 'VIGENTE' && (!a.validUntil || a.validUntil >= today))
        .map((a) => a.method.code),
      expiredOrSuspended: u.authorizations.filter(
        (a) => a.status === 'SUSPENDIDA' || (a.validUntil && a.validUntil < today),
      ).length,
    }));
  }

  async person(id: string) {
    const u = await this.prisma.user.findFirst({
      where: { id, type: 'INTERNO' },
      select: {
        id: true,
        fullName: true,
        email: true,
        status: true,
        branches: { select: { branch: { select: { id: true, name: true } } } },
        roles: { select: { role: { select: { name: true } } } },
      },
    });
    if (!u) throw new NotFoundException('Persona no encontrada');
    const [authorizations, trainings] = await Promise.all([
      this.prisma.personnelAuthorization.findMany({
        where: { userId: id },
        include: AUTH_INCLUDE,
        orderBy: [{ status: 'asc' }, { authorizedAt: 'desc' }],
      }),
      this.prisma.personnelTraining.findMany({
        where: { userId: id },
        include: { recordedBy: { select: { id: true, fullName: true } } },
        orderBy: { completedAt: 'desc' },
      }),
    ]);
    return {
      ...u,
      branches: u.branches.map((b) => b.branch),
      roles: u.roles.map((r) => r.role.name),
      authorizations,
      trainings,
    };
  }

  /** Matriz de autorizaciones: personas × métodos vigentes. */
  async matrix() {
    const today = chileToday();
    const [methods, auths] = await Promise.all([
      this.prisma.testMethod.findMany({
        where: { active: true },
        select: { id: true, code: true, name: true, area: true },
        orderBy: [{ area: 'asc' }, { code: 'asc' }],
      }),
      this.prisma.personnelAuthorization.findMany({
        where: { status: { not: 'REVOCADA' }, user: { status: 'ACTIVO' } },
        select: {
          userId: true,
          methodId: true,
          status: true,
          validUntil: true,
          user: { select: { fullName: true } },
        },
      }),
    ]);
    const people = new Map<
      string,
      { id: string; fullName: string; cells: Record<string, string> }
    >();
    for (const a of auths) {
      const p = people.get(a.userId) ?? { id: a.userId, fullName: a.user.fullName, cells: {} };
      p.cells[a.methodId] =
        a.status === 'SUSPENDIDA'
          ? 'SUSPENDIDA'
          : a.validUntil && a.validUntil < today
            ? 'VENCIDA'
            : 'VIGENTE';
      people.set(a.userId, p);
    }
    return {
      methods,
      people: [...people.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, 'es')),
    };
  }

  async listAuthorizations(q: AuthorizationQueryDto) {
    return this.prisma.personnelAuthorization.findMany({
      where: { userId: q.userId, methodId: q.methodId, status: q.status },
      include: AUTH_INCLUDE,
      orderBy: [{ user: { fullName: 'asc' } }, { method: { code: 'asc' } }],
      take: 500,
    });
  }

  /** Otorga una autorización. Quien autoriza no puede autorizarse a sí mismo. */
  async grant(dto: AuthorizationDto, ctx: ActionContext) {
    if (dto.userId === ctx.actor.id)
      throw new ForbiddenException('Nadie puede otorgarse una autorización a sí mismo');
    return this.prisma.$transaction(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: dto.userId } });
      if (!u || u.type !== 'INTERNO' || u.status !== 'ACTIVO')
        throw new BusinessError('PERSONA_INVALIDA', 'Debe ser un usuario interno activo');
      const m = await tx.testMethod.findUnique({ where: { id: dto.methodId } });
      if (!m || !m.active)
        throw new BusinessError('METODO_INVALIDO', 'Método inexistente o inactivo');
      const authorizedAt = dto.authorizedAt ? toDate(dto.authorizedAt) : chileToday();
      if (authorizedAt > chileToday())
        throw new BusinessError('FECHA_INVALIDA', 'La fecha de autorización no puede ser futura');
      const validUntil = dto.validUntil ? toDate(dto.validUntil) : null;
      if (validUntil && validUntil < authorizedAt)
        throw new BusinessError(
          'FECHA_INVALIDA',
          'La vigencia no puede terminar antes de otorgarse',
        );
      const existing = await tx.personnelAuthorization.findFirst({
        where: { userId: dto.userId, methodId: dto.methodId, status: { not: 'REVOCADA' } },
      });
      if (existing)
        throw new BusinessError(
          'AUTORIZACION_EXISTENTE',
          'La persona ya tiene una autorización para este método (revóquela antes de otorgar otra)',
        );
      const a = await tx.personnelAuthorization.create({
        data: {
          userId: dto.userId,
          methodId: dto.methodId,
          basis: dto.basis,
          authorizedAt,
          validUntil,
          grantedById: ctx.actor.id,
        },
        include: AUTH_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'personal',
          action: 'autorizar',
          entity: 'PersonnelAuthorization',
          entityId: a.id,
          after: {
            userId: a.userId,
            methodId: a.methodId,
            validUntil: a.validUntil,
            basis: a.basis,
          },
        },
        tx,
      );
      return a;
    });
  }

  /** Suspender, reactivar o revocar (definitivo), siempre con motivo. */
  async act(
    id: string,
    action: 'suspend' | 'reactivate' | 'revoke',
    dto: AuthorizationActionDto,
    ctx: ActionContext,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT 1 FROM personnel_authorizations WHERE id = ${id}::uuid FOR UPDATE`;
      const a = await tx.personnelAuthorization.findUnique({ where: { id } });
      if (!a) throw new NotFoundException('Autorización no encontrada');
      if (a.version !== dto.version) throw new ConcurrencyError();
      const allowed = {
        suspend: ['VIGENTE'],
        reactivate: ['SUSPENDIDA'],
        revoke: ['VIGENTE', 'SUSPENDIDA'],
      }[action];
      if (!allowed.includes(a.status))
        throw new BusinessError(
          'ESTADO_INVALIDO',
          `La autorización está ${a.status.toLowerCase()}`,
        );
      if (action === 'reactivate' && a.userId === ctx.actor.id)
        throw new ForbiddenException('Nadie puede reactivar su propia autorización');
      const status = (
        { suspend: 'SUSPENDIDA', reactivate: 'VIGENTE', revoke: 'REVOCADA' } as const
      )[action];
      const updated = await tx.personnelAuthorization.update({
        where: { id },
        data: {
          status,
          version: { increment: 1 },
          ...(action === 'revoke'
            ? { revokedById: ctx.actor.id, revokedAt: new Date(), revokeReason: dto.reason }
            : {}),
        },
        include: AUTH_INCLUDE,
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'personal',
          action: { suspend: 'suspender', reactivate: 'reactivar', revoke: 'revocar' }[action],
          entity: 'PersonnelAuthorization',
          entityId: id,
          before: { status: a.status },
          after: { status },
          reason: dto.reason,
        },
        tx,
      );
      return updated;
    });
  }

  async addTraining(dto: TrainingDto, ctx: ActionContext) {
    return this.prisma.$transaction(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: dto.userId } });
      if (!u || u.type !== 'INTERNO')
        throw new BusinessError('PERSONA_INVALIDA', 'Debe ser un usuario interno');
      const completedAt = toDate(dto.completedAt);
      if (completedAt > chileToday())
        throw new BusinessError('FECHA_INVALIDA', 'La fecha de término no puede ser futura');
      const t = await tx.personnelTraining.create({
        data: {
          userId: dto.userId,
          title: dto.title,
          provider: dto.provider ?? null,
          completedAt,
          hours: dto.hours ? new Prisma.Decimal(dto.hours) : null,
          notes: dto.notes ?? null,
          recordedById: ctx.actor.id,
        },
      });
      await this.audit.record(
        {
          ...auditBase(ctx),
          module: 'personal',
          action: 'registrar_formacion',
          entity: 'PersonnelTraining',
          entityId: t.id,
          after: t,
        },
        tx,
      );
      return t;
    });
  }
}
