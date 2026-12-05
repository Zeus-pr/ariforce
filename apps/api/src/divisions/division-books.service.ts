import { HttpException, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { Principal } from '../auth/principal';
import { TenantService } from '../common/tenant.service';

const TEXT: Record<string, string> = {
  NOT_ADMIN: 'Only a system admin can do this.',
  ACTOR_NOT_FOUND: 'Your account is not active.',
  DIVISION_CLOSED: 'That division is closed.',
  DIVISION_NOT_FOUND: 'That division was not found.',
  DIVISION_CODE_TAKEN: 'That division code is already used.',
  DIVISION_USED: 'This division has been used, so it stays on record.',
  NOT_FIELD: 'Only a field person can be transferred.',
  NO_MEMBERSHIP: 'This person is not in a division yet. Place them first.',
  ALREADY_PLACED: 'This person is already in a division. Transfer them instead.',
  SAME_DIVISION: 'They are already in that division.',
  OPEN_WORK: 'Finish their open work before transferring them.',
  MANAGER_IS_SELF: 'A person cannot report to themselves.',
  MANAGER_NOT_FOUND: 'The new manager was not found.',
  MANAGER_OTHER_DIVISION: 'The new manager has to belong to the destination division.',
  MANAGER_NOT_IN_LINE: 'The new manager has to be in the sales line of that division.',
  USER_NOT_FOUND: 'That person was not found.',
  FIELD_HAS_ONE: 'A field person belongs to one division. Transfer them instead.',
  NOT_OVERSIGHT: 'Only a director or a system admin can be added to another division.',
  FIELD_MEMBERSHIP: 'A field person must belong to exactly one division.',
  PRODUCT_NOT_FOUND: 'That product was not found.',
  NOT_ALLOWED: 'You cannot change this division’s book.',
  NOT_IN_DIVISION: 'You are not in that division.',
  DOCTOR_NOT_FOUND: 'That doctor was not found.',
  CHEMIST_NOT_FOUND: 'That chemist was not found.',
  STOCKIST_NOT_FOUND: 'That stockist was not found.',
  TERRITORY_NOT_FOUND: 'That headquarters was not found.',
  ALREADY_COVERED: 'This division already works that customer.',
  NOT_COVERED: 'This division does not work that customer.',
  ALREADY_LINKED: 'This division already bills that stockist.',
  NOT_LINKED: 'This division does not bill that stockist.',
  STATEMENT_OPEN: 'Finish the open stock statement before unlinking the stockist.',
  CLOSE_HAS_PEOPLE: 'Move the field people out before closing this division.',
  CLOSE_HAS_PRODUCTS: 'Move the active products out before closing this division.',
  CLOSE_HAS_STATEMENTS: 'Finish the open stock statements before closing this division.',
};

const OPEN: Record<string, string> = {
  dcr: 'a DCR that is still draft or submitted',
  expense: 'an expense that is still draft or submitted',
  leave: 'a leave request that is still pending',
  tour_plan: 'a tour plan that is still draft or submitted',
  stock_statement: 'a stock statement that is still draft or pending',
};

type PgErr = { code?: string; message?: string; detail?: string; cause?: PgErr };

function fail(e: unknown): never {
  const err = e as PgErr;
  const src = err.code === 'P0001' ? err : err.cause?.code === 'P0001' ? err.cause : undefined;
  if (!src?.message) throw e;
  const code = src.message;
  const extra = src.detail && OPEN[src.detail] ? ` They still have ${OPEN[src.detail]}.` : '';
  throw new HttpException({ code, message: `${TEXT[code] ?? code}${extra}` }, 422);
}

export type DivisionBook = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  signupOpen: boolean;
  closedAt: string | null;
  fieldPeople: number;
  products: number;
};

@Injectable()
export class DivisionBooksService {
  constructor(private readonly tenant: TenantService) {}

  list(p: Principal) {
    return this.tenant.run(p, async (tx) => {
      const r = await tx.execute<DivisionBook>(sql`
        select d.id, d.code, d.name, d.active,
          d.signup_open as "signupOpen", d.closed_at as "closedAt",
          (select count(*)::int from user_division_members m
            where m.division_id = d.id and m.ended_on is null and m.deleted_at is null
              and division_rank(m.user_id) between 1 and 7) as "fieldPeople",
          (select count(*)::int from products pr
            where pr.division_id = d.id and pr.deleted_at is null and pr.active) as products
        from divisions d
        where d.deleted_at is null
        order by d.name`);
      return { items: r.rows };
    });
  }

  private async call<T extends Record<string, unknown>>(
    p: Principal,
    query: ReturnType<typeof sql>,
    pick: (row: T) => unknown,
  ) {
    try {
      return await this.tenant.run(p, async (tx) => {
        const r = await tx.execute<T>(query);
        return pick(r.rows[0] as T);
      });
    } catch (e) {
      fail(e);
    }
  }

  adopt(p: Principal, code: string, name: string) {
    return this.call<{ id: string }>(
      p,
      sql`select division_adopt(${p.userId}, ${code}, ${name}) as id`,
      (row) => ({ id: row.id }),
    );
  }

  create(p: Principal, code: string, name: string) {
    return this.call<{ id: string }>(
      p,
      sql`select division_create(${p.userId}, ${code}, ${name}) as id`,
      (row) => ({ id: row.id }),
    );
  }

  rename(p: Principal, id: string, name: string) {
    return this.call(p, sql`select division_rename(${p.userId}, ${id}, ${name})`, () => ({
      ok: true,
    }));
  }

  grant(p: Principal, divisionId: string, userId: string) {
    return this.call(
      p,
      sql`select division_grant_member(${p.userId}, ${userId}, ${divisionId})`,
      () => ({ ok: true }),
    );
  }

  placePerson(p: Principal, userId: string, toDivisionId: string, managerId: string) {
    return this.call<{ id: string }>(
      p,
      sql`select division_place_person(${p.userId}, ${userId}, ${toDivisionId}, ${managerId}) as id`,
      (row) => ({ id: row.id }),
    );
  }

  transferPerson(p: Principal, userId: string, toDivisionId: string, managerId: string) {
    return this.call<{ id: string }>(
      p,
      sql`select division_transfer_person(${p.userId}, ${userId}, ${toDivisionId}, ${managerId}) as id`,
      (row) => ({ id: row.id }),
    );
  }

  moveProduct(p: Principal, productId: string, toDivisionId: string) {
    return this.call<{ id: string }>(
      p,
      sql`select division_move_product(${p.userId}, ${productId}, ${toDivisionId}) as id`,
      (row) => ({ id: row.id }),
    );
  }

  coverDoctor(p: Principal, doctorId: string, divisionId: string, territoryId: string) {
    return this.call<{ id: string }>(
      p,
      sql`select division_cover_doctor(${p.userId}, ${doctorId}, ${divisionId}, ${territoryId}) as id`,
      (row) => ({ id: row.id }),
    );
  }

  uncoverDoctor(p: Principal, doctorId: string, divisionId: string) {
    return this.call(
      p,
      sql`select division_uncover_doctor(${p.userId}, ${doctorId}, ${divisionId})`,
      () => ({ ok: true }),
    );
  }

  coverChemist(p: Principal, chemistId: string, divisionId: string, territoryId: string) {
    return this.call<{ id: string }>(
      p,
      sql`select division_cover_chemist(${p.userId}, ${chemistId}, ${divisionId}, ${territoryId}) as id`,
      (row) => ({ id: row.id }),
    );
  }

  uncoverChemist(p: Principal, chemistId: string, divisionId: string) {
    return this.call(
      p,
      sql`select division_uncover_chemist(${p.userId}, ${chemistId}, ${divisionId})`,
      () => ({ ok: true }),
    );
  }

  linkStockist(p: Principal, stockistId: string, divisionId: string) {
    return this.call<{ id: string }>(
      p,
      sql`select division_link_stockist(${p.userId}, ${stockistId}, ${divisionId}) as id`,
      (row) => ({ id: row.id }),
    );
  }

  unlinkStockist(p: Principal, stockistId: string, divisionId: string) {
    return this.call(
      p,
      sql`select division_unlink_stockist(${p.userId}, ${stockistId}, ${divisionId})`,
      () => ({ ok: true }),
    );
  }

  close(p: Principal, id: string) {
    return this.call(p, sql`select division_close(${p.userId}, ${id})`, () => ({ ok: true }));
  }

  reopen(p: Principal, id: string) {
    return this.call(p, sql`select division_reopen(${p.userId}, ${id})`, () => ({ ok: true }));
  }

  remove(p: Principal, id: string) {
    return this.call(p, sql`select division_delete_unused(${p.userId}, ${id})`, () => ({
      ok: true,
    }));
  }
}
