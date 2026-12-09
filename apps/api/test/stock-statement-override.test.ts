import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Pool } from 'pg';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { U } from '@ariforce/db';
import { bearerFor } from './support';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';

const OWNER = process.env.DIRECT_URL;
const APP = process.env.DATABASE_URL;
const PASSWORD = process.env.DEMO_PASSWORD ?? 'ariforce-demo-pass';

describe.skipIf(!OWNER || !APP)('distribution head stock override (real API)', () => {
  let app: INestApplication;
  let owner: Pool;
  const http = () => request(app.getHttpServer());
  let dh = '';
  let company = '';
  let stockist = '';
  let product = '';
  let other = '';
  const ids: string[] = [];

  const statement = async (
    month: string,
    status: 'draft' | 'pending' | 'approved',
    lines: { product: string; opening: number; source: 'carried' | 'typed'; purchase: number }[],
    approvalFor?: string,
  ) => {
    const id = uuidv7();
    ids.push(id);
    let approval: string | null = null;
    if (approvalFor) {
      approval = uuidv7();
      await owner.query(
        `insert into approval_requests (id, company_id, entity_type, entity_id, requested_by, state, current_step)
         values ($1,$2,'stock_statement',$3,$4,'pending',1)`,
        [approval, company, id, U.rep],
      );
      await owner.query(
        `insert into approval_steps (id, company_id, request_id, step_no, approver_user_id, decision)
         values ($1,$2,$3,1,$4,'pending')`,
        [uuidv7(), company, approval, approvalFor],
      );
    }
    await owner.query(
      `insert into stock_statements (id, company_id, stockist_id, month, status, approval_request_id)
       values ($1,$2,$3,$4,$5,$6)`,
      [id, company, stockist, month, status, approval],
    );
    for (const line of lines) {
      await owner.query(
        `insert into stock_statement_lines
           (id, company_id, statement_id, product_id, opening_qty, opening_source, purchase_qty, product_name, pts)
         values ($1,$2,$3,$4,$5,$6,$7,$8,10)`,
        [
          uuidv7(),
          company,
          id,
          line.product,
          line.opening,
          line.source,
          line.purchase,
          line.product === product ? 'Alpha' : 'Beta',
        ],
      );
    }
    return id;
  };

  const opening = async (month: string, productId: string) => {
    const r = await owner.query(
      `select l.opening_qty, l.opening_source
       from stock_statement_lines l
       join stock_statements s on s.id = l.statement_id
       where s.stockist_id = $1 and s.month = $2 and l.product_id = $3 and l.deleted_at is null`,
      [stockist, month, productId],
    );
    return r.rows[0] as { opening_qty: number; opening_source: string } | undefined;
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(mod.createNestApplication({ bodyParser: false }));
    await app.init();
    owner = new Pool({ connectionString: OWNER });
    company = (await owner.query(`select company_id from users where id = $1`, [U.rep])).rows[0]
      .company_id;
    stockist = (
      await owner.query(
        `select s.id from stockists s
         join user_territories ut on ut.territory_id = s.territory_id
         where ut.user_id = $1 and s.deleted_at is null limit 1`,
        [U.rep],
      )
    ).rows[0].id;
    const products = await owner.query(
      `select id from products where company_id = $1 and deleted_at is null and is_sample = false order by name limit 2`,
      [company],
    );
    product = products.rows[0].id;
    other = products.rows[1].id;
    dh = await bearerFor(http, 'dh', PASSWORD);
  });

  afterAll(async () => {
    if (owner && ids.length) {
      await owner.query(`delete from jobs where payload->>'entityId' = any($1::text[])`, [ids]);
      await owner.query(
        `delete from sales_actuals where stockist_id = $1 and month < '2000-01-01'`,
        [stockist],
      );
      await owner.query(`delete from stock_statement_lines where statement_id = any($1::uuid[])`, [
        ids,
      ]);
      await owner.query(
        `delete from approval_steps where request_id in (
        select id from approval_requests where entity_id = any($1::uuid[]))`,
        [ids],
      );
      await owner.query(`delete from approval_requests where entity_id = any($1::uuid[])`, [ids]);
      await owner.query(`delete from stock_statements where id = any($1::uuid[])`, [ids]);
    }
    await owner?.end();
    await app?.close();
  });

  it('refuses a draft, a missing reason, and a negative closing', async () => {
    const draft = await statement('1996-06-01', 'draft', [
      { product, opening: 1, source: 'typed', purchase: 0 },
    ]);
    const approved = await statement('1996-01-01', 'approved', [
      { product, opening: 10, source: 'carried', purchase: 5 },
    ]);
    const draftSave = await http()
      .post(`/v1/stock-statements/${draft}/lines`)
      .set({ authorization: dh })
      .send({
        version: 1,
        reason: 'fix',
        lines: [
          {
            productId: product,
            openingQty: 1,
            purchaseQty: 9,
            freeQty: 0,
            secondaryQty: 0,
            frsQty: 0,
          },
        ],
      });
    expect(draftSave.status).toBe(409);

    const noReason = await http()
      .post(`/v1/stock-statements/${approved}/lines`)
      .set({ authorization: dh })
      .send({
        version: 1,
        lines: [
          {
            productId: product,
            openingQty: 10,
            purchaseQty: 5,
            freeQty: 0,
            secondaryQty: 0,
            frsQty: 0,
          },
        ],
      });
    expect(noReason.status).toBe(422);

    const negative = await http()
      .post(`/v1/stock-statements/${approved}/lines`)
      .set({ authorization: dh })
      .send({
        version: 1,
        reason: 'too much secondary',
        lines: [
          {
            productId: product,
            openingQty: 10,
            purchaseQty: 0,
            freeQty: 0,
            secondaryQty: 40,
            frsQty: 0,
          },
        ],
      });
    expect(negative.status).toBe(422);
    expect(negative.body.error.code).toBe('CLOSING_NEGATIVE');
  });

  it('rolls an approved correction forward and leaves a typed opening', async () => {
    await statement('1997-12-01', 'approved', [
      { product, opening: 0, source: 'typed', purchase: 10 },
    ]);
    const jan = await statement('1998-01-01', 'approved', [
      { product, opening: 10, source: 'carried', purchase: 5 },
      { product: other, opening: 0, source: 'typed', purchase: 3 },
    ]);
    const feb = await statement(
      '1998-02-01',
      'pending',
      [
        { product, opening: 15, source: 'carried', purchase: 0 },
        { product: other, opening: 9, source: 'typed', purchase: 0 },
      ],
      U.area,
    );
    await statement('1998-03-01', 'draft', [
      { product, opening: 15, source: 'carried', purchase: 0 },
      { product: other, opening: 9, source: 'carried', purchase: 0 },
    ]);

    const saved = await http()
      .post(`/v1/stock-statements/${jan}/lines`)
      .set({ authorization: dh })
      .send({
        version: 1,
        reason: 'stockist confirmed the purchase',
        lines: [
          {
            productId: product,
            openingQty: 12,
            purchaseQty: 20,
            freeQty: 0,
            secondaryQty: 0,
            frsQty: 0,
          },
        ],
      });
    expect(saved.status, JSON.stringify(saved.body)).toBe(201);
    expect(saved.body.status).toBe('approved');
    const alpha = saved.body.lines.find((l: { productId: string }) => l.productId === product);
    expect(alpha.closingQty).toBe(32);
    expect(alpha.openingBreak).toBe(true);
    expect(alpha.priorClosing).toBe(10);

    expect(await opening('1997-12-01', product)).toMatchObject({
      opening_qty: 0,
      opening_source: 'typed',
    });
    expect(await opening('1998-02-01', product)).toMatchObject({
      opening_qty: 32,
      opening_source: 'carried',
    });
    expect(await opening('1998-02-01', other)).toMatchObject({
      opening_qty: 9,
      opening_source: 'typed',
    });
    expect(await opening('1998-03-01', product)).toMatchObject({
      opening_qty: 32,
      opening_source: 'carried',
    });

    const febSheet = await http().get(`/v1/stock-statements/${feb}`).set({ authorization: dh });
    const kept = febSheet.body.lines.find((l: { productId: string }) => l.productId === other);
    expect(kept.openingQty).toBe(9);
    expect(kept.openingBreak).toBe(true);
    expect(kept.priorClosing).toBe(3);

    const audit = await owner.query(
      `select before, after from audit_log where entity_id = $1 and action = 'stock_statement.overridden'`,
      [jan],
    );
    expect(audit.rows[0].after.reason).toBe('stockist confirmed the purchase');
    expect(audit.rows[0].before.lines[0].purchaseQty).toBe(5);
    expect(audit.rows[0].after.lines[0].purchaseQty).toBe(20);

    const notes = await owner.query(
      `select payload->>'recipientId' as who from jobs
       where type = 'notify' and payload->>'type' = 'stock_statement.overridden' and payload->>'entityId' = $1`,
      [feb],
    );
    const who = notes.rows.map((r) => r.who);
    expect(who).toContain(U.rep);
    expect(who).toContain(U.area);

    const primary = await owner.query(
      `select quantity from sales_actuals
       where stockist_id = $1 and month = '1998-01-01' and product_id = $2 and kind = 'primary' and deleted_at is null`,
      [stockist, product],
    );
    expect(primary.rows[0].quantity).toBe(20);
  });

  it('saves a cleared opening as zero and carries that zero', async () => {
    const jan = await statement('1995-01-01', 'approved', [
      { product, opening: 4, source: 'typed', purchase: 0 },
    ]);
    await statement('1995-02-01', 'draft', [
      { product, opening: 4, source: 'carried', purchase: 0 },
    ]);
    const saved = await http()
      .post(`/v1/stock-statements/${jan}/lines`)
      .set({ authorization: dh })
      .send({
        version: 1,
        reason: 'stockist had none',
        lines: [
          {
            productId: product,
            openingQty: null,
            purchaseQty: 0,
            freeQty: 0,
            secondaryQty: 0,
            frsQty: 0,
          },
        ],
      });
    expect(saved.status).toBe(201);
    const line = saved.body.lines.find((l: { productId: string }) => l.productId === product);
    expect(line.openingQty).toBe(0);
    expect(line.closingQty).toBe(0);
    expect(await opening('1995-02-01', product)).toMatchObject({
      opening_qty: 0,
      opening_source: 'carried',
    });
  });
});
