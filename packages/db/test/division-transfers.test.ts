import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';

const OWNER = process.env.DIRECT_URL;

const C = '01950000-0000-7000-8000-000000000001';
const HQ = '01950000-0000-7000-8000-000000000010';
const ADMIN = '01950000-0000-7000-8000-0000000000a1';
const DIRECTOR = '01950000-0000-7000-8000-0000000000a2';
const RBM = '01950000-0000-7000-8000-0000000000a3';
const ABM = '01950000-0000-7000-8000-0000000000a4';
const BM = '01950000-0000-7000-8000-0000000000a5';
const DOC = '01950000-0000-7000-8000-0000000000c1';
const CHE = '01950000-0000-7000-8000-0000000000c2';
const STO = '01950000-0000-7000-8000-0000000000c3';
const P1 = '01950000-0000-7000-8000-0000000000b1';
const P2 = '01950000-0000-7000-8000-0000000000b2';
const DIV_AD = '01950000-0000-7000-8000-0000000000e1';
const DIV_NS = '01950000-0000-7000-8000-0000000000e2';
const OTHER = '01950000-0000-7000-8000-0000000000f1';
const OTHER_DIV = '01950000-0000-7000-8000-0000000000f2';
const WT = '01950000-0000-7000-8000-0000000000a6';
const POL = '01950000-0000-7000-8000-0000000000a7';

async function code(db: Pool | PoolClient, sql: string, params: unknown[] = []) {
  try {
    await db.query(sql, params);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

describeRun();

function describeRun() {
  if (!OWNER) {
    it.skip('division transfers need DIRECT_URL', () => {});
    return;
  }

  let pool: Pool;
  let keeper = '';
  let cns = '';

  beforeAll(async () => {
    pool = new Pool({ connectionString: OWNER });
    const db = pool;
    await db.query(`delete from companies where id in ($1, $2)`, [C, OTHER]);
    await db.query(
      `insert into companies (id, name, slug) values ($1, 'ARIGHNA PHARMA PVT. LTD.', 'div-test'), ($2, 'Other', 'div-other')`,
      [C, OTHER],
    );
    await db.query(
      `insert into territories (id, company_id, level, code, name, path) values
        ($1, $2, 'headquarter', 'HQ-BURDWAN', 'Burdwan', $5),
        ($3, $4, 'national', 'IN', 'India', $6)`,
      [HQ, C, OTHER_DIV, OTHER, HQ, OTHER_DIV],
    );
    await db.query(
      `insert into divisions (id, company_id, code, name) values
        ($1, $2, 'ANTI_DEPRESSANTS', 'Anti-Depressants'),
        ($3, $2, 'NSAIDS', 'NSAIDs'),
        ($4, $5, 'OTHER', 'Other')`,
      [DIV_AD, C, DIV_NS, OTHER_DIV, OTHER],
    );
    await db.query(
      `insert into products (id, company_id, division_id, code, name) values
        ($1, $2, $3, 'AD-1', 'Tablet A'),
        ($4, $2, $3, 'AD-2', 'Tablet B'),
        ($5, $2, $6, 'NS-1', 'Tablet C')`,
      [P1, C, DIV_AD, P2, '01950000-0000-7000-8000-0000000000b3', DIV_NS],
    );
    const roles = [
      ['01950000-0000-7000-8000-000000000091', 'system_admin', 'System Admin', 0],
      ['01950000-0000-7000-8000-000000000092', 'director', 'Director', 8],
      ['01950000-0000-7000-8000-000000000093', 'regional_business_manager', 'RBM', 3],
      ['01950000-0000-7000-8000-000000000094', 'area_business_manager', 'ABM', 2],
      ['01950000-0000-7000-8000-000000000095', 'business_manager', 'BM', 1],
    ] as const;
    for (const [id, key, name, rank] of roles) {
      await db.query(
        `insert into roles (id, company_id, key, name, rank) values ($1, $2, $3, $4, $5)`,
        [id, C, key, name, rank],
      );
    }
    const people: [string, string, string, string, string | null][] = [
      [ADMIN, 'admin@div.test', 'Admin', 'system_admin', null],
      [DIRECTOR, 'director@div.test', 'Director', 'director', null],
      [RBM, 'rbm@div.test', 'RBM', 'regional_business_manager', DIRECTOR],
      [ABM, 'abm@div.test', 'ABM', 'area_business_manager', RBM],
      [BM, 'bm@div.test', 'BM', 'business_manager', ABM],
    ];
    for (const [id, email, name, role, manager] of people) {
      await db.query(
        `insert into users (id, company_id, email, name, employee_code, manager_id, status)
         values ($1, $2, $3, $4, $5, $6, 'active')`,
        [id, C, email, name, email, manager],
      );
      await db.query(
        `insert into user_roles (company_id, user_id, role_id)
         select $1, $2, id from roles where company_id = $1 and key = $3`,
        [C, id, role],
      );
    }
    await db.query(
      `insert into doctors (id, company_id, territory_id, name) values ($1, $2, $3, 'Dr Sen')`,
      [DOC, C, HQ],
    );
    await db.query(
      `insert into chemists (id, company_id, territory_id, name) values ($1, $2, $3, 'Sen Medical')`,
      [CHE, C, HQ],
    );
    await db.query(
      `insert into stockists (id, company_id, territory_id, name) values ($1, $2, $3, 'Isha Enterprise')`,
      [STO, C, HQ],
    );
    await db.query(
      `insert into work_types (id, company_id, code, name, kind) values ($1, $2, 'FIELD', 'Field', 'field')`,
      [WT, C],
    );
    await db.query(
      `insert into leave_policies (id, company_id, code, name) values ($1, $2, 'CL', 'Casual')`,
      [POL, C],
    );
    const adopted = await db.query(`select division_adopt($1, 'ARIGHNA', 'Arighna') as id`, [
      ADMIN,
    ]);
    keeper = adopted.rows[0].id as string;
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('adopts the therapy rows into one field force and leaves history on the product', async () => {
    const products = await pool.query(
      `select division_id, category_id is not null as categorised from products where company_id = $1 and deleted_at is null`,
      [C],
    );
    expect(products.rows).toHaveLength(3);
    expect(products.rows.every((r) => r.division_id === keeper && r.categorised)).toBe(true);
    const cats = await pool.query(
      `select code from product_categories where company_id = $1 and deleted_at is null order by code`,
      [C],
    );
    expect(cats.rows.map((r) => r.code)).toEqual(['ANTI_DEPRESSANTS', 'NSAIDS']);
    const gone = await pool.query(
      `select count(*)::int as n from divisions where id in ($1, $2) and deleted_at is null`,
      [DIV_AD, DIV_NS],
    );
    expect(gone.rows[0].n).toBe(0);
    const members = await pool.query(
      `select count(*)::int as n from user_division_members where division_id = $1 and ended_on is null`,
      [keeper],
    );
    expect(members.rows[0].n).toBe(5);
    const cover = await pool.query(
      `select count(*)::int as n from doctor_division_coverage where division_id = $1 and ended_on is null`,
      [keeper],
    );
    expect(cover.rows[0].n).toBe(1);
    const open = await pool.query(`select signup_open from divisions where id = $1`, [keeper]);
    expect(open.rows[0].signup_open).toBe(true);
    const again = await pool.query(`select division_adopt($1, 'ARIGHNA', 'Arighna') as id`, [
      ADMIN,
    ]);
    expect(again.rows[0].id).toBe(keeper);
    const cats2 = await pool.query(
      `select count(*)::int as n from product_categories where company_id = $1 and deleted_at is null`,
      [C],
    );
    expect(cats2.rows[0].n).toBe(2);
  });

  it('creates a second division with the next short code, and refuses a field person', async () => {
    const created = await pool.query(`select division_create($1, 'CNS', 'CNS') as id`, [ADMIN]);
    cns = created.rows[0].id as string;
    const adminIn = await pool.query(
      `select 1 from user_division_members where user_id = $1 and division_id = $2 and ended_on is null`,
      [ADMIN, cns],
    );
    expect(adminIn.rowCount).toBe(1);
    const bmIn = await pool.query(
      `select 1 from user_division_members where user_id = $1 and division_id = $2 and ended_on is null`,
      [BM, cns],
    );
    expect(bmIn.rowCount).toBe(0);
    const signup = await pool.query(`select signup_open from divisions where id = $1`, [cns]);
    expect(signup.rows[0].signup_open).toBe(false);
    expect(await code(pool, `select division_grant_member($1, $2, $3)`, [ADMIN, BM, cns])).toBe(
      'FIELD_HAS_ONE',
    );
    const again = await pool.query(`select division_create($1, null, 'CNS') as id`, [ADMIN]);
    const againCode = await pool.query(`select code from divisions where id = $1`, [
      again.rows[0].id,
    ]);
    expect(againCode.rows[0].code).toBe('CNS2');
    expect(await code(pool, `select division_create($1, 'X', 'X')`, [RBM])).toBe('NOT_ADMIN');
    await pool.query(`select division_grant_member($1, $2, $3)`, [ADMIN, DIRECTOR, cns]);
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('set local role ariforce_app');
      await client.query(`select set_config('app.current_company_id', $1, true)`, [C]);
      await client.query(`select division_rename($1, $2, 'Neuropsychiatric')`, [ADMIN, cns]);
      const named = await client.query(`select code, name from divisions where id = $1`, [cns]);
      expect(named.rows[0]).toEqual({ code: 'NEUR', name: 'Neuropsychiatric' });
      await client.query('commit');
    } finally {
      client.release();
    }
  });

  it('refuses a person transfer until open work is finished and the new manager is in that division', async () => {
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [RBM, BM, cns, ABM]),
    ).toBe('NOT_ADMIN');
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [
        ADMIN,
        DIRECTOR,
        cns,
        ADMIN,
      ]),
    ).toBe('NOT_FIELD');
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, keeper, ABM]),
    ).toBe('SAME_DIVISION');
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, ABM]),
    ).toBe('MANAGER_OTHER_DIVISION');
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, BM]),
    ).toBe('MANAGER_IS_SELF');
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, ADMIN]),
    ).toBe('MANAGER_NOT_IN_LINE');

    await pool.query(
      `insert into dcrs (id, company_id, user_id, date, work_type_id, status) values ('01950000-0000-7000-8000-0000000000d2',$1,$2,'2026-11-02',$3,'submitted')`,
      [C, BM, WT],
    );
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, DIRECTOR]),
    ).toBe('OPEN_WORK');
    await pool.query(`update dcrs set status = 'approved' where user_id = $1`, [BM]);

    await pool.query(
      `insert into expense_claims (id, company_id, user_id, month, status) values ('01950000-0000-7000-8000-0000000000d3',$1,$2,'2026-11-01','draft')`,
      [C, BM],
    );
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, DIRECTOR]),
    ).toBe('OPEN_WORK');
    await pool.query(`update expense_claims set status = 'paid' where user_id = $1`, [BM]);

    await pool.query(
      `insert into leave_requests (id, company_id, user_id, policy_id, year, from_date, to_date, days, status)
       values ('01950000-0000-7000-8000-0000000000d4',$1,$2,$3,2026,'2026-11-03','2026-11-03',1,'pending')`,
      [C, BM, POL],
    );
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, DIRECTOR]),
    ).toBe('OPEN_WORK');
    await pool.query(`update leave_requests set status = 'cancelled' where user_id = $1`, [BM]);

    await pool.query(
      `insert into tour_plans (id, company_id, user_id, month, status) values ('01950000-0000-7000-8000-0000000000d5',$1,$2,'2026-12-01','draft')`,
      [C, BM],
    );
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, DIRECTOR]),
    ).toBe('OPEN_WORK');
    await pool.query(`update tour_plans set status = 'approved' where user_id = $1`, [BM]);

    await pool.query(
      `insert into stock_statements (id, company_id, stockist_id, division_id, month, status, submitted_by)
       values ('01950000-0000-7000-8000-0000000000d6',$1,$2,$3,'2026-11-01','draft',$4)`,
      [C, STO, keeper, BM],
    );
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, DIRECTOR]),
    ).toBe('OPEN_WORK');
    await pool.query(`update stock_statements set status = 'approved' where submitted_by = $1`, [
      BM,
    ]);

    await pool.query(`update users set status = 'suspended' where id = $1`, [BM]);
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, DIRECTOR]),
    ).toBe('USER_NOT_FOUND');
    await pool.query(`update users set status = 'active' where id = $1`, [BM]);
  });

  it('moves the person and not their doctor, chemist, or past sale', async () => {
    await pool.query(
      `insert into sales_actuals (id, company_id, territory_id, product_id, month, kind, quantity, value)
       values ('01950000-0000-7000-8000-0000000000b9',$1,$2,$3,'2026-11-01','secondary',4,100)`,
      [C, HQ, P1],
    );
    await pool.query(`select division_transfer_person($1,$2,$3,$4)`, [ADMIN, ABM, cns, DIRECTOR]);
    await pool.query(`select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, ABM]);
    const home = await pool.query(
      `select division_id from user_division_members where user_id = $1 and ended_on is null`,
      [BM],
    );
    expect(home.rows.map((r) => r.division_id)).toEqual([cns]);
    const old = await pool.query(
      `select ended_on is not null as ended from user_division_members where user_id = $1 and division_id = $2`,
      [BM, keeper],
    );
    expect(old.rows[0].ended).toBe(true);
    const mgr = await pool.query(`select manager_id from users where id = $1`, [BM]);
    expect(mgr.rows[0].manager_id).toBe(ABM);
    const docs = await pool.query(
      `select division_id from doctor_division_coverage where doctor_id = $1 and ended_on is null`,
      [DOC],
    );
    expect(docs.rows.map((r) => r.division_id)).toEqual([keeper]);
    await pool.query(`select division_move_product($1,$2,$3)`, [ADMIN, P1, cns]);
    const product = await pool.query(
      `select division_id, category_id from products where id = $1`,
      [P1],
    );
    expect(product.rows[0].division_id).toBe(cns);
    expect(product.rows[0].category_id).toBeTruthy();
    const sale = await pool.query(
      `select product_id, value from sales_actuals where company_id = $1 and product_id = $2`,
      [C, P1],
    );
    expect(sale.rows[0]).toMatchObject({ product_id: P1, value: '100.00' });
    const event = await pool.query(
      `select from_division_id, to_division_id from division_events where product_id = $1 and kind = 'product_move'`,
      [P1],
    );
    expect(event.rows[0]).toEqual({ from_division_id: keeper, to_division_id: cns });
    expect(await code(pool, `select division_move_product($1,$2,$3)`, [RBM, P1, keeper])).toBe(
      'NOT_ADMIN',
    );
    expect(await code(pool, `select division_move_product($1,$2,$3)`, [ADMIN, P1, OTHER_DIV])).toBe(
      'DIVISION_CLOSED',
    );
  });

  it('assigns a shared doctor and chemist to the second division without copying the person', async () => {
    expect(await code(pool, `select division_cover_doctor($1,$2,$3,$4)`, [RBM, DOC, cns, HQ])).toBe(
      'NOT_IN_DIVISION',
    );
    await pool.query(`select division_cover_doctor($1,$2,$3,$4)`, [ADMIN, DOC, cns, HQ]);
    expect(
      await code(pool, `select division_cover_doctor($1,$2,$3,$4)`, [ADMIN, DOC, cns, HQ]),
    ).toBe('ALREADY_COVERED');
    const people = await pool.query(`select count(*)::int as n from doctors where id = $1`, [DOC]);
    expect(people.rows[0].n).toBe(1);
    await pool.query(`select division_uncover_doctor($1,$2,$3)`, [ADMIN, DOC, cns]);
    const open = await pool.query(
      `select count(*)::int as n from doctor_division_coverage where doctor_id = $1 and division_id = $2 and ended_on is null`,
      [DOC, cns],
    );
    expect(open.rows[0].n).toBe(0);
    await pool.query(`select division_cover_doctor($1,$2,$3,$4)`, [ADMIN, DOC, cns, HQ]);
    await pool.query(`select division_cover_chemist($1,$2,$3,$4)`, [ADMIN, CHE, cns, HQ]);
    expect(
      await code(pool, `select division_cover_chemist($1,$2,$3,$4)`, [ADMIN, CHE, cns, HQ]),
    ).toBe('ALREADY_COVERED');
    await pool.query(`select division_uncover_chemist($1,$2,$3)`, [ADMIN, CHE, cns]);
    const chemist = await pool.query(`select name from chemists where id = $1`, [CHE]);
    expect(chemist.rows[0].name).toBe('Sen Medical');
  });

  it('lets one stockist file a statement in each division and blocks an unlink while one is open', async () => {
    await pool.query(`select division_link_stockist($1,$2,$3)`, [ADMIN, STO, cns]);
    expect(await code(pool, `select division_link_stockist($1,$2,$3)`, [ADMIN, STO, cns])).toBe(
      'ALREADY_LINKED',
    );
    await pool.query(
      `insert into stock_statements (id, company_id, stockist_id, division_id, month, status)
       values ('01950000-0000-7000-8000-0000000000d7',$1,$2,$3,'2026-10-01','draft')`,
      [C, STO, cns],
    );
    const both = await pool.query(
      `select count(*)::int as n from stock_statements where stockist_id = $1 and month in ('2026-10-01','2026-11-01')`,
      [STO],
    );
    expect(both.rows[0].n).toBe(2);
    expect(
      await code(
        pool,
        `insert into stock_statements (id, company_id, stockist_id, division_id, month, status)
         values ('01950000-0000-7000-8000-0000000000d8',$1,$2,$3,'2026-10-01','draft')`,
        [C, STO, cns],
      ),
    ).toContain('stock_statements_stockist_division_month_uq');
    expect(await code(pool, `select division_unlink_stockist($1,$2,$3)`, [ADMIN, STO, cns])).toBe(
      'STATEMENT_OPEN',
    );
    await pool.query(
      `update stock_statements set status = 'approved' where stockist_id = $1 and division_id = $2`,
      [STO, cns],
    );
    await pool.query(`select division_unlink_stockist($1,$2,$3)`, [ADMIN, STO, cns]);
    const link = await pool.query(
      `select ended_on is not null as ended from stockist_divisions where stockist_id = $1 and division_id = $2`,
      [STO, cns],
    );
    expect(link.rows[0].ended).toBe(true);
  });

  it('closes only an empty division, reopens it, and deletes one that was never used', async () => {
    expect(await code(pool, `select division_close($1,$2)`, [ADMIN, cns])).toBe('CLOSE_HAS_PEOPLE');
    await pool.query(`select division_transfer_person($1,$2,$3,$4)`, [ADMIN, ABM, keeper, RBM]);
    await pool.query(`select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, keeper, ABM]);
    expect(await code(pool, `select division_close($1,$2)`, [ADMIN, cns])).toBe(
      'CLOSE_HAS_PRODUCTS',
    );
    await pool.query(`select division_move_product($1,$2,$3)`, [ADMIN, P1, keeper]);
    await pool.query(`select division_close($1,$2)`, [ADMIN, cns]);
    expect(
      await code(pool, `select division_transfer_person($1,$2,$3,$4)`, [ADMIN, BM, cns, DIRECTOR]),
    ).toBe('DIVISION_CLOSED');
    await pool.query(`select division_reopen($1,$2)`, [ADMIN, cns]);
    const alive = await pool.query(
      `select active, closed_at is null as open from divisions where id = $1`,
      [cns],
    );
    expect(alive.rows[0]).toEqual({ active: true, open: true });
    expect(await code(pool, `select division_delete_unused($1,$2)`, [ADMIN, keeper])).toBe(
      'DIVISION_USED',
    );
    const empty = await pool.query(`select division_create($1, 'EMPTY', 'Empty') as id`, [ADMIN]);
    await pool.query(`select division_delete_unused($1,$2)`, [ADMIN, empty.rows[0].id]);
    const removed = await pool.query(
      `select deleted_at is not null as gone from divisions where id = $1`,
      [empty.rows[0].id],
    );
    expect(removed.rows[0].gone).toBe(true);
    expect(
      await code(
        pool,
        `insert into user_division_members (company_id, user_id, division_id) values ($1,$2,$3)`,
        [C, BM, cns],
      ),
    ).toBe('FIELD_MEMBERSHIP');
  });

  it('folds therapy divisions into one field force', async () => {
    const company = '01950000-0000-7000-8000-000000000301';
    const hq = '01950000-0000-7000-8000-000000000310';
    const ad = '01950000-0000-7000-8000-0000000003e1';
    const ns = '01950000-0000-7000-8000-0000000003e2';
    const tablet = '01950000-0000-7000-8000-0000000003b1';
    await pool.query(`insert into companies (id, name, slug) values ($1, 'Fold Co', 'fold-co')`, [
      company,
    ]);
    await pool.query(
      `insert into territories (id, company_id, level, code, name, path) values ($1,$2,'headquarter','HQ','HQ',$3)`,
      [hq, company, hq],
    );
    await pool.query(
      `insert into divisions (id, company_id, code, name) values
        ($1,$2,'ANTI_DEPRESSANTS','Anti-Depressants'),
        ($3,$2,'NSAIDS','NSAIDs')`,
      [ad, company, ns],
    );
    await pool.query(
      `insert into products (id, company_id, division_id, code, name) values ($1,$2,$3,'TAB','Tablet')`,
      [tablet, company, ad],
    );
    const keeper = await pool.query(`select division_fold_into_one($1, 'FOLD', 'Fold') as id`, [
      company,
    ]);
    const live = await pool.query(
      `select code, name from divisions where company_id = $1 and deleted_at is null`,
      [company],
    );
    expect(live.rows).toEqual([{ code: 'FOLD', name: 'Fold' }]);
    const cats = await pool.query(
      `select code from product_categories where company_id = $1 and deleted_at is null order by code`,
      [company],
    );
    expect(cats.rows.map((row) => row.code)).toEqual(['ANTI_DEPRESSANTS', 'NSAIDS']);
    const product = await pool.query(
      `select division_id, category_id is not null as categorised from products where id = $1`,
      [tablet],
    );
    expect(product.rows[0].division_id).toBe(keeper.rows[0].id);
    expect(product.rows[0].categorised).toBe(true);
    const again = await pool.query(`select division_fold_into_one($1, 'FOLD', 'Fold') as id`, [
      company,
    ]);
    expect(again.rows[0].id).toBe(keeper.rows[0].id);
  });
}
