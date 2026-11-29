/**
 * One Play-review company on the database this process is pointed at.
 * Two logins: a business manager and an area business manager, fake outlets only.
 * Copies the source company's work types. Adds a fake division, three products, and
 * one route in each fare band for each review login. Writes only the play-review company.
 * Refuses to run unless PLAY_REVIEW_CONFIRM=yes. Does not print the database URL.
 *
 * The password step skips the email code because two_factor_enabled is false.
 * users.review_account lets the phone pass Developer options after sign-in.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import pg from 'pg';

if (process.env.PLAY_REVIEW_CONFIRM !== 'yes') {
  throw new Error('Set PLAY_REVIEW_CONFIRM=yes to create the Play review company.');
}

const url = process.env.DATABASE_PUBLIC_URL ?? process.env.DIRECT_URL;
if (!url) throw new Error('DATABASE_PUBLIC_URL is required');

const SLUG = 'play-review';
const REP_EMAIL = 'review.rep@arighnapharma.com';
const MANAGER_EMAIL = 'review.manager@arighnapharma.com';

const pool = new pg.Pool({ connectionString: url, ssl: false, max: 1 });
type Sql = pg.PoolClient;

function password() {
  return `Review-${randomBytes(9).toString('base64url')}`;
}

async function territory(
  db: Sql,
  companyId: string,
  parentId: string | null,
  parentPath: string | null,
  level: string,
  code: string,
  name: string,
) {
  const found = await db.query<{ id: string; path: string }>(
    `select id, path from territories where company_id = $1 and code = $2 and deleted_at is null`,
    [companyId, code],
  );
  if (found.rows[0]) return found.rows[0];
  const id = randomUUID();
  const path = parentPath ? `${parentPath}.${id}` : id;
  await db.query(
    `insert into territories (id, company_id, parent_id, level, code, name, path)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, companyId, parentId, level, code, name, path],
  );
  return { id, path };
}

async function login(
  db: Sql,
  opts: {
    companyId: string;
    email: string;
    name: string;
    code: string;
    role: string;
    managerId: string | null;
    territoryId: string;
  },
) {
  const existing = await db.query<{ id: string; auth_user_id: string | null }>(
    `select id, auth_user_id from users where company_id = $1 and lower(email) = lower($2) and deleted_at is null`,
    [opts.companyId, opts.email],
  );
  let userId = existing.rows[0]?.id;
  let authId = existing.rows[0]?.auth_user_id ?? null;
  let createdPassword: string | null = null;
  if (!userId) {
    userId = randomUUID();
    await db.query(
      `insert into users (id, company_id, email, name, employee_code, manager_id, status, review_account)
       values ($1, $2, $3, $4, $5, $6, 'active', true)`,
      [userId, opts.companyId, opts.email, opts.name, opts.code, opts.managerId],
    );
  } else {
    await db.query(
      `update users set review_account = true, manager_id = $2, status = 'active', updated_at = now()
       where id = $1`,
      [userId, opts.managerId],
    );
  }
  const auth = await db.query<{ id: string }>(
    `select id from auth_user where lower(email) = lower($1)`,
    [opts.email],
  );
  authId = authId ?? auth.rows[0]?.id ?? randomUUID();
  const saved = await db.query<{ id: string }>(
    `insert into auth_user (id, name, email, email_verified, two_factor_enabled)
     values ($1, $2, $3, true, false)
     on conflict (email) do update set two_factor_enabled = false, name = excluded.name, updated_at = now()
     returning id`,
    [authId, opts.name, opts.email],
  );
  authId = saved.rows[0]!.id;
  const acc = await db.query<{ id: string }>(
    `select id from auth_account where user_id = $1 and provider_id = 'credential'`,
    [authId],
  );
  if (!acc.rows[0]) {
    createdPassword = password();
    await db.query(
      `insert into auth_account (id, account_id, provider_id, user_id, password)
       values ($1, $2, 'credential', $2, $3)`,
      [randomUUID(), authId, await hashPassword(createdPassword)],
    );
  }
  await db.query(`update users set auth_user_id = $1 where id = $2`, [authId, userId]);
  await db.query(
    `insert into user_roles (company_id, user_id, role_id)
     select $1, $2, r.id from roles r where r.company_id = $1 and r.key = $3
     on conflict do nothing`,
    [opts.companyId, userId, opts.role],
  );
  await db.query(
    `insert into user_territories (company_id, user_id, territory_id, is_primary)
     values ($1, $2, $3, true)
     on conflict do nothing`,
    [opts.companyId, userId, opts.territoryId],
  );
  return { userId, createdPassword };
}

async function outlet(
  db: Sql,
  table: 'doctors' | 'chemists',
  companyId: string,
  territoryId: string,
  name: string,
) {
  const found = await db.query(
    `select id from ${table} where company_id = $1 and name = $2 and deleted_at is null`,
    [companyId, name],
  );
  if (found.rowCount) return;
  await db.query(
    `insert into ${table} (id, company_id, territory_id, name) values ($1, $2, $3, $4)`,
    [randomUUID(), companyId, territoryId, name],
  );
}

async function assertReviewCompany(db: Sql, companyId: string) {
  const row = await db.query<{ slug: string }>(`select slug from companies where id = $1`, [
    companyId,
  ]);
  if (row.rows[0]?.slug !== SLUG) throw new Error('Refusing to write outside the review company.');
}

async function copyWorkTypes(db: Sql, companyId: string, sourceId: string) {
  const added = await db.query(
    `insert into work_types (
       id, company_id, code, name, kind, counts_as_field_day, allowance_band, requires_location, active
     )
     select gen_random_uuid(), $1, s.code, s.name, s.kind, s.counts_as_field_day,
            s.allowance_band, s.requires_location, s.active
     from work_types s
     where s.company_id = $2
       and s.deleted_at is null
       and s.active
       and not exists (
         select 1 from work_types t
         where t.company_id = $1 and t.code = s.code and t.deleted_at is null
       )`,
    [companyId, sourceId],
  );
  return added.rowCount ?? 0;
}

async function ensureProducts(db: Sql, companyId: string) {
  const division = await db.query<{ id: string }>(
    `select id from divisions where company_id = $1 and code = 'PR-DIV' and deleted_at is null`,
    [companyId],
  );
  let divisionId = division.rows[0]?.id;
  if (!divisionId) {
    divisionId = randomUUID();
    await db.query(
      `insert into divisions (id, company_id, code, name) values ($1, $2, 'PR-DIV', 'Review')`,
      [divisionId, companyId],
    );
  }
  const products = [
    ['PR-TAB', 'Review Tablet', 'tablet', false],
    ['PR-CAP', 'Review Capsule', 'capsule', false],
    ['PR-SMP', 'Review Sample', 'tablet', true],
  ] as const;
  let added = 0;
  for (const [code, name, form, sample] of products) {
    const found = await db.query(
      `select id from products where company_id = $1 and upper(code) = $2 and deleted_at is null`,
      [companyId, code],
    );
    if (found.rowCount) continue;
    await db.query(
      `insert into products (
         id, company_id, division_id, code, name, form, mrp, ptr, pts, is_sample
       ) values ($1, $2, $3, $4, $5, $6, 10.00, 8.00, 8.00, $7)`,
      [randomUUID(), companyId, divisionId, code, name, form, sample],
    );
    added += 1;
  }
  return added;
}

const REVIEW_ROUTES = [
  { category: 'hq', to: 'Review Town', km: 8 },
  { category: 'ex', to: 'Review Ex', km: 24 },
  { category: 'os', to: 'Review Outstation', km: 80 },
] as const;

async function ensureRoutes(db: Sql, companyId: string, userId: string, hqId: string) {
  let added = 0;
  for (const [index, route] of REVIEW_ROUTES.entries()) {
    const found = await db.query(
      `select id from sfc_routes
       where company_id = $1 and user_id = $2 and category = $3
         and from_place = 'Review HQ' and to_place = $4 and deleted_at is null`,
      [companyId, userId, route.category, route.to],
    );
    if (found.rowCount) continue;
    const both = (route.km * 2).toFixed(2);
    await db.query(
      `insert into sfc_routes (
         id, company_id, user_id, hq_territory_id, sort_order, from_place, to_place,
         one_way_km, both_way_km, actual_fare, travel_mode, category, created_by
       ) values ($1, $2, $3, $4, $5, 'Review HQ', $6, $7, $8, true, 'bike', $9, $3)`,
      [
        randomUUID(),
        companyId,
        userId,
        hqId,
        index,
        route.to,
        route.km.toFixed(2),
        both,
        route.category,
      ],
    );
    added += 1;
  }
  return added;
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `alter table users add column if not exists review_account boolean default false not null`,
    );
    await client.query(
      `insert into public.ariforce_migrations (name) values ('0089_review_account') on conflict do nothing`,
    );
    const source = await client.query<{ id: string }>(
      `select c.id
       from companies c
       join users u on u.company_id = c.id and u.deleted_at is null
       where c.slug <> $1
       group by c.id
       order by count(*) desc
       limit 1`,
      [SLUG],
    );
    const sourceId = source.rows[0]?.id;
    if (!sourceId) throw new Error('No company to copy roles from.');

    const company = await client.query<{ id: string }>(
      `insert into companies (id, name, slug)
       values ($1, 'AriForce Play Review', $2)
       on conflict (slug) do update set name = excluded.name
       returning id`,
      [randomUUID(), SLUG],
    );
    const companyId = company.rows[0]!.id;
    await client.query(
      `insert into roles (id, company_id, key, name, rank, permissions)
       select gen_random_uuid(), $1, key, name, rank, permissions
       from roles where company_id = $2
       on conflict (company_id, key) do nothing`,
      [companyId, sourceId],
    );

    const india = await territory(
      client,
      companyId,
      null,
      null,
      'national',
      'PR-IN',
      'Review India',
    );
    const zone = await territory(
      client,
      companyId,
      india.id,
      india.path,
      'zone',
      'PR-EZ',
      'Review East',
    );
    const region = await territory(
      client,
      companyId,
      zone.id,
      zone.path,
      'region',
      'PR-WB',
      'Review Bengal',
    );
    const area = await territory(
      client,
      companyId,
      region.id,
      region.path,
      'area',
      'PR-AREA',
      'Review Area',
    );
    const hq = await territory(
      client,
      companyId,
      area.id,
      area.path,
      'headquarter',
      'PR-HQ',
      'Review HQ',
    );

    const manager = await login(client, {
      companyId,
      email: MANAGER_EMAIL,
      name: 'Review Manager',
      code: 'PR-ABM',
      role: 'area_business_manager',
      managerId: null,
      territoryId: area.id,
    });
    const rep = await login(client, {
      companyId,
      email: REP_EMAIL,
      name: 'Review Rep',
      code: 'PR-BM',
      role: 'business_manager',
      managerId: manager.userId,
      territoryId: hq.id,
    });

    await outlet(client, 'doctors', companyId, hq.id, 'Dr Review Clinic');
    await outlet(client, 'doctors', companyId, hq.id, 'Dr Sample Chamber');
    await outlet(client, 'chemists', companyId, hq.id, 'Review Medical Store');
    await assertReviewCompany(client, companyId);
    const workTypes = await copyWorkTypes(client, companyId, sourceId);
    const products = await ensureProducts(client, companyId);
    const routes =
      (await ensureRoutes(client, companyId, manager.userId, hq.id)) +
      (await ensureRoutes(client, companyId, rep.userId, hq.id));
    await client.query('commit');

    const lines = [
      manager.createdPassword
        ? `manager ${MANAGER_EMAIL} ${manager.createdPassword}`
        : `manager ${MANAGER_EMAIL} already had a password`,
      rep.createdPassword
        ? `rep ${REP_EMAIL} ${rep.createdPassword}`
        : `rep ${REP_EMAIL} already had a password`,
      `work types added ${workTypes}`,
      `products added ${products}`,
      `routes added ${routes}`,
    ];
    process.stdout.write(`${lines.join('\n')}\n`);
  } catch (e) {
    await client.query('rollback');
    const message = e instanceof Error ? e.message : 'Play review setup failed';
    throw new Error(message.replace(/postgres(?:ql)?:\/\/\S+/gi, '[redacted]'), { cause: e });
  } finally {
    client.release();
    await pool.end();
  }
}

await main();
