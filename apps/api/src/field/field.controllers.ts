import { approvedLeaveDays } from '../leave/leave.util';
import { listedName } from '../team/listed-name';
import { ABSENT_FROM, isAbsentDay, isSunday } from './day-status';
import { Body, Controller, Get, Post, Query, Res } from '@nestjs/common';
import {
  CheckInCreate,
  CheckInListQuery,
  FieldListQuery,
  ROLE_RANK,
  UserListQuery,
  type AttendanceDay,
  type UserSummary,
} from '@ariforce/contracts';
import {
  companyHolidays,
  dcrs,
  geoCaptures,
  roles,
  territories,
  userRoles,
  authSession,
  userInvites,
  userTerritories,
  userDivisionMembers,
  users,
  workTypes,
} from '@ariforce/db';
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { Response } from 'express';
import * as z from 'zod';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { TenantService } from '../common/tenant.service';
import { ZodPipe } from '../common/zod.pipe';
import { decodeCursor, encodeCursor } from '../masters/masters.service';
import { CheckInsService, capDate, err, toCheckIn, type CheckInQuery } from './checkins.service';
import { MAX_RANGE_DAYS, companySettings, dateRange, localDate } from './field.util';
import { isSubmittedReport } from '../dcr/day-report';
import { employeeProfile } from '../team/team.service';

@Controller({ path: 'check-ins', version: '1' })
export class CheckInsController {
  constructor(private readonly svc: CheckInsService) {}

  @Get()
  @RequirePermissions('field:read')
  list(@CurrentPrincipal() p: Principal, @Query(new ZodPipe(CheckInListQuery)) q: CheckInQuery) {
    return this.svc.list(p, q);
  }

  /** 201 created, 200 on an idempotent replay of the same clientId. */
  @Post()
  @RequirePermissions('field:write')
  async create(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(CheckInCreate)) b: CheckInCreate,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.svc.create(p, b);
    res.status(r.replay ? 200 : 201);
    return r.body;
  }
}

/** Per user per day: present / incomplete / absent / leave / holiday (team rows, gap #3). */
@Controller({ path: 'attendance', version: '1' })
export class AttendanceController {
  constructor(
    private readonly tenant: TenantService,
    private readonly checkIns: CheckInsService,
  ) {}

  @Get()
  @RequirePermissions('field:read')
  list(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodPipe(FieldListQuery)) q: z.infer<typeof FieldListQuery>,
  ) {
    return this.tenant.run(p, async (tx) => {
      const s = await companySettings(tx, p);
      const today = localDate(new Date(), s.timezone);
      const from = q.from ?? q.to ?? today;
      const to = q.to ?? (q.from && q.from > today ? q.from : today);
      if (to < from) throw err(422, 'VALIDATION', 'to is before from');
      const days = dateRange(from, to);
      if (days.length > MAX_RANGE_DAYS)
        throw err(422, 'VALIDATION', `Range is limited to ${MAX_RANGE_DAYS} days`);

      const uw = [
        this.checkIns.userFilter(p, q.userId, users.id),
        sql`${users.deletedAt} is null`,
        eq(users.status, 'active'),
        q.territoryId
          ? inArray(
              users.id,
              tx
                .select({ id: userTerritories.userId })
                .from(userTerritories)
                .where(
                  inArray(
                    userTerritories.territoryId,
                    this.checkIns.territorySubtree(tx, q.territoryId),
                  ),
                ),
            )
          : undefined,
      ].filter(Boolean) as SQL[];
      const team = await tx
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(and(...uw))
        .orderBy(asc(users.name));
      const ids = team.map((u) => u.id);
      const d = capDate(s.timezone);
      const caps = ids.length
        ? await tx
            .select()
            .from(geoCaptures)
            .where(
              and(
                inArray(geoCaptures.userId, ids),
                inArray(geoCaptures.kind, ['punch_in', 'visit', 'punch_out']),
                sql`${d} between ${from}::date and ${to}::date`,
              ),
            )
        : [];
      // Leave/holiday come from the day's submitted DCR work type (drafts ignored), else the approved
      // tour plan's first session.
      const dayRows = ids.length
        ? await tx
            .select({
              userId: dcrs.userId,
              date: dcrs.date,
              workTypeId: dcrs.workTypeId,
              kind: workTypes.kind,
            })
            .from(dcrs)
            .innerJoin(workTypes, eq(workTypes.id, dcrs.workTypeId))
            .where(
              and(
                inArray(dcrs.userId, ids),
                sql`${dcrs.date} between ${from} and ${to}`,
                sql`${dcrs.deletedAt} is null`,
                isSubmittedReport(dcrs),
              ),
            )
        : [];
      type TpRow = { userId: string; date: string; workTypeId: string; kind: string };
      let tpList: TpRow[] = [];
      if (ids.length) {
        const res = (await tx.execute(sql`
          select s.user_id as "userId", s.date, s.work_type_id as "workTypeId", wt.kind::text as kind
          from plan_sessions s
          join tour_plans tp on tp.user_id = s.user_id and tp.deleted_at is null
            and (exists (select 1 from tour_plan_submissions ts where ts.tour_plan_id = tp.id
                   and ts.deleted_at is null and ts.status = 'approved' and s.date::date = any(ts.dates))
                 or (tp.status = 'approved' and not exists (select 1 from tour_plan_submissions ts2
                   where ts2.tour_plan_id = tp.id and ts2.deleted_at is null)))
            and tp.month = date_trunc('month', s.date::date)::date
          join work_types wt on wt.id = s.work_type_id
          where s.deleted_at is null and s.user_id in (${sql.join(
            ids.map((i) => sql`${i}::uuid`),
            sql`, `,
          )})
            and s.date between ${from} and ${to}
          order by s.session_no`)) as unknown as { rows?: TpRow[] } | TpRow[];
        tpList = Array.isArray(res) ? res : (res.rows ?? []);
      }
      const key = (u: string, dt: string) => `${u}|${dt}`;
      const plan = new Map<string, { workTypeId: string; kind: string }>();
      for (const r of tpList)
        if (!plan.has(key(r.userId, r.date))) plan.set(key(r.userId, r.date), r);
      for (const r of dayRows) plan.set(key(r.userId, r.date), r);
      // Approved leave (#51) wins over plan/DCR kinds when there is no punch-in.
      const leaveMap = new Map(
        (await approvedLeaveDays(tx, ids, from, to)).map((l) => [key(l.userId, l.date), l]),
      );
      const holidayRows = await tx
        .select({ date: companyHolidays.date })
        .from(companyHolidays)
        .where(
          and(
            isNull(companyHolidays.deletedAt),
            sql`${companyHolidays.date} between ${from}::date and ${to}::date`,
          ),
        );
      const holidays = new Set(holidayRows.map((r) => String(r.date).slice(0, 10)));
      const pendingLeave = ids.length
        ? (
            await tx.execute<{ user_id: string; from_date: string; to_date: string }>(sql`
              select user_id, to_char(from_date, 'YYYY-MM-DD') as from_date,
                     to_char(to_date, 'YYYY-MM-DD') as to_date
              from leave_requests
              where deleted_at is null and status = 'pending'
                and user_id in (${sql.join(
                  ids.map((i) => sql`${i}::uuid`),
                  sql`, `,
                )})
                and from_date <= ${to}::date and to_date >= ${from}::date`)
          ).rows
        : [];
      const onPendingLeave = (userId: string, dt: string) =>
        pendingLeave.some((r) => r.user_id === userId && r.from_date <= dt && r.to_date >= dt);
      const byDay = new Map<string, typeof caps>();
      for (const c of caps) {
        const k = key(c.userId, localDate(c.capturedAt, s.timezone));
        byDay.set(k, [...(byDay.get(k) ?? []), c]);
      }

      const all: AttendanceDay[] = [];
      for (const dt of [...days].reverse())
        for (const u of team) {
          const c = byDay.get(key(u.id, dt)) ?? [];
          const pin = c.find((x) => x.kind === 'punch_in');
          const pout = c.find((x) => x.kind === 'punch_out');
          const wt = plan.get(key(u.id, dt));
          const lv = leaveMap.get(key(u.id, dt));
          const holiday = holidays.has(dt) || wt?.kind === 'holiday';
          const leave = !!lv || wt?.kind === 'leave' || onPendingLeave(u.id, dt);
          const status: AttendanceDay['status'] = pin
            ? pout || dt < today
              ? pout
                ? 'present'
                : 'incomplete'
              : 'incomplete'
            : leave
              ? 'leave'
              : holiday || (dt >= ABSENT_FROM && dt < today && isSunday(dt))
                ? 'holiday'
                : isAbsentDay({
                      date: dt,
                      today,
                      punchedIn: false,
                      leave: false,
                      holiday: false,
                    }) || dt < ABSENT_FROM
                  ? 'absent'
                  : 'incomplete';
          all.push({
            userId: u.id,
            userName: u.name,
            date: dt,
            status,
            punchIn: pin ? toCheckIn(pin, s.timezone) : null,
            punchOut: pout ? toCheckIn(pout, s.timezone) : null,
            visits: c.filter((x) => x.kind === 'visit').length,
            workTypeId: wt?.workTypeId ?? null,
            leave: lv ? { requestId: lv.requestId, typeCode: lv.typeCode, half: lv.half } : null,
          });
        }
      if (q.sort === 'date') all.reverse();
      const limit = q.limit ?? 50;
      const offset = decodeCursor(q.cursor);
      return {
        items: all.slice(offset, offset + limit),
        nextCursor: offset + limit < all.length ? encodeCursor(offset + limit) : null,
        serverTime: new Date().toISOString(),
        ...(q.includeTotal === 'true' ? { total: all.length } : {}),
      };
    });
  }
}

/** Team directory (gap #3): the caller plus their reporting line; company-wide roles see everyone. */
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(
    private readonly tenant: TenantService,
    private readonly checkIns: CheckInsService,
  ) {}

  @Get()
  @RequirePermissions('me:read')
  list(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodPipe(UserListQuery)) q: z.infer<typeof UserListQuery>,
  ) {
    return this.tenant.run(p, async (tx) => {
      const wide = p.teamUserIds === null || p.roles.includes('system_admin');
      const where = [
        sql`${users.deletedAt} is null`,
        wide ? undefined : inArray(users.id, p.teamUserIds ?? []),
        p.roles.includes('system_admin')
          ? undefined
          : sql`(
              not division_books_on(${p.companyId})
              or ${users.id} = ${p.userId}
              or exists (
                select 1 from user_division_members mine
                join user_division_members theirs
                  on theirs.division_id = mine.division_id
                 and theirs.ended_on is null and theirs.deleted_at is null
                 and theirs.user_id = ${users.id}
                where mine.user_id = ${p.userId}
                  and mine.ended_on is null and mine.deleted_at is null
              )
            )`,
        q.status ? eq(users.status, q.status) : undefined,
        q.hasLogin === 'true'
          ? sql`${users.authUserId} is not null`
          : q.hasLogin === 'false'
            ? sql`${users.authUserId} is null`
            : undefined,
        q.managerId ? eq(users.managerId, q.managerId) : undefined,
        q.q
          ? or(
              ilike(users.name, `%${q.q}%`),
              ilike(users.employeeCode, `%${q.q}%`),
              ilike(users.email, `%${q.q}%`),
            )
          : undefined,
        q.role
          ? inArray(
              users.id,
              tx
                .select({ id: userRoles.userId })
                .from(userRoles)
                .innerJoin(roles, eq(roles.id, userRoles.roleId))
                .where(eq(roles.key, q.role)),
            )
          : undefined,
        q.territoryId
          ? inArray(
              users.id,
              tx
                .select({ id: userTerritories.userId })
                .from(userTerritories)
                .where(
                  inArray(
                    userTerritories.territoryId,
                    this.checkIns.territorySubtree(tx, q.territoryId),
                  ),
                ),
            )
          : undefined,
      ].filter(Boolean) as SQL[];
      const sort = q.sort ?? 'name';
      const field = sort.replace(/^-/, '');
      if (!['name', 'employeeCode'].includes(field))
        throw err(422, 'VALIDATION', `Unknown sort field ${field}`);
      const dir = sort.startsWith('-') ? desc : asc;
      const limit = q.limit ?? 50;
      const offset = decodeCursor(q.cursor);
      const rows = await tx
        .select()
        .from(users)
        .where(and(...where))
        .orderBy(dir(field === 'name' ? users.name : users.employeeCode), asc(users.id))
        .limit(limit + 1)
        .offset(offset);
      const page = rows.slice(0, limit);
      const ids = page.map((r) => r.id);
      const rr = ids.length
        ? await tx
            .select({ userId: userRoles.userId, key: roles.key })
            .from(userRoles)
            .innerJoin(roles, eq(roles.id, userRoles.roleId))
            .where(inArray(userRoles.userId, ids))
        : [];
      const tt = ids.length
        ? await tx
            .select({
              userId: userTerritories.userId,
              id: userTerritories.territoryId,
              name: territories.name,
              code: territories.code,
              level: territories.level,
            })
            .from(userTerritories)
            .innerJoin(territories, eq(territories.id, userTerritories.territoryId))
            .where(inArray(userTerritories.userId, ids))
            .orderBy(desc(userTerritories.isPrimary), asc(territories.name))
        : [];
      const mem = ids.length
        ? await tx
            .select({
              userId: userDivisionMembers.userId,
              divisionId: userDivisionMembers.divisionId,
            })
            .from(userDivisionMembers)
            .where(
              and(
                inArray(userDivisionMembers.userId, ids),
                isNull(userDivisionMembers.endedOn),
                isNull(userDivisionMembers.deletedAt),
              ),
            )
            .orderBy(asc(userDivisionMembers.startedOn))
        : [];
      const mgrIds = [...new Set(page.map((u) => u.managerId).filter((x): x is string => !!x))];
      const mgrs = mgrIds.length
        ? await tx
            .select({ id: users.id, name: users.name })
            .from(users)
            .where(inArray(users.id, mgrIds))
        : [];
      const authIds = page.map((u) => u.authUserId).filter((x): x is string => !!x);
      const seen = authIds.length
        ? await tx
            .select({
              a: authSession.userId,
              at: sql<string>`max(${authSession.updatedAt})::text`,
            })
            .from(authSession)
            .where(inArray(authSession.userId, authIds))
            .groupBy(authSession.userId)
        : [];
      const inv = ids.length
        ? await tx
            .selectDistinctOn([userInvites.userId], {
              userId: userInvites.userId,
              expiresAt: userInvites.expiresAt,
            })
            .from(userInvites)
            .where(
              and(
                inArray(userInvites.userId, ids),
                sql`${userInvites.usedAt} is null and ${userInvites.revokedAt} is null`,
              ),
            )
            .orderBy(userInvites.userId, desc(userInvites.expiresAt))
        : [];
      const now = Date.now();
      const items: UserSummary[] = page.map((u) => {
        const open = inv.find((i) => i.userId === u.id);
        const hasLogin = !!u.authUserId;
        const ur = rr.filter((r) => r.userId === u.id).map((r) => r.key);
        const top = [...ur].sort((a, b) => ROLE_RANK[b] - ROLE_RANK[a])[0] ?? null;
        const at = seen.find((x) => x.a === u.authUserId)?.at;
        return {
          id: u.id,
          name: listedName(u.name, u.status, u.hrStatus),
          email: u.email,
          employeeCode: u.employeeCode,
          phone: u.phone,
          designation: u.designation,
          joinedOn: u.joinedOn,
          dateOfBirth: u.dateOfBirth,
          ...employeeProfile(u),
          roles: ur,
          primaryRole: top,
          rank: top ? ROLE_RANK[top] : 0,
          managerId: u.managerId,
          managerName: mgrs.find((m) => m.id === u.managerId)?.name ?? null,
          territoryIds: tt.filter((t) => t.userId === u.id).map((t) => t.id),
          divisionId: mem.find((m) => m.userId === u.id)?.divisionId ?? null,
          territories: tt
            .filter((t) => t.userId === u.id)
            .map(({ id, name, code, level }) => ({ id, name, code, level })),
          status: u.status,
          version: u.version,
          lastActiveAt: at ? new Date(at).toISOString() : null,
          hasLogin,
          inviteStatus: hasLogin
            ? 'accepted'
            : !open
              ? 'none'
              : open.expiresAt.getTime() > now
                ? 'pending'
                : 'expired',
          inviteExpiresAt: !hasLogin && open ? open.expiresAt.toISOString() : null,
        };
      });
      const out: Record<string, unknown> = {
        items,
        nextCursor: rows.length > limit ? encodeCursor(offset + limit) : null,
        serverTime: new Date().toISOString(),
      };
      if (q.includeTotal === 'true') {
        const [t] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(users)
          .where(and(...where));
        out.total = t!.n;
      }
      return out;
    });
  }
}
