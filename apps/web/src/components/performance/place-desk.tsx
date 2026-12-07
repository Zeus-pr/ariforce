'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { KpiReport, Territory, TerritoryLevel } from '@ariforce/contracts';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@ariforce/ui/components/button';
import { Combobox } from '@ariforce/ui/components/combobox';
import { Input } from '@ariforce/ui/components/input';
import {
  exportXlsx,
  exportXlsxSheets,
  type ExportCell,
  type ExportCol,
} from '@/components/export/export';
import { api, apiReady, toApiError } from '@/lib/api';
import { addMonths, monthLabel } from '@/lib/period';
import { getTerritories } from '@/lib/query';
import NumberFlow from '@number-flow/react';
import { motion } from 'motion/react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  LiquidColumns,
  SalesGauges,
  SalesTrendChart,
  YearCompareChart,
  type LiquidItem,
} from './sales-charts';
import { SalesChartsSkeleton, SalesSkeleton } from './sales-skeleton';
import { MonthSwitch, inr, useMonth } from './perf-ui';

const LEVEL: Record<TerritoryLevel, string> = {
  national: 'Country',
  zone: 'State',
  region: 'Region',
  area: 'Area',
  headquarter: 'Headquarters',
  territory: 'Territory',
};

type Row = KpiReport['rows'][number];
type Place = Territory;
type Fig = { primary: number; secondary: number; target: number; secondaryTarget: number };

function money(row: Row | undefined, kpi: string) {
  return row?.metrics.find((m) => m.kpi === kpi)?.value ?? 0;
}
function targetOf(row: Row | undefined, kpi: string) {
  return row?.metrics.find((m) => m.kpi === kpi)?.target ?? null;
}
function fig(rows: Row[]): Fig {
  return {
    primary: rows.reduce((s, r) => s + money(r, 'primary_sales_value'), 0),
    secondary: rows.reduce((s, r) => s + money(r, 'secondary_sales_value'), 0),
    target: rows.reduce((s, r) => s + (targetOf(r, 'primary_sales_value') ?? 0), 0),
    secondaryTarget: rows.reduce((s, r) => s + (targetOf(r, 'secondary_sales_value') ?? 0), 0),
  };
}

function hqTotals(byMonth: Map<string, Row[]>) {
  const map = new Map<string, Fig & { name: string }>();
  for (const rows of byMonth.values()) {
    for (const row of rows) {
      if (!row.territoryId) continue;
      const cur = map.get(row.territoryId) ?? {
        name: row.label,
        primary: 0,
        secondary: 0,
        target: 0,
        secondaryTarget: 0,
      };
      cur.primary += money(row, 'primary_sales_value');
      cur.secondary += money(row, 'secondary_sales_value');
      cur.target += targetOf(row, 'primary_sales_value') ?? 0;
      cur.secondaryTarget += targetOf(row, 'secondary_sales_value') ?? 0;
      map.set(row.territoryId, cur);
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

type Span = 'month' | 'quarter' | 'fy' | 'custom';

function fyStartYear(month: string) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return m >= 4 ? y : y - 1;
}

function financialQuarters(month: string) {
  const start = fyStartYear(month);
  return [
    { label: 'Q1', range: 'Apr–Jun', from: `${start}-04`, to: `${start}-06` },
    { label: 'Q2', range: 'Jul–Sep', from: `${start}-07`, to: `${start}-09` },
    { label: 'Q3', range: 'Oct–Dec', from: `${start}-10`, to: `${start}-12` },
    { label: 'Q4', range: 'Jan–Mar', from: `${start + 1}-01`, to: `${start + 1}-03` },
  ];
}

function spanOf(mode: Span, month: string, customFrom: string, customTo: string) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  if (mode === 'month') return { from: month, to: month };
  if (mode === 'quarter') {
    const start = fyStartYear(month);
    return { from: `${start}-04`, to: `${start + 1}-03` };
  }
  if (mode === 'fy') {
    const startYear = m >= 4 ? y : y - 1;
    const start = `${startYear}-04`;
    const end = `${startYear + 1}-03`;
    return { from: start, to: month < end ? month : end };
  }
  const a = customFrom || month;
  const b = customTo || month;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

function monthsOf(from: string, to: string) {
  const out: string[] = [];
  let cur = from;
  while (cur <= to && out.length < 24) {
    out.push(cur);
    cur = addMonths(cur, 1);
  }
  return out;
}

function periodTitle(span: Span, month: string) {
  if (span === 'month') return monthLabel(month);
  const m = Number(month.slice(5, 7));
  const y = Number(month.slice(0, 4));
  if (span === 'quarter') {
    const quarter = financialQuarters(month).find((item) => month >= item.from && month <= item.to);
    return quarter ? `${quarter.label} · ${quarter.range}` : `FY ${fyStartYear(month)}`;
  }
  if (span === 'fy') return `FY ${m >= 4 ? y : y - 1}`;
  return monthLabel(month);
}

function pct(actual: number, target: number) {
  return target > 0 ? Math.round((actual / target) * 100) : null;
}
function growth(current: number, prior = 0) {
  return prior > 0 ? Math.round(((current - prior) / prior) * 100) : null;
}

function named<T extends { name: string }>(items: T[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => item.name.toLowerCase().includes(q));
}

function ChartBox({
  title,
  fileName,
  items,
  search,
  children,
}: {
  title: string;
  fileName: string;
  items: LiquidItem[];
  search?: { label: string; value: string; onValueChange: (value: string) => void };
  children: ReactNode;
}) {
  const columns: ExportCol[] = [
    { header: 'Name', width: 28 },
    { header: 'Primary target', width: 16, align: 'right' },
    { header: 'Primary achievement', width: 20, align: 'right' },
    { header: 'Primary ach. %', width: 16, align: 'right' },
    { header: 'Primary growth %', width: 18, align: 'right' },
    { header: 'Secondary target', width: 18, align: 'right' },
    { header: 'Secondary achievement', width: 22, align: 'right' },
    { header: 'Secondary ach. %', width: 18, align: 'right' },
    { header: 'Secondary growth %', width: 20, align: 'right' },
  ];
  const rows: ExportCell[][] = items.map((item) => [
    item.name,
    item.primaryTarget,
    item.primary,
    pct(item.primary, item.primaryTarget),
    growth(item.primary, item.priorPrimary),
    item.secondaryTarget,
    item.secondary,
    pct(item.secondary, item.secondaryTarget),
    growth(item.secondary, item.priorSecondary),
  ]);
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {search && (
            <Input
              type="search"
              value={search.value}
              aria-label={search.label}
              placeholder={search.label}
              onChange={(event) => search.onValueChange(event.target.value)}
              className="h-8 w-52"
            />
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!rows.length}
            onClick={() =>
              void exportXlsx({
                title,
                meta: [
                  'Achievement is purchase value for primary, and secondary minus FRS. Growth compares the same months last year.',
                ],
                fileName,
                columns,
                rows,
              })
            }
          >
            Download
          </Button>
        </div>
      </div>
      {items.length > 0 ? children : <p className="text-sm text-muted-foreground">No match.</p>}
    </section>
  );
}

type HqBar = LiquidItem & { opens: boolean };

function sumHq(lists: Row[][], byId: Map<string, Place>): HqBar[] {
  const map = new Map<string, HqBar>();
  for (const list of lists) {
    for (const row of list) {
      if (!row.territoryId) continue;
      const place = byId.get(row.territoryId);
      const cur = map.get(row.territoryId) ?? {
        id: row.territoryId,
        name: place?.name ?? row.label,
        primary: 0,
        secondary: 0,
        primaryTarget: 0,
        secondaryTarget: 0,
        opens: place ? place.level !== 'territory' : false,
      };
      cur.primary += money(row, 'primary_sales_value');
      cur.secondary += money(row, 'secondary_sales_value');
      cur.primaryTarget += targetOf(row, 'primary_sales_value') ?? 0;
      cur.secondaryTarget += targetOf(row, 'secondary_sales_value') ?? 0;
      map.set(row.territoryId, cur);
    }
  }
  return [...map.values()].sort((a, b) => b.primary + b.secondary - (a.primary + a.secondary));
}

function hqOf(name: string, places: Place[], byId: Map<string, Place>) {
  const start = places.find((place) => place.name.toLowerCase() === name.toLowerCase());
  let cur = start;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    if (cur.level === 'headquarter') return cur;
    seen.add(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return undefined;
}

type SalesProduct = {
  productId: string;
  name: string;
  brand: string;
  primaryValue: number;
  secondaryValue: number;
};
type SalesPerson = {
  userId: string;
  name: string;
  headquarters: string[];
  products: SalesProduct[];
};

function idsUnder(places: Place[], rootId: string) {
  const children = new Map<string, string[]>();
  for (const place of places) {
    if (!place.parentId) continue;
    const list = children.get(place.parentId) ?? [];
    list.push(place.id);
    children.set(place.parentId, list);
  }
  const ids = new Set<string>();
  const pending = [rootId];
  while (pending.length) {
    const id = pending.pop();
    if (!id || ids.has(id)) continue;
    ids.add(id);
    pending.push(...(children.get(id) ?? []));
  }
  return ids;
}

async function brandTargetsOf(from: string, to: string, ids: Set<string>) {
  await apiReady();
  const r = await api.GET('/v1/sales/targets', { params: { query: { from, to } } });
  if (r.error || !r.data) return [];
  const totals = new Map<
    string,
    { territoryId: string; name: string; primary: number; secondary: number }
  >();
  for (const row of r.data.data) {
    const name = row.brand?.trim();
    if (!name || !ids.has(row.territoryId)) continue;
    const key = `${row.territoryId}:${name.toLowerCase()}`;
    const cur = totals.get(key) ?? { territoryId: row.territoryId, name, primary: 0, secondary: 0 };
    if (row.kind === 'primary') cur.primary += row.value;
    else cur.secondary += row.value;
    totals.set(key, cur);
  }
  return [...totals.values()];
}

function salesRow(
  territoryId: string,
  label: string,
  point: {
    primary: number;
    primaryTarget: number | null;
    secondary: number;
    secondaryTarget: number | null;
  },
): Row {
  const metric = (kpi: Row['metrics'][number]['kpi'], value: number, target: number | null) => ({
    kpi,
    value,
    numerator: value,
    denominator: null,
    unit: 'inr' as const,
    target,
  });
  return {
    userId: null,
    territoryId,
    label,
    workingDays: 0,
    metrics: [
      metric('primary_sales_value', point.primary, point.primaryTarget),
      metric('secondary_sales_value', point.secondary, point.secondaryTarget),
    ],
  };
}

/** Every month in one call. The old page fired one heavy KPI request per month. */
async function salesByMonth(months: string[], territoryId: string) {
  await apiReady();
  const unique = [...new Set(months)];
  const r = await api.GET('/v1/kpis/sales-places', {
    params: {
      query: { territoryId, territoryLevel: 'headquarter', months: unique },
    },
  });
  if (r.error) throw new Error(toApiError(r).message);
  const byMonth = new Map<string, Row[]>(unique.map((month) => [month, []]));
  for (const place of r.data?.places ?? []) {
    for (const point of place.months) {
      byMonth.get(point.month)?.push(salesRow(place.territoryId, place.label, point));
    }
  }
  return byMonth;
}

function turn(direction: 'forward' | 'back', update: () => void) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = document.startViewTransition?.bind(document) as
    ((arg: { update: () => void; types: string[] } | (() => void)) => void) | undefined;
  if (reduced || !start) {
    update();
    return;
  }
  start({ update, types: [direction] });
}

export function PlaceDesk({
  title,
  headerExtra,
  reload = 0,
}: {
  title: string;
  headerExtra?: ReactNode;
  reload?: number;
}) {
  const month = useMonth();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const pickMonth = (m: string) => {
    const s = new URLSearchParams(params.toString());
    s.set('m', m);
    router.push(`${pathname}?${s}`, { scroll: false });
  };
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [graph, setGraph] = useState<
    {
      name: string;
      month: string;
      primary: number;
      secondary: number;
      target: number;
      secondaryTarget: number;
    }[]
  >([]);
  const [trend, setTrend] = useState<
    {
      name: string;
      month: string;
      primary: number;
      secondary: number;
      target: number;
      secondaryTarget: number;
    }[]
  >([]);
  const [priorTrend, setPriorTrend] = useState<
    {
      name: string;
      month: string;
      primary: number;
      secondary: number;
      target: number;
      secondaryTarget: number;
    }[]
  >([]);
  const [error, setError] = useState<string | null>(null);
  const [span, setSpan] = useState<Span>('month');
  const [personId, setPersonId] = useState('');
  const [brandTargets, setBrandTargets] = useState<
    { territoryId: string; name: string; primary: number; secondary: number }[]
  >([]);
  const [hqBars, setHqBars] = useState<HqBar[]>([]);
  const [hqQuery, setHqQuery] = useState('');
  const [brandQuery, setBrandQuery] = useState('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [salesProducts, setSalesProducts] = useState<SalesProduct[] | null>(null);
  const [salesPeople, setSalesPeople] = useState<SalesPerson[]>([]);
  const [priorProducts, setPriorProducts] = useState<SalesProduct[]>([]);
  const [priorPeople, setPriorPeople] = useState<SalesPerson[]>([]);
  const [productError, setProductError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const jumped = useRef(false);

  useEffect(() => {
    let live = true;
    void getTerritories()
      .then((list) => {
        if (!live) return;
        const livePlaces = list.filter((p) => !p.deletedAt);
        setPlaces(livePlaces);
        const ids = new Set(livePlaces.map((p) => p.id));
        const tops = livePlaces.filter((p) => !p.parentId || !ids.has(p.parentId));
        const root = tops.length === 1 ? tops[0] : livePlaces.find((p) => !p.parentId);
        const children = root ? livePlaces.filter((p) => p.parentId === root.id) : [];
        const hqs = livePlaces.filter((p) => p.level === 'headquarter');
        const start = hqs.length === 1 ? hqs[0] : children.length === 1 ? children[0] : root;
        setFocusId((cur) => cur ?? start?.id ?? null);
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : 'Could not load places.');
      });
    return () => {
      live = false;
    };
  }, []);

  const byId = useMemo(() => new Map((places ?? []).map((p) => [p.id, p])), [places]);
  const focus = focusId ? byId.get(focusId) : undefined;
  const period = month ? spanOf(span, month, customFrom, customTo) : null;

  useEffect(() => {
    if (!month || !focus || !period) return;
    let live = true;
    setBusy(true);
    setError(null);
    const months = monthsOf(period.from, period.to);
    const graphMonths = monthsOf(addMonths(month, -5), month);
    const prior = months.map((item) => addMonths(item, -12));
    const all = [...new Set([...months, ...prior, ...graphMonths])];
    void (async () => {
      const byMonth = await salesByMonth(all, focus.id);
      if (!live) return;
      const quarters = financialQuarters(month);
      const currentQuarter =
        quarters.find((item) => month >= item.from && month <= item.to) ?? quarters[0]!;
      const headlineMonths =
        span === 'quarter'
          ? monthsOf(currentQuarter.from, currentQuarter.to)
          : span === 'month'
            ? [month]
            : months;
      setRows(headlineMonths.flatMap((item) => byMonth.get(item) ?? []));
      const barMonths = span === 'quarter' ? headlineMonths : months;
      const currentHq = sumHq(
        barMonths.map((item) => byMonth.get(item) ?? []),
        byId,
      );
      const earlierHq = new Map(
        sumHq(
          barMonths.map((item) => byMonth.get(addMonths(item, -12)) ?? []),
          byId,
        ).map((bar) => [bar.id, bar]),
      );
      setHqBars(
        currentHq.map((bar) => ({
          ...bar,
          priorPrimary: earlierHq.get(bar.id)?.primary ?? 0,
          priorSecondary: earlierHq.get(bar.id)?.secondary ?? 0,
        })),
      );
      const point = (item: string) => {
        const total = fig(byMonth.get(item) ?? []);
        return {
          month: item,
          name: monthLabel(item).slice(0, 3),
          primary: total.primary,
          secondary: total.secondary,
          target: total.target,
          secondaryTarget: total.secondaryTarget,
        };
      };
      if (span === 'quarter') {
        const quarterPoint = (q: (typeof quarters)[number], shiftYear: number) => {
          const from = addMonths(q.from, shiftYear * 12);
          const to = addMonths(q.to, shiftYear * 12);
          const total = fig(monthsOf(from, to).flatMap((item) => byMonth.get(item) ?? []));
          return {
            month: from,
            name: q.label,
            primary: total.primary,
            secondary: total.secondary,
            target: total.target,
            secondaryTarget: total.secondaryTarget,
          };
        };
        setTrend(quarters.map((q) => quarterPoint(q, 0)));
        setPriorTrend(quarters.map((q) => quarterPoint(q, -1)));
      } else {
        setTrend(months.map(point));
        setPriorTrend(
          prior.map((item) => {
            const total = fig(byMonth.get(item) ?? []);
            return {
              month: item,
              name: monthLabel(item).slice(0, 3),
              primary: total.primary,
              secondary: total.secondary,
              target: total.target,
              secondaryTarget: total.secondaryTarget,
            };
          }),
        );
      }
      setGraph(graphMonths.map(point));
      setBusy(false);
    })().catch((e) => {
      if (!live) return;
      setBusy(false);
      setError(e instanceof Error ? e.message : 'Could not load sales.');
    });
    return () => {
      live = false;
    };
  }, [month, focus, span, period?.from, period?.to, byId]);

  const path = useMemo(() => {
    const chain: Place[] = [];
    let cur = focus;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      chain.unshift(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return chain;
  }, [focus, byId]);

  const now = fig(rows ?? []);
  const sumTrend = (points: { primary: number; secondary: number }[]) =>
    points.reduce(
      (sum, point) => ({
        primary: sum.primary + point.primary,
        secondary: sum.secondary + point.secondary,
      }),
      { primary: 0, secondary: 0 },
    );
  const years = month
    ? [
        { year: periodTitle(span, addMonths(month, -12)), ...sumTrend(priorTrend) },
        { year: periodTitle(span, month), ...sumTrend(trend) },
      ]
    : [];
  const brandBars = useMemo(() => {
    const totals = new Map<string, LiquidItem>();
    for (const product of salesProducts ?? []) {
      const key = product.brand.toLowerCase();
      const cur = totals.get(key) ?? {
        id: key,
        name: product.brand,
        primary: 0,
        secondary: 0,
        primaryTarget: 0,
        secondaryTarget: 0,
      };
      cur.primary += product.primaryValue;
      cur.secondary += product.secondaryValue;
      totals.set(key, cur);
    }
    for (const product of priorProducts) {
      const key = product.brand.toLowerCase();
      const cur = totals.get(key) ?? {
        id: key,
        name: product.brand,
        primary: 0,
        secondary: 0,
        primaryTarget: 0,
        secondaryTarget: 0,
      };
      cur.priorPrimary = (cur.priorPrimary ?? 0) + product.primaryValue;
      cur.priorSecondary = (cur.priorSecondary ?? 0) + product.secondaryValue;
      totals.set(key, cur);
    }
    for (const target of brandTargets) {
      const key = target.name.toLowerCase();
      const cur = totals.get(key) ?? {
        id: key,
        name: target.name,
        primary: 0,
        secondary: 0,
        primaryTarget: 0,
        secondaryTarget: 0,
      };
      cur.primaryTarget += target.primary;
      cur.secondaryTarget += target.secondary;
      totals.set(key, cur);
    }
    return [...totals.values()]
      .filter(
        (item) => item.primary || item.secondary || item.primaryTarget || item.secondaryTarget,
      )
      .sort((a, b) => b.primary + b.secondary - (a.primary + a.secondary));
  }, [salesProducts, priorProducts, brandTargets]);
  const hqShown = named(hqBars, hqQuery);
  const brandShown = named(brandBars, brandQuery);
  useEffect(() => {
    if (jumped.current || params.get('m') || !focus || !month) return;
    let live = true;
    const look = Array.from({ length: 12 }, (_, i) => addMonths(month, i - 11));
    void salesByMonth(look, focus.id)
      .then((byMonth) => {
        if (!live || jumped.current) return;
        jumped.current = true;
        for (let i = look.length - 1; i >= 0; i--) {
          const total = fig(byMonth.get(look[i]!) ?? []);
          if ((total.primary || total.secondary) && look[i] !== month) {
            pickMonth(look[i]!);
            return;
          }
        }
      })
      .catch(() => {
        jumped.current = true;
      });
    return () => {
      live = false;
    };
  }, [focus, month, params]);

  useEffect(() => {
    if (!period || !focus) return;
    let live = true;
    setSalesProducts(null);
    setSalesPeople([]);
    setPriorProducts([]);
    setPriorPeople([]);
    setProductError(null);
    void (async () => {
      await apiReady();
      const query = {
        ...(focus.level === 'national' ? {} : { territoryId: focus.id }),
      };
      const [r, last] = await Promise.all([
        api.GET('/v1/stock-statements/sales', {
          params: { query: { from: period.from, to: period.to, ...query } },
        }),
        api.GET('/v1/stock-statements/sales', {
          params: {
            query: {
              from: addMonths(period.from, -12),
              to: addMonths(period.to, -12),
              ...query,
            },
          },
        }),
      ]);
      if (!live) return;
      if (r.error) {
        setProductError(toApiError(r).message);
        setSalesProducts([]);
        setSalesPeople([]);
        setPriorProducts([]);
        setPriorPeople([]);
        setBrandTargets([]);
        return;
      }
      setSalesProducts(r.data?.products ?? []);
      setSalesPeople(r.data?.people ?? []);
      setPriorProducts(last.error ? [] : (last.data?.products ?? []));
      setPriorPeople(last.error ? [] : (last.data?.people ?? []));
      const listed = await brandTargetsOf(period.from, period.to, idsUnder(places ?? [], focus.id));
      if (!live) return;
      setBrandTargets(
        listed.length
          ? listed
          : (r.data?.brandTargets ?? []).map((target) => ({ territoryId: '', ...target })),
      );
      setPersonId('');
    })().catch((e) => {
      if (!live) return;
      setProductError(e instanceof Error ? e.message : 'Could not load product sales.');
      setSalesProducts([]);
      setSalesPeople([]);
      setPriorProducts([]);
      setPriorPeople([]);
      setBrandTargets([]);
    });
    return () => {
      live = false;
    };
  }, [period?.from, period?.to, focus, places, reload]);

  function open(id: string, direction: 'forward' | 'back') {
    turn(direction, () => setFocusId(id));
  }

  async function downloadMaster() {
    if (!month || !period || !places?.length) return;
    setSheetBusy(true);
    setSheetError(null);
    try {
      const ids = new Set(places.map((place) => place.id));
      const root = places.find((place) => !place.parentId || !ids.has(place.parentId));
      if (!root) throw new Error('There is no company place to export.');
      const months = monthsOf(period.from, period.to);
      const priorMonths = months.map((item) => addMonths(item, -12));
      const [current, prior, sales] = await Promise.all([
        salesByMonth(months, root.id),
        salesByMonth(priorMonths, root.id),
        api.GET('/v1/stock-statements/sales', {
          params: { query: { from: period.from, to: period.to } },
        }),
      ]);
      if (sales.error) throw new Error(toApiError(sales).message);
      const hqNow = hqTotals(current);
      const hqThen = new Map(hqTotals(prior).map((row) => [row.name, row]));
      const ach = (actual: number, target: number) =>
        target ? Math.round((actual / target) * 1000) / 10 : null;
      const moneyCols: ExportCol[] = [
        { header: 'Primary', width: 16, align: 'right', band: 'Primary' },
        { header: 'Primary target', width: 16, align: 'right', band: 'Primary' },
        { header: 'Primary %', width: 12, align: 'right', band: 'Primary' },
        { header: 'Secondary', width: 16, align: 'right', band: 'Secondary' },
        { header: 'Secondary target', width: 18, align: 'right', band: 'Secondary' },
        { header: 'Secondary %', width: 14, align: 'right', band: 'Secondary' },
      ];
      const note = `${periodTitle(span, month)} · every headquarters you can see · ${root.name}`;
      const products = sales.data?.products ?? [];
      const brands = new Map<
        string,
        {
          name: string;
          primary: number;
          secondary: number;
          primaryTarget: number;
          secondaryTarget: number;
        }
      >();
      for (const product of products) {
        const key = product.brand.toLowerCase();
        const cur = brands.get(key) ?? {
          name: product.brand,
          primary: 0,
          secondary: 0,
          primaryTarget: 0,
          secondaryTarget: 0,
        };
        cur.primary += product.primaryValue;
        cur.secondary += product.secondaryValue;
        brands.set(key, cur);
      }
      for (const target of sales.data?.brandTargets ?? []) {
        const key = target.name.toLowerCase();
        const cur = brands.get(key) ?? {
          name: target.name,
          primary: 0,
          secondary: 0,
          primaryTarget: 0,
          secondaryTarget: 0,
        };
        cur.primaryTarget += target.primary;
        cur.secondaryTarget += target.secondary;
        brands.set(key, cur);
      }
      await exportXlsxSheets(`ariforce-sales-master-${period.from}`, [
        {
          sheet: 'Headquarters',
          title: 'Sales by headquarters',
          meta: [note, 'Achievement is actual divided by the target set for that headquarters.'],
          columns: [
            { header: 'Headquarters', width: 28, band: 'Who' },
            ...moneyCols,
            { header: 'Primary last year', width: 18, align: 'right', band: 'Last year' },
            { header: 'Secondary last year', width: 20, align: 'right', band: 'Last year' },
          ],
          rows: hqNow.map((row) => {
            const then = hqThen.get(row.name);
            return [
              row.name,
              row.primary,
              row.target,
              ach(row.primary, row.target),
              row.secondary,
              row.secondaryTarget,
              ach(row.secondary, row.secondaryTarget),
              then?.primary ?? 0,
              then?.secondary ?? 0,
            ];
          }),
        },
        {
          sheet: 'Products',
          title: 'Sales by product',
          meta: [note],
          columns: [
            { header: 'Product', width: 32, band: 'Who' },
            { header: 'Brand', width: 24, band: 'Who' },
            { header: 'Primary', width: 16, align: 'right', band: 'Primary' },
            { header: 'Secondary', width: 16, align: 'right', band: 'Secondary' },
          ],
          rows: products.map((product) => [
            product.name,
            product.brand,
            product.primaryValue,
            product.secondaryValue,
          ]),
        },
        {
          sheet: 'Brands',
          title: 'Sales by brand',
          meta: [note],
          columns: [
            { header: 'Brand', width: 28, band: 'Who' },
            { header: 'Primary', width: 16, align: 'right', band: 'Primary' },
            { header: 'Secondary', width: 16, align: 'right', band: 'Secondary' },
            { header: 'Primary target', width: 16, align: 'right', band: 'Targets' },
            { header: 'Secondary target', width: 18, align: 'right', band: 'Targets' },
          ],
          rows: [...brands.values()]
            .sort((a, b) => b.primary + b.secondary - (a.primary + a.secondary))
            .map((brand) => [
              brand.name,
              brand.primary,
              brand.secondary,
              brand.primaryTarget,
              brand.secondaryTarget,
            ]),
        },
        {
          sheet: 'People',
          title: 'Sales by person',
          meta: [note, 'A vacant headquarters is listed as Vacant.'],
          columns: [
            { header: 'Person', width: 28, band: 'Who' },
            { header: 'Headquarters', width: 36, band: 'Who' },
            { header: 'Primary', width: 16, align: 'right', band: 'Primary' },
            { header: 'Secondary', width: 16, align: 'right', band: 'Secondary' },
          ],
          rows: (sales.data?.people ?? []).map((person) => [
            person.name,
            person.headquarters.join(', '),
            person.products.reduce((sum, product) => sum + product.primaryValue, 0),
            person.products.reduce((sum, product) => sum + product.secondaryValue, 0),
          ]),
        },
      ]);
    } catch (e) {
      setSheetError(e instanceof Error ? e.message : 'The workbook did not download.');
    } finally {
      setSheetBusy(false);
    }
  }

  if (!month || !places) return <SalesSkeleton />;

  const placeChoices = places
    .filter(
      (place) =>
        place.level === 'region' ||
        place.level === 'area' ||
        place.level === 'headquarter' ||
        place.id === focus?.id,
    )
    .map((place) => ({
      value: place.id,
      label: place.name,
      group:
        place.level === 'region'
          ? 'RBM'
          : place.level === 'area'
            ? 'ABM'
            : place.level === 'headquarter'
              ? 'BM'
              : LEVEL[place.level],
      hint: place.parentId ? byId.get(place.parentId)?.name : null,
    }));
  const chosen = salesPeople.find((person) => person.userId === personId);
  const personHqs = chosen
    ? [
        ...new Map(
          chosen.headquarters
            .map((name) => hqOf(name, places, byId))
            .filter((place): place is Place => !!place)
            .map((place) => [place.id, place]),
        ).values(),
      ]
    : [];
  const earlierPerson = chosen
    ? priorPeople.find((person) => person.userId === chosen.userId)
    : undefined;
  const personBars: LiquidItem[] = chosen
    ? [
        {
          id: personHqs.map((place) => place.id).join(',') || chosen.userId,
          name: personHqs.map((place) => place.name).join(', ') || chosen.name,
          primary: chosen.products.reduce((sum, product) => sum + product.primaryValue, 0),
          secondary: chosen.products.reduce((sum, product) => sum + product.secondaryValue, 0),
          primaryTarget: personHqs.reduce(
            (sum, place) => sum + (hqBars.find((bar) => bar.id === place.id)?.primaryTarget ?? 0),
            0,
          ),
          secondaryTarget: personHqs.reduce(
            (sum, place) => sum + (hqBars.find((bar) => bar.id === place.id)?.secondaryTarget ?? 0),
            0,
          ),
          priorPrimary: (earlierPerson?.products ?? []).reduce(
            (sum, product) => sum + product.primaryValue,
            0,
          ),
          priorSecondary: (earlierPerson?.products ?? []).reduce(
            (sum, product) => sum + product.secondaryValue,
            0,
          ),
        },
      ]
    : [];
  const personHqIds = new Set(personHqs.map((place) => place.id));
  const personBrands = new Map<string, LiquidItem>();
  const personBrand = (brand: string) => {
    const key = brand.toLowerCase();
    const cur = personBrands.get(key) ?? {
      id: key,
      name: brand,
      primary: 0,
      secondary: 0,
      primaryTarget: 0,
      secondaryTarget: 0,
    };
    personBrands.set(key, cur);
    return cur;
  };
  if (chosen) {
    for (const product of chosen.products) {
      const cur = personBrand(product.brand);
      cur.primary += product.primaryValue;
      cur.secondary += product.secondaryValue;
    }
    for (const product of earlierPerson?.products ?? []) {
      const cur = personBrand(product.brand);
      cur.priorPrimary = (cur.priorPrimary ?? 0) + product.primaryValue;
      cur.priorSecondary = (cur.priorSecondary ?? 0) + product.secondaryValue;
    }
    for (const target of brandTargets) {
      if (target.territoryId && !personHqIds.has(target.territoryId)) continue;
      const cur = personBrand(target.name);
      cur.primaryTarget += target.primary;
      cur.secondaryTarget += target.secondary;
    }
  }
  const personBrandBars = [...personBrands.values()]
    .filter((item) => item.primary || item.secondary || item.primaryTarget || item.secondaryTarget)
    .sort((a, b) => b.primary + b.secondary - (a.primary + a.secondary));
  const productPrimary = (salesProducts ?? []).reduce(
    (sum, product) => sum + product.primaryValue,
    0,
  );
  const productSecondary = (salesProducts ?? []).reduce(
    (sum, product) => sum + product.secondaryValue,
    0,
  );
  const hqPrimaryTarget = hqBars.reduce((sum, place) => sum + place.primaryTarget, 0);
  const hqSecondaryTarget = hqBars.reduce((sum, place) => sum + place.secondaryTarget, 0);
  const allProducts: LiquidItem[] = salesProducts?.length
    ? [
        {
          id: 'all',
          name: focus?.name ?? 'All',
          primary: productPrimary,
          secondary: productSecondary,
          primaryTarget: hqPrimaryTarget,
          secondaryTarget: hqSecondaryTarget,
          priorPrimary: priorProducts.reduce((sum, product) => sum + product.primaryValue, 0),
          priorSecondary: priorProducts.reduce((sum, product) => sum + product.secondaryValue, 0),
        },
      ]
    : [];
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <nav aria-label="Place" className="flex flex-wrap items-center gap-1">
            {path.map((place, i) => (
              <span key={place.id} className="flex items-center gap-1">
                {i > 0 && <span className="text-muted-foreground">/</span>}
                <Button
                  type="button"
                  variant={place.id === focus?.id ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => open(place.id, 'back')}
                >
                  {place.name}
                </Button>
              </span>
            ))}
          </nav>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-balance">
            {focus?.name ?? title}
          </h1>
          {focus && (
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span>{LEVEL[focus.level]}</span>
              <span>{periodTitle(span, month)}</span>
              <span className="font-medium text-indigo-700">
                Primary{' '}
                <NumberFlow
                  value={now.primary}
                  locales="en-IN"
                  format={{ style: 'currency', currency: 'INR', maximumFractionDigits: 0 }}
                />
              </span>
              <span className="font-medium text-cyan-700">
                Secondary{' '}
                <NumberFlow
                  value={now.secondary}
                  locales="en-IN"
                  format={{ style: 'currency', currency: 'INR', maximumFractionDigits: 0 }}
                />
              </span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {headerExtra}
          <Button
            type="button"
            variant="outline"
            disabled={sheetBusy || !period}
            onClick={() => void downloadMaster()}
          >
            {sheetBusy ? 'Preparing the workbook…' : 'Master sales Excel'}
          </Button>
          <MonthSwitch month={month} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Combobox
          aria-label="Place"
          className="w-72"
          placeholder="Search RBM, ABM or BM"
          searchPlaceholder="Search a place"
          options={placeChoices}
          value={focus ? [focus.id] : []}
          onValueChange={(ids) => {
            const next = ids.at(-1);
            if (next) open(next, 'forward');
          }}
        />
        <SegmentedControl
          label="Period"
          value={span}
          onValueChange={setSpan}
          options={[
            { value: 'month', label: 'Month' },
            { value: 'quarter', label: 'Quarter' },
            { value: 'fy', label: 'Financial year' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
        {span === 'custom' && (
          <>
            <Input
              type="month"
              aria-label="From"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
            <Input
              type="month"
              aria-label="To"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {sheetError && (
        <p role="alert" className="text-sm text-destructive">
          {sheetError}
        </p>
      )}
      {busy ? (
        <SalesChartsSkeleton />
      ) : trend.some((point) => point.primary || point.secondary || point.target) ||
        hqBars.length > 0 ? (
        <>
          <SalesGauges
            primary={now.primary}
            primaryTarget={now.target}
            secondary={now.secondary}
            secondaryTarget={now.secondaryTarget}
          />
          {graph.length > 1 && (
            <ChartBox
              title="Six months"
              fileName={`sales-six-${month}`}
              items={graph.map((point) => ({
                id: point.month,
                name: point.name,
                primary: point.primary,
                secondary: point.secondary,
                primaryTarget: point.target,
                secondaryTarget: point.secondaryTarget,
              }))}
            >
              <SalesTrendChart trend={graph} linesOnly />
            </ChartBox>
          )}
          <motion.div
            className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(16rem,0.8fr)]"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', bounce: 0.2, duration: 0.45 }}
          >
            <ChartBox
              title={
                span === 'quarter'
                  ? `FY ${fyStartYear(month)}–${String(fyStartYear(month) + 1).slice(2)}`
                  : periodTitle(span, month)
              }
              fileName={`sales-period-${period?.from ?? month}`}
              items={trend.map((point, i) => ({
                id: point.month,
                name: point.name,
                primary: point.primary,
                secondary: point.secondary,
                primaryTarget: point.target,
                secondaryTarget: point.secondaryTarget,
                priorPrimary: priorTrend[i]?.primary ?? 0,
                priorSecondary: priorTrend[i]?.secondary ?? 0,
              }))}
            >
              <SalesTrendChart trend={trend} onMonth={pickMonth} />
            </ChartBox>
            <ChartBox
              title={`${periodTitle(span, addMonths(month, -12))} and ${periodTitle(span, month)}`}
              fileName={`sales-compare-${month}`}
              items={years.map((year, i) => ({
                id: year.year,
                name: year.year,
                primary: year.primary,
                secondary: year.secondary,
                primaryTarget: 0,
                secondaryTarget: 0,
                priorPrimary: i === 1 ? years[0]?.primary : undefined,
                priorSecondary: i === 1 ? years[0]?.secondary : undefined,
              }))}
            >
              <YearCompareChart years={years} label="This period and last year" />
            </ChartBox>
          </motion.div>
        </>
      ) : (
        !error && (
          <p className="py-8 text-sm text-muted-foreground">
            Nothing filed under {focus?.name ?? 'this place'} in {periodTitle(span, month)}.
          </p>
        )
      )}
      <p className="sr-only">
        {monthLabel(month)} primary {inr(now.primary)}, secondary {inr(now.secondary)}.
      </p>
      {hqBars.length > 0 && (
        <ChartBox
          title="HQ wise target vs primary and secondary"
          fileName={`sales-hq-${period?.from ?? month}`}
          items={hqShown}
          search={{ label: 'Search an HQ', value: hqQuery, onValueChange: setHqQuery }}
        >
          <LiquidColumns
            items={hqShown}
            onOpen={(id) => {
              const place = hqBars.find((item) => item.id === id);
              if (place?.opens) open(id, 'forward');
            }}
          />
        </ChartBox>
      )}
      {productError && (
        <p role="alert" className="text-sm text-destructive">
          {productError}
        </p>
      )}
      {salesProducts === null ? (
        <SalesChartsSkeleton />
      ) : (
        salesProducts.length > 0 && (
          <>
            <ChartBox
              title="All product target vs primary and secondary"
              fileName={`sales-all-${period?.from ?? month}`}
              items={allProducts}
            >
              <LiquidColumns items={allProducts} />
            </ChartBox>
            {brandBars.length > 0 && (
              <ChartBox
                title="Brandwise target vs primary and secondary"
                fileName={`sales-brand-${period?.from ?? month}`}
                items={brandShown}
                search={{
                  label: 'Search a brand',
                  value: brandQuery,
                  onValueChange: setBrandQuery,
                }}
              >
                <LiquidColumns items={brandShown} />
              </ChartBox>
            )}
          </>
        )
      )}
      {salesPeople.length > 0 && (
        <section className="flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-xs">
          <h2 className="text-base font-semibold">People</h2>
          <Combobox
            aria-label="Person"
            className="w-72"
            placeholder="Search a person"
            searchPlaceholder="Search a name"
            options={salesPeople.map((person) => ({
              value: person.userId,
              label: person.name,
              hint: [
                ...new Set(
                  person.headquarters.map((name) => hqOf(name, places, byId)?.name ?? name),
                ),
              ].join(', '),
            }))}
            value={personId ? [personId] : []}
            onValueChange={(ids) => setPersonId(ids.at(-1) ?? '')}
          />
          {chosen && (
            <>
              <ChartBox
                title={`${chosen.name} target vs primary and secondary`}
                fileName={`sales-${chosen.name.toLowerCase().replace(/\s+/g, '-')}`}
                items={personBars}
              >
                <LiquidColumns items={personBars} />
              </ChartBox>
              {personBrandBars.length > 0 && (
                <ChartBox
                  title={`${chosen.name} brand target vs primary and secondary`}
                  fileName={`sales-${chosen.name.toLowerCase().replace(/\s+/g, '-')}-brands`}
                  items={personBrandBars}
                >
                  <LiquidColumns items={personBrandBars} />
                </ChartBox>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
