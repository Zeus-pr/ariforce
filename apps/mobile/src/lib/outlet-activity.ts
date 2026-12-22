import type { CheckIn, Dcr } from '@ariforce/contracts';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';
import { dateLabel, todayIST } from './dcr/dates';
import type { OutletKind } from './field';
import { formatINR } from './money';

const HISTORY_DAYS = 90;

const istDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function shiftIST(ymd: string, days: number) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, (d ?? 1) + days));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

export type OutletVisit = {
  id: string;
  date: string;
  time: string | null;
  userId: string | null;
  samples: number;
  sampleLines: { productId: string; quantity: number }[];
  productIds: string[];
  pobProductIds: string[];
  pob: number | null;
  rcpa: number;
  remarks: string | null;
  inFence: boolean | null;
  withUserIds: string[];
};

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function monthBounds(year: number, monthIndex: number) {
  const mm = String(monthIndex + 1).padStart(2, '0');
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return {
    from: `${year}-${mm}-01`,
    to: `${year}-${mm}-${String(last).padStart(2, '0')}`,
  };
}

/** Date, time, and who was along. Omits the company line when those names are still unknown. */
export function visitWhen(
  visit: Pick<OutletVisit, 'date' | 'time'>,
  withNames: string[],
  withCount: number,
) {
  const company = withNames.length
    ? `with ${withNames.join(', ')}`
    : withCount > 0
      ? null
      : 'worked alone';
  return [dateLabel(visit.date), visit.time, company].filter(Boolean).join(' · ');
}

export type VisitChip = { key: string; label: string; tone: 'plain' | 'sample' | 'order' };

export function visitChips(visit: OutletVisit, productName: (id: string) => string): VisitChip[] {
  const chips: VisitChip[] = [];
  const seen = new Set<string>();
  for (const id of visit.productIds) {
    seen.add(id);
    chips.push({ key: `p-${id}`, label: productName(id), tone: 'plain' });
  }
  for (const id of visit.pobProductIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    chips.push({ key: `o-${id}`, label: productName(id), tone: 'plain' });
  }
  visit.sampleLines.forEach((line, i) => {
    chips.push({
      key: `s-${line.productId}-${i}`,
      label: `Sample ${productName(line.productId)} × ${line.quantity}`,
      tone: 'sample',
    });
  });
  if (visit.pob != null)
    chips.push({ key: 'pob', label: `Order ${formatINR(visit.pob)}`, tone: 'order' });
  return chips;
}

/** Real calls and visit check-ins for one outlet. Drafts and rejected reports are left out. */
export function outletVisits(
  kind: OutletKind,
  outletId: string,
  dcrs: Dcr[],
  checkIns: CheckIn[],
): OutletVisit[] {
  const ci = checkIns.filter((c) => c.outletKind === kind && c.outletId === outletId);
  const out: OutletVisit[] = [];
  for (const d of dcrs) {
    if (d.status === 'draft' || d.status === 'rejected') continue;
    for (const c of d.calls) {
      if (c.outletKind !== kind || c.outletId !== outletId) continue;
      const geo = ci.find((x) => x.id === c.checkInId);
      const pob = c.pob.reduce((s, l) => s + (l.value ?? 0), 0);
      out.push({
        id: c.id,
        date: d.date,
        time: timeFmt.format(new Date(c.calledAt)),
        userId: d.userId,
        samples: c.samples.reduce((s, l) => s + l.quantity, 0),
        sampleLines: c.samples.map((l) => ({ productId: l.productId, quantity: l.quantity })),
        productIds: [...c.productsDetailed]
          .sort((a, b) => a.order - b.order)
          .map((p) => p.productId),
        pobProductIds: c.pob.map((p) => p.productId),
        pob: c.pob.length ? pob : null,
        rcpa: c.rcpa.length,
        remarks: c.remarks,
        inFence: geo ? geo.inFence : null,
        withUserIds: c.jointWorkUserIds,
      });
    }
  }
  const filed = new Set(out.map((v) => `${v.userId}:${v.date}`));
  for (const c of ci) {
    const date = istDay.format(new Date(c.capturedAt));
    const key = `${c.userId}:${date}`;
    if (filed.has(key)) continue;
    filed.add(key);
    out.push({
      id: c.id,
      date,
      time: timeFmt.format(new Date(c.capturedAt)),
      userId: c.userId,
      samples: 0,
      sampleLines: [],
      productIds: [],
      pobProductIds: [],
      pob: null,
      rcpa: 0,
      remarks: null,
      inFence: c.inFence,
      withUserIds: [],
    });
  }
  return out.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (b.time ?? '').localeCompare(a.time ?? '') ||
      b.id.localeCompare(a.id),
  );
}

async function pages<T>(
  path: string,
  query: Record<string, string | number | undefined>,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await apiFetch<{ items?: T[]; nextCursor?: string | null }>(path, {
      query: { ...query, limit: 100, ...(cursor ? { cursor } : {}) },
    });
    items.push(...(page.items ?? []));
    cursor = page.nextCursor ?? undefined;
    if (!cursor) break;
  }
  return items;
}

type ProductName = { id: string; name: string; displayName: string };

export async function loadVisitProductNames(ids: string[]) {
  const names = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const slice = ids.slice(i, i + 100);
    const products = await apiFetch<{ products: ProductName[] }>('/v1/dcrs/products', {
      query: { ids: slice.join(',') },
    });
    for (const row of products.products ?? []) names.set(row.id, row.displayName || row.name);
  }
  return names;
}

export function useOutletActivity(
  kind: OutletKind,
  outletId: string,
  range?: { from: string; to: string },
) {
  const to = range?.to ?? todayIST();
  const from = range?.from ?? shiftIST(to, -HISTORY_DAYS);
  return useQuery({
    queryKey: ['outlet-activity', kind, outletId, from, to],
    queryFn: async () => {
      const [dcrs, checkIns] = await Promise.all([
        pages<Dcr>('/v1/dcrs', { from, to, sort: '-date' }),
        pages<CheckIn>('/v1/check-ins', {
          from,
          to,
          kind: 'visit',
          outletKind: kind,
          outletId,
        }),
      ]);
      return outletVisits(kind, outletId, dcrs, checkIns);
    },
  });
}
