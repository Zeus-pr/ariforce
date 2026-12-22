/**
 * POB desk. The month comes from GET /v1/pob, which includes the caller's
 * reporting line, so a manager sees orders booked by the people under them.
 */
import { useQuery } from '@tanstack/react-query';
import type { Dcr, DcrCall } from '@ariforce/contracts';
import { lineValue, type ProductOpt } from './dcr/adapter';
import type { DcrOptions } from './dcr/api';
import { ApiError, apiFetch } from './api';

export type PobLine = {
  id: string;
  date: string;
  outletKind: 'chemist' | 'stockist';
  outletId: string;
  outletName: string;
  productName: string;
  quantity: number;
  value: number | null;
  userName: string;
  dcrId: string;
};

export type PobBar = { name: string; value: number; quantity: number };

type PobList = {
  items: PobLine[];
  nextCursor: string | null;
  totals: { orders: number; lines: number; quantity: number; value: number };
  byProduct: PobBar[];
  byPerson: PobBar[];
};

/** One month of orders, including later pages so a day in the month is not dropped. */
export function usePobMonth(month: string) {
  return useQuery({
    queryKey: ['pob', month],
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const load = (cursor?: string) =>
        apiFetch<PobList>('/v1/pob', {
          signal,
          query: { month, limit: 200, cursor },
        });
      const first = await load();
      const items = first.items.map(lineDate);
      let cursor = first.nextCursor;
      for (let i = 0; cursor && i < 4; i++) {
        const page = await load(cursor);
        items.push(...page.items.map(lineDate));
        cursor = page.nextCursor;
      }
      return { ...first, items };
    },
  });
}

function lineDate(line: PobLine): PobLine {
  return { ...line, date: line.date.slice(0, 10) };
}

export type PobOutlet = {
  outletId: string;
  outletName: string;
  outletKind: PobLine['outletKind'];
  value: number;
  bookers: string[];
  products: { name: string; quantity: number }[];
};

/** Chemists and stockists on these lines, highest value first. */
export function pobOutlets(lines: readonly PobLine[]): PobOutlet[] {
  const map = new Map<string, PobOutlet & { bookerSet: Set<string> }>();
  for (const line of lines) {
    let row = map.get(line.outletId);
    if (!row) {
      row = {
        outletId: line.outletId,
        outletName: line.outletName,
        outletKind: line.outletKind,
        value: 0,
        bookers: [],
        bookerSet: new Set(),
        products: [],
      };
      map.set(line.outletId, row);
    }
    row.value += line.value ?? 0;
    row.bookerSet.add(line.userName);
    const held = row.products.find((p) => p.name === line.productName);
    if (held) held.quantity += line.quantity;
    else row.products.push({ name: line.productName, quantity: line.quantity });
  }
  return [...map.values()]
    .map(({ bookerSet, ...row }) => ({ ...row, bookers: [...bookerSet] }))
    .sort((a, b) => b.value - a.value);
}

export type PobOutletKind = 'chemist';

export type PobCallRow = {
  callId: string;
  outletKind: PobOutletKind;
  outletId: string;
  lines: { productId: string; quantity: number; value: number }[];
  total: number;
  productCount: number;
};

const KIND_LABEL: Record<PobOutletKind, string> = {
  chemist: 'Chemist',
};

export const pobKindLabel = (k: PobOutletKind) => KIND_LABEL[k];

/** Prefer today's live draft, else submitted, else first draft in options. */
export function todayDcr(options: DcrOptions | undefined): Dcr | null {
  if (!options) return null;
  return options.dcr ?? options.submitted ?? options.drafts?.[0] ?? null;
}

function isPobOutlet(kind: DcrCall['outletKind']): kind is PobOutletKind {
  return kind === 'chemist';
}

/** Chemist calls with at least one POB line, valued at PTS on screen. */
export function pobCallsFromDcr(
  dcr: Dcr | null,
  products: ReadonlyMap<string, ProductOpt>,
): PobCallRow[] {
  if (!dcr) return [];
  const rows: PobCallRow[] = [];
  for (const c of dcr.calls) {
    if (!isPobOutlet(c.outletKind) || !c.pob.length) continue;
    const ptsOf = (id: string) => products.get(id)?.pts ?? null;
    const lines = c.pob.map((l) => ({
      productId: l.productId,
      quantity: l.quantity,
      value: lineValue(ptsOf(l.productId), l.quantity),
    }));
    rows.push({
      callId: c.id,
      outletKind: c.outletKind,
      outletId: c.outletId,
      lines,
      total: lines.reduce((s, l) => s + l.value, 0),
      productCount: lines.length,
    });
  }
  return rows;
}

export function pobDayTotal(rows: PobCallRow[]) {
  return rows.reduce((s, r) => s + r.total, 0);
}

const FILED = new Set(['submitted', 'approved', 'locked']);

/** One DCR per date, newest filed report, otherwise the newest draft. */
export function pickPobDcrs(items: readonly Dcr[]): Dcr[] {
  const byDate = new Map<string, Dcr[]>();
  for (const d of items) {
    if (d.status === 'rejected') continue;
    const list = byDate.get(d.date) ?? [];
    list.push(d);
    byDate.set(d.date, list);
  }
  const out: Dcr[] = [];
  for (const list of byDate.values()) {
    const filed = list.filter((d) => FILED.has(d.status));
    const pool = filed.length ? filed : list.filter((d) => d.status === 'draft');
    const pick = pool.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
    if (pick) out.push(pick);
  }
  out.sort((a, b) => (a.date < b.date ? -1 : 1));
  return out;
}

export type PobProductSum = { productId: string; quantity: number; value: number };
export type PobChemistSum = {
  outletId: string;
  value: number;
  lines: { productId: string; quantity: number; value: number }[];
};

/** Chemists and products rolled up, highest value first. */
export function pobSummary(rows: PobCallRow[]) {
  const products = new Map<string, PobProductSum>();
  const chemists = new Map<string, PobChemistSum>();
  for (const row of rows) {
    let chemist = chemists.get(row.outletId);
    if (!chemist) {
      chemist = { outletId: row.outletId, value: 0, lines: [] };
      chemists.set(row.outletId, chemist);
    }
    chemist.value += row.total;
    for (const line of row.lines) {
      const held = chemist.lines.find((l) => l.productId === line.productId);
      if (held) {
        held.quantity += line.quantity;
        held.value += line.value;
      } else chemist.lines.push({ ...line });
      const product = products.get(line.productId) ?? {
        productId: line.productId,
        quantity: 0,
        value: 0,
      };
      product.quantity += line.quantity;
      product.value += line.value;
      products.set(line.productId, product);
    }
  }
  const byValue = (a: { value: number }, b: { value: number }) => b.value - a.value;
  return {
    total: pobDayTotal(rows),
    products: [...products.values()].sort(byValue),
    chemists: [...chemists.values()].sort(byValue),
  };
}

export function pobMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Could not load orders.';
}
