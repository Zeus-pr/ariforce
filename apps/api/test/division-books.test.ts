import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { createDb, createPool } from '@ariforce/db';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import type { Principal } from '../src/auth/principal';
import { configureApp } from '../src/bootstrap';
import { TenantService } from '../src/common/tenant.service';
import { DivisionBooksService } from '../src/divisions/division-books.service';

const OWNER = process.env.DIRECT_URL;
const APP = process.env.DATABASE_URL;

const C = '01950000-0000-7000-8000-000000000101';
const HQ = '01950000-0000-7000-8000-000000000110';
const ADMIN = '01950000-0000-7000-8000-0000000001a1';
const DIRECTOR = '01950000-0000-7000-8000-0000000001a2';
const RBM = '01950000-0000-7000-8000-0000000001a3';
const ABM = '01950000-0000-7000-8000-0000000001a4';
const BM = '01950000-0000-7000-8000-0000000001a5';
const NEWER = '01950000-0000-7000-8000-0000000001a8';
const DIST = '01950000-0000-7000-8000-0000000001a9';
const DIV = '01950000-0000-7000-8000-0000000001e1';
const P1 = '01950000-0000-7000-8000-0000000001b1';
const DOC = '01950000-0000-7000-8000-0000000001c1';
const STO = '01950000-0000-7000-8000-0000000001c3';
const WT = '01950000-0000-7000-8000-0000000001a6';

function who(id: string, roles: Principal['roles']): Principal {
  return {
    authUserId: id,
    sessionId: id,
    userId: id,
    companyId: C,
    roles,
    permissions: [],
    territoryIds: [],
    scopePaths: null,
    teamUserIds: null,
    requestId: id,
    ip: null,
    userAgent: null,
  };
}

async function code(fn: () => Promise<unknown>) {
  try {
    await fn();
    return null;
  } catch (e) {
    if (e instanceof HttpException) {
      const body = e.getResponse() as { code?: string; message?: string };
      return body;
    }
    throw e;
  }
}

if (!OWNER || !APP) {
  it.skip('division books need a local database', () => {});
} else {
  let owner: Pool;
  let svc: DivisionBooksService;
  let appPool: ReturnType<typeof createPool>;
  const admin = who(ADMIN, ['system_admin']);
  const director = who(DIRECTOR, ['director']);
  const rbm = who(RBM, ['regional_business_manager']);

  beforeAll(async () => {
    owner = new Pool({ connectionString: OWNER });
    appPool = createPool(APP);
    svc = new DivisionBooksService(new TenantService(createDb(appPool) as never));
    await owner.query(`delete from dcrs where company_id = $1`, [C]);
    await owner.query(`delete from user_roles where company_id = $1`, [C]);
    await owner.query(`delete from user_division_members where company_id = $1`, [C]);
    await owner.query(`delete from doctor_division_coverage where company_id = $1`, [C]);
    await owner.query(`delete from stockist_divisions where company_id = $1`, [C]);
    await owner.query(`delete from division_events where company_id = $1`, [C]);
    await owner.query(`delete from users where company_id = $1`, [C]);
    await owner.query(`delete from doctors where company_id = $1`, [C]);
    await owner.query(`delete from stockists where company_id = $1`, [C]);
    await owner.query(`delete from products where company_id = $1`, [C]);
    await owner.query(`delete from product_categories where company_id = $1`, [C]);
    await owner.query(`delete from work_types where company_id = $1`, [C]);
    await owner.query(`delete from roles where company_id = $1`, [C]);
    await owner.query(`delete from divisions where company_id = $1`, [C]);
    await owner.query(`delete from territories where company_id = $1`, [C]);
    await owner.query(`delete from companies where id = $1`, [C]);
    await owner.query(
      `insert into companies (id, name, slug) values ($1, 'Division books', 'div-books')`,
      [C],
    );
    await owner.query(
      `insert into territories (id, company_id, level, code, name, path) values ($1,$2,'headquarter','HQ-B','Burdwan',$3)`,
      [HQ, C, HQ],
    );
    await owner.query(
      `insert into divisions (id, company_id, code, name) values ($1,$2,'ANTI_DEPRESSANTS','Anti-Depressants')`,
      [DIV, C],
    );
    await owner.query(
      `insert into products (id, company_id, division_id, code, name) values ($1,$2,$3,'AD-9','Tablet')`,
      [P1, C, DIV],
    );
    const roles = [
      ['01950000-0000-7000-8000-000000000191', 'system_admin', 0],
      ['01950000-0000-7000-8000-000000000192', 'director', 8],
      ['01950000-0000-7000-8000-000000000193', 'regional_business_manager', 3],
      ['01950000-0000-7000-8000-000000000194', 'area_business_manager', 2],
      ['01950000-0000-7000-8000-000000000195', 'business_manager', 1],
    ] as const;
    for (const [id, key, rank] of roles) {
      await owner.query(
        `insert into roles (id, company_id, key, name, rank) values ($1,$2,$3,$4,$5)`,
        [id, C, key, key, rank],
      );
    }
    const people: [string, string, string | null][] = [
      [ADMIN, 'system_admin', null],
      [DIRECTOR, 'director', null],
      [RBM, 'regional_business_manager', DIRECTOR],
      [ABM, 'area_business_manager', RBM],
      [BM, 'business_manager', ABM],
    ];
    for (const [id, role, manager] of people) {
      await owner.query(
        `insert into users (id, company_id, email, name, employee_code, manager_id, status)
         values ($1,$2,$3,$4,$3,$5,'active')`,
        [id, C, `${id}@books.test`, role, manager],
      );
      await owner.query(
        `insert into user_roles (company_id, user_id, role_id)
         select $1, $2, id from roles where company_id = $1 and key = $3`,
        [C, id, role],
      );
    }
    await owner.query(
      `insert into doctors (id, company_id, territory_id, name) values ($1,$2,$3,'Dr Sen')`,
      [DOC, C, HQ],
    );
    await owner.query(
      `insert into stockists (id, company_id, territory_id, name) values ($1,$2,$3,'Isha')`,
      [STO, C, HQ],
    );
    await owner.query(
      `insert into work_types (id, company_id, code, name, kind) values ($1,$2,'FIELD','Field','field')`,
      [WT, C],
    );
  });

  afterAll(async () => {
    await appPool?.end();
    await owner?.end();
  });

  it('adopts, creates, transfers, moves, assigns, and closes through the service', async () => {
    const adopted = (await svc.adopt(admin, 'ARIGHNA', 'Arighna')) as { id: string };
    const created = (await svc.create(admin, 'CNS')) as { id: string };
    const list = await svc.list(admin);
    expect(list.items.map((b) => b.code).sort()).toEqual(['ARIG', 'CNS']);
    const structure = await svc.book(admin, adopted.id);
    expect(structure.productRows.map((row) => row.name)).toEqual(['Tablet']);
    expect(structure.people.map((row) => row.name).sort()).toEqual([
      'area_business_manager',
      'business_manager',
      'director',
      'regional_business_manager',
    ]);
    expect(structure.unused).toBe(false);
    const empty = await svc.book(admin, created.id);
    expect(empty.people).toEqual([]);
    expect(empty.productRows).toEqual([]);
    expect(empty.unused).toBe(true);
    const roster = await svc.roster(admin);
    expect(roster.directors.map((row) => row.name)).toEqual(['director']);
    expect(roster.field.some((row) => row.name === 'business_manager')).toBe(true);
    await svc.rename(admin, created.id, 'Neuropsychiatric');
    const named = await owner.query(`select code, name from divisions where id = $1`, [created.id]);
    expect(named.rows[0]).toEqual({ code: 'NEUR', name: 'Neuropsychiatric' });
    expect(await code(() => svc.create(director, 'No'))).toMatchObject({ code: 'NOT_ADMIN' });

    await owner.query(
      `insert into dcrs (id, company_id, user_id, date, work_type_id, status)
       values ('01950000-0000-7000-8000-0000000001d2',$1,$2,'2026-11-02',$3,'submitted')`,
      [C, BM, WT],
    );
    const blocked = await code(() => svc.transferPerson(admin, BM, created.id, DIRECTOR));
    expect(blocked?.code).toBe('OPEN_WORK');
    expect(blocked?.message).toContain('DCR');
    await owner.query(`update dcrs set status = 'approved' where user_id = $1`, [BM]);

    await svc.grant(admin, created.id, DIRECTOR);
    await svc.transferPerson(admin, ABM, created.id, DIRECTOR);
    await svc.transferPerson(admin, BM, created.id, ABM);
    const home = await owner.query(
      `select division_id from user_division_members where user_id = $1 and ended_on is null`,
      [BM],
    );
    expect(home.rows[0].division_id).toBe(created.id);

    await svc.moveProduct(admin, P1, created.id);
    const product = await owner.query(`select division_id from products where id = $1`, [P1]);
    expect(product.rows[0].division_id).toBe(created.id);
    const hiddenProduct = await owner.query(`select division_product_ok($1, $2) as ok`, [RBM, P1]);
    expect(hiddenProduct.rows[0].ok).toBe(false);
    const seenProduct = await owner.query(`select division_product_ok($1, $2) as ok`, [BM, P1]);
    expect(seenProduct.rows[0].ok).toBe(true);
    expect(await code(() => svc.coverDoctor(rbm, DOC, created.id, HQ))).toMatchObject({
      code: 'NOT_IN_DIVISION',
    });
    await svc.coverDoctor(admin, DOC, created.id, HQ);
    await svc.uncoverDoctor(admin, DOC, adopted.id);
    const hiddenDoctor = await owner.query(`select division_outlet_ok($1, 'doctor', $2) as ok`, [
      RBM,
      DOC,
    ]);
    expect(hiddenDoctor.rows[0].ok).toBe(false);
    const seenDoctor = await owner.query(`select division_outlet_ok($1, 'doctor', $2) as ok`, [
      BM,
      DOC,
    ]);
    expect(seenDoctor.rows[0].ok).toBe(true);
    await svc.coverDoctor(admin, DOC, adopted.id, HQ);
    await svc.linkStockist(admin, STO, created.id);

    expect(await code(() => svc.close(admin, created.id))).toMatchObject({
      code: 'CLOSE_HAS_PEOPLE',
    });
    await svc.transferPerson(admin, ABM, adopted.id, RBM);
    await svc.transferPerson(admin, BM, adopted.id, ABM);
    await svc.moveProduct(admin, P1, adopted.id);
    await svc.close(admin, created.id);
    const closed = await svc.list(admin);
    expect(closed.items.find((b) => b.id === created.id)?.active).toBe(false);
    await svc.reopen(admin, created.id);
    expect((await svc.list(admin)).items.find((b) => b.id === created.id)?.active).toBe(true);
  });

  it('places a field person who has never belonged to a division', async () => {
    await owner.query(
      `insert into users (id, company_id, email, name, employee_code, status)
       values ($1,$2,'newer@books.test','Newer','NEWER','active')`,
      [NEWER, C],
    );
    await owner.query(
      `insert into user_roles (company_id, user_id, role_id)
       select $1, $2, id from roles where company_id = $1 and key = 'business_manager'`,
      [C, NEWER],
    );
    const home = await owner.query(
      `select id from divisions where company_id = $1 and name = 'Arighna' and deleted_at is null`,
      [C],
    );
    const divisionId = home.rows[0].id as string;
    expect(await code(() => svc.transferPerson(admin, NEWER, divisionId, RBM))).toMatchObject({
      code: 'NO_MEMBERSHIP',
    });
    await svc.placePerson(admin, NEWER, divisionId, RBM);
    const placed = await owner.query(
      `select division_id, manager_id from user_division_members m
       join users u on u.id = m.user_id
       where m.user_id = $1 and m.ended_on is null`,
      [NEWER],
    );
    expect(placed.rows[0].division_id).toBe(divisionId);
    const manager = await owner.query(`select manager_id from users where id = $1`, [NEWER]);
    expect(manager.rows[0].manager_id).toBe(RBM);
    expect(await code(() => svc.placePerson(admin, NEWER, divisionId, RBM))).toMatchObject({
      code: 'ALREADY_PLACED',
    });
  });

  it('lets a distribution head see every division’s products and stockists without a membership', async () => {
    await owner.query(
      `insert into roles (id, company_id, key, name, rank)
       values ('01950000-0000-7000-8000-000000000196',$1,'distribution_head','Distribution Head',0)`,
      [C],
    );
    await owner.query(
      `insert into users (id, company_id, email, name, employee_code, status)
       values ($1,$2,'dist@books.test','Distribution','DIST','active')`,
      [DIST, C],
    );
    await owner.query(
      `insert into user_roles (company_id, user_id, role_id)
       select $1, $2, id from roles where company_id = $1 and key = 'distribution_head'`,
      [C, DIST],
    );
    const members = await owner.query(
      `select count(*)::int as n from user_division_members where user_id = $1 and ended_on is null`,
      [DIST],
    );
    expect(members.rows[0].n).toBe(0);
    const product = await owner.query(`select division_product_ok($1, $2) as ok`, [DIST, P1]);
    const stockist = await owner.query(`select division_outlet_ok($1, 'stockist', $2) as ok`, [
      DIST,
      STO,
    ]);
    const doctor = await owner.query(`select division_outlet_ok($1, 'doctor', $2) as ok`, [
      DIST,
      DOC,
    ]);
    expect(product.rows[0].ok).toBe(true);
    expect(stockist.rows[0].ok).toBe(true);
    expect(doctor.rows[0].ok).toBe(false);
  });

  it('mounts the division routes', async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = configureApp(mod.createNestApplication({ bodyParser: false }));
    await app.init();
    const http = request(app.getHttpServer());
    expect((await http.get('/v1/division-books')).status).toBe(401);
    expect((await http.post('/v1/division-books/stockists/link').send({})).status).toBe(401);
    expect((await http.post('/v1/division-books/transfer-person').send({})).status).toBe(401);
    await app.close();
  });
}
