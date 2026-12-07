import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import type { PobBar, PobLineView, PobList, PobListQuery, PobTotals } from '@ariforce/contracts';
import type { Tx } from '@ariforce/db';
import { sql, type SQL } from 'drizzle-orm';
import type { Principal } from '../auth/principal';
import { TenantService } from '../common/tenant.service';
import { companySettings, localDate } from '../field/field.util';
import { pobXlsx, type PobFile } from './pob-xlsx';

const EXCEL_CAP = 20000;

function ids(list: string[]) {
  if (!list.length) return sql`array[]::uuid[]`;
  return sql`array[${sql.join(
    list.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]::uuid[]`;
}

async function read<T extends Record<string, unknown>>(tx: Tx, q: SQL): Promise<T[]> {
  const r = await tx.execute(q);
  return ((r as unknown as { rows?: T[] }).rows ?? (r as unknown as T[])) as T[];
}

function monthBounds(month: string) {
  const from = `${month}-01`;
  const [y, mo] = month.split('-').map(Number) as [number, number];
  const to = `${month}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`;
  return { from, to };
}

function decodeCursor(cursor: string | undefined) {
  if (!cursor) return null;
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const [date, id] = raw.split('|');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !id) return 'bad' as const;
  return { date: date!, id };
}

type Row = {
  id: string;
  date: string;
  outlet_kind: 'chemist' | 'stockist';
  outlet_id: string;
  outlet_name: string;
  product_id: string;
  product_name: string;
  quantity: string | number;
  stockist_id: string | null;
  stockist_name: string | null;
  value: string | null;
  user_id: string;
  user_name: string;
  headquarters_id: string | null;
  headquarters_name: string | null;
  territory_name: string | null;
  dcr_id: string;
  dcr_status: 'draft' | 'submitted' | 'approved';
};

const FROM = sql`
  from dcr_call_products p
  join dcr_calls c on c.id = p.call_id
  join dcrs d on d.id = c.dcr_id
  join products pr on pr.id = p.product_id
  join users u on u.id = c.user_id
  left join chemists ch on c.outlet_kind = 'chemist' and ch.id = c.outlet_id
  left join stockists outlet_stockist on c.outlet_kind = 'stockist' and outlet_stockist.id = c.outlet_id
  left join stockists st on st.id = p.stockist_id
  left join territories hq on hq.id = coalesce(ch.territory_id, outlet_stockist.territory_id)
  left join territories patch on patch.id = coalesce(ch.local_territory_id, outlet_stockist.local_territory_id)`;

function whereOf(
  from: string,
  to: string,
  team: string[] | null,
  q: PobListQuery,
  cursor: { date: string; id: string } | null,
) {
  const parts: SQL[] = [
    sql`p.kind = 'pob'`,
    sql`p.deleted_at is null`,
    sql`c.deleted_at is null`,
    sql`d.deleted_at is null`,
    sql`d.status in ('draft', 'submitted', 'approved')`,
    sql`c.outlet_kind in ('chemist', 'stockist')`,
    sql`c.date between ${from}::date and ${to}::date`,
  ];
  if (team) parts.push(sql`c.user_id = any(${ids(team)})`);
  if (q.userId) parts.push(sql`c.user_id = ${q.userId}::uuid`);
  if (q.territoryId)
    parts.push(
      sql`coalesce(ch.territory_id, outlet_stockist.territory_id) = ${q.territoryId}::uuid`,
    );
  if (q.localTerritoryId)
    parts.push(
      sql`coalesce(ch.local_territory_id, outlet_stockist.local_territory_id) = ${q.localTerritoryId}::uuid`,
    );
  if (q.stockistId) parts.push(sql`p.stockist_id = ${q.stockistId}::uuid`);
  if (q.productId) parts.push(sql`p.product_id = ${q.productId}::uuid`);
  const text = q.q?.trim();
  if (text) {
    const like = `%${text}%`;
    parts.push(
      sql`(coalesce(ch.name, outlet_stockist.name, '') ilike ${like}
           or pr.name ilike ${like}
           or coalesce(st.name, '') ilike ${like})`,
    );
  }
  if (cursor) parts.push(sql`(c.date, p.id) < (${cursor.date}::date, ${cursor.id}::uuid)`);
  return sql.join(parts, sql` and `);
}

function lineOf(row: Row): PobLineView {
  return {
    id: row.id,
    date: String(row.date).slice(0, 10),
    outletKind: row.outlet_kind,
    outletId: row.outlet_id,
    outletName: row.outlet_name,
    productId: row.product_id,
    productName: row.product_name,
    quantity: Number(row.quantity) || 0,
    stockistId: row.stockist_id,
    stockistName: row.stockist_name,
    value: row.value == null ? null : Number(row.value),
    userId: row.user_id,
    userName: row.user_name,
    headquartersId: row.headquarters_id,
    headquartersName: row.headquarters_name,
    territoryName: row.territory_name,
    dcrId: row.dcr_id,
    dcrStatus: row.dcr_status,
  };
}

const SELECT = sql`
  select p.id::text, c.date::text, c.outlet_kind::text, c.outlet_id::text,
         coalesce(ch.name, outlet_stockist.name, 'Unknown') as outlet_name,
         pr.id::text as product_id, pr.name as product_name,
         p.quantity, st.id::text as stockist_id, st.name as stockist_name,
         p.value::text, u.id::text as user_id, u.name as user_name,
         hq.id::text as headquarters_id, hq.name as headquarters_name,
         patch.name as territory_name,
         d.id::text as dcr_id, d.status::text as dcr_status`;

@Injectable()
export class PobService {
  constructor(private readonly tenant: TenantService) {}

  list(p: Principal, q: PobListQuery): Promise<PobList> {
    return this.tenant.run(p, async (tx) => {
      const cursor = decodeCursor(q.cursor);
      if (cursor === 'bad')
        throw new HttpException(
          { code: 'VALIDATION', message: 'That page link is not valid.' },
          422,
        );
      const { from, to } = await this.bounds(tx, p, q.month);
      const team = this.team(p, q.userId);
      const where = whereOf(from, to, team, q, cursor);
      const whole = whereOf(from, to, team, q, null);
      const limit = q.limit ?? 50;
      const [rows, totals, byHeadquarters, byProduct, byPerson] = await Promise.all([
        read<Row>(
          tx,
          sql`${SELECT} ${FROM} where ${where}
              order by c.date desc, p.id desc
              limit ${limit + 1}`,
        ),
        this.totals(tx, whole),
        cursor
          ? Promise.resolve([] as PobBar[])
          : this.bars(tx, whole, sql`coalesce(hq.name, 'No headquarters')`),
        cursor ? Promise.resolve([] as PobBar[]) : this.bars(tx, whole, sql`pr.name`),
        cursor ? Promise.resolve([] as PobBar[]) : this.bars(tx, whole, sql`u.name`),
      ]);
      const page = rows.slice(0, limit).map(lineOf);
      const more = rows[limit];
      return {
        items: page,
        nextCursor: more
          ? Buffer.from(`${String(more.date).slice(0, 10)}|${more.id}`).toString('base64url')
          : null,
        totals,
        byHeadquarters,
        byProduct,
        byPerson,
      };
    });
  }

  excel(p: Principal, q: PobListQuery): Promise<Buffer> {
    return this.tenant.run(p, async (tx) => {
      const { from, to } = await this.bounds(tx, p, q.month);
      const team = this.team(p, q.userId);
      const where = whereOf(from, to, team, q, null);
      const [rows, totals, company, me] = await Promise.all([
        read<Row>(
          tx,
          sql`${SELECT} ${FROM} where ${where}
              order by hq.name nulls last, c.date, p.id
              limit ${EXCEL_CAP}`,
        ),
        this.totals(tx, where),
        read<{ name: string }>(tx, sql`select name from companies where id = ${p.companyId}::uuid`),
        read<{ name: string }>(tx, sql`select name from users where id = ${p.userId}::uuid`),
      ]);
      const file: PobFile = {
        company: company[0]?.name ?? 'AriForce',
        preparedFor: me[0]?.name ?? '',
        monthLabel: new Intl.DateTimeFormat('en-IN', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(`${q.month}-01T00:00:00Z`)),
        generatedAt: new Intl.DateTimeFormat('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'Asia/Kolkata',
        }).format(new Date()),
        totals,
        capped: totals.lines > rows.length,
        lines: rows.map(lineOf),
      };
      return pobXlsx(file);
    });
  }

  private async bounds(tx: Tx, p: Principal, month: string) {
    const settings = await companySettings(tx, p);
    const today = localDate(new Date(), settings.timezone);
    const { from, to } = monthBounds(month);
    if (from > today)
      throw new HttpException(
        { code: 'MONTH_IN_FUTURE', message: 'Choose a month that has already started.' },
        422,
      );
    return { from, to: to < today ? to : today };
  }

  private team(p: Principal, userId?: string) {
    const team = p.teamUserIds;
    if (!userId) return team;
    if (team && !team.includes(userId))
      throw new NotFoundException('This person is not on your team');
    return [userId];
  }

  private async bars(tx: Tx, where: SQL, name: SQL): Promise<PobBar[]> {
    const rows = await read<{ name: string; value: string; quantity: number }>(
      tx,
      sql`select ${name} as name,
                 coalesce(sum(p.value), 0)::text as value,
                 coalesce(sum(p.quantity), 0)::int as quantity
          ${FROM} where ${where}
          group by 1
          order by sum(p.value) desc nulls last
          limit 12`,
    );
    return rows
      .filter((row) => row.name)
      .map((row) => ({
        name: row.name,
        value: Number(row.value) || 0,
        quantity: Number(row.quantity) || 0,
      }));
  }

  private async totals(tx: Tx, where: SQL): Promise<PobTotals> {
    const [row] = await read<{ orders: number; lines: number; quantity: number; value: string }>(
      tx,
      sql`select count(distinct c.id)::int as orders,
                 count(*)::int as lines,
                 coalesce(sum(p.quantity), 0)::int as quantity,
                 coalesce(sum(p.value), 0)::text as value
          ${FROM} where ${where}`,
    );
    return {
      orders: Number(row?.orders) || 0,
      lines: Number(row?.lines) || 0,
      quantity: Number(row?.quantity) || 0,
      value: row?.value == null ? 0 : Number(row.value),
    };
  }
}
