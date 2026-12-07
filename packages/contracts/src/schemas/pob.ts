import * as z from 'zod';
import { Id, ListQuery, Month } from './common';

/** One product booked on one chemist or stockist visit. */
export const PobLineView = z
  .object({
    id: Id,
    date: z.iso.date(),
    outletKind: z.enum(['chemist', 'stockist']),
    outletId: Id,
    outletName: z.string(),
    productId: Id,
    productName: z.string(),
    quantity: z.int().min(0),
    stockistId: Id.nullable(),
    stockistName: z.string().nullable(),
    value: z.number().nullable().meta({
      description: 'INR at price to stockist. Null when the product had no price.',
    }),
    userId: Id,
    userName: z.string(),
    headquartersId: Id.nullable(),
    headquartersName: z.string().nullable(),
    territoryName: z.string().nullable(),
    dcrId: Id,
    dcrStatus: z.enum(['draft', 'submitted', 'approved']),
  })
  .meta({ id: 'PobLineView' });
export type PobLineView = z.infer<typeof PobLineView>;

export const PobTotals = z
  .object({
    orders: z.int().min(0),
    lines: z.int().min(0),
    quantity: z.int().min(0),
    value: z.number(),
  })
  .meta({ id: 'PobTotals' });
export type PobTotals = z.infer<typeof PobTotals>;

/** One bar on the POB page. Value is the month total at price to stockist. */
export const PobBar = z
  .object({
    name: z.string(),
    value: z.number(),
    quantity: z.int().min(0),
  })
  .meta({ id: 'PobBar' });
export type PobBar = z.infer<typeof PobBar>;

export const PobList = z
  .object({
    items: z.array(PobLineView),
    nextCursor: z.string().nullable(),
    totals: PobTotals,
    /** Highest twelve for the whole filtered month, not just this page. */
    byHeadquarters: z.array(PobBar),
    byProduct: z.array(PobBar),
    byPerson: z.array(PobBar),
  })
  .meta({ id: 'PobList' });
export type PobList = z.infer<typeof PobList>;

export const PobListQuery = ListQuery.pick({
  limit: true,
  cursor: true,
  q: true,
}).extend({
  month: Month,
  territoryId: Id.optional().meta({ description: 'Headquarters the outlet is filed under' }),
  localTerritoryId: Id.optional().meta({ description: 'Town under that headquarters' }),
  userId: Id.optional().meta({ description: 'The person who booked the order' }),
  stockistId: Id.optional(),
  productId: Id.optional(),
});
export type PobListQuery = z.infer<typeof PobListQuery>;
