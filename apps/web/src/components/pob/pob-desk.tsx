'use client';

import { useEffect, useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { LoaderCircle } from 'lucide-react';
import type { PobBar, PobLineView, PobTotals } from '@ariforce/contracts';
import { Button } from '@ariforce/ui/components/button';
import { Input } from '@ariforce/ui/components/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@ariforce/ui/components/table';
import {
  masterLocalTerritoryFilterOptions,
  masterTerritoryFilterOptions,
} from '@/components/masters/territory-filter';
import { MonthSwitch, useMonth } from '@/components/performance/perf-ui';
import { PobBars } from '@/components/pob/pob-charts';
import { API_URL, api, apiReady } from '@/lib/api';
import { useTerritories } from '@/lib/query';
import { roleLevel } from '@/lib/roles';
import { useRole } from '@/components/shell/role-context';

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const STATUS: Record<PobLineView['dcrStatus'], string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  approved: 'Approved',
};

type Page = {
  items: PobLineView[];
  nextCursor: string | null;
  totals: PobTotals;
  byHeadquarters: PobBar[];
  byProduct: PobBar[];
  byPerson: PobBar[];
};

export function PobDesk() {
  const month = useMonth();
  const { role } = useRole();
  const territories = useTerritories();
  const manager = roleLevel(role) >= 2;
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [hq, setHq] = useState('');
  const [town, setTown] = useState('');
  const [person, setPerson] = useState('');
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [page, setPage] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rows = territories.data ?? [];
  const hqs = useMemo(() => masterTerritoryFilterOptions(rows), [rows]);
  const towns = useMemo(() => masterLocalTerritoryFilterOptions(rows, hq || null), [rows, hq]);

  useEffect(() => {
    const timer = setTimeout(() => setQ(qInput), 300);
    return () => clearTimeout(timer);
  }, [qInput]);

  useEffect(() => {
    if (!manager) return;
    let live = true;
    void apiReady().then(async () => {
      const r = await api.GET('/v1/team');
      if (!live || !r.data) return;
      const seen = new Set<string>();
      setPeople(
        [...r.data.nodes, ...r.data.unassigned]
          .filter((item) => (seen.has(item.id) ? false : seen.add(item.id)))
          .map((item) => ({ id: item.id, name: item.name }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
    });
    return () => {
      live = false;
    };
  }, [manager]);

  const query = useMemo(() => {
    const params = new URLSearchParams({ month: month ?? '' });
    if (q.trim()) params.set('q', q.trim());
    if (hq) params.set('territoryId', hq);
    if (town) params.set('localTerritoryId', town);
    if (person) params.set('userId', person);
    return params;
  }, [month, q, hq, town, person]);

  useEffect(() => {
    if (!month) return;
    let live = true;
    setBusy(true);
    setError(null);
    void (async () => {
      await apiReady();
      const res = await fetch(`${API_URL}/v1/pob?${query}`, { credentials: 'include' });
      const body = (await res.json().catch(() => null)) as
        | (Page & {
            error?: { message?: string };
          })
        | null;
      if (!live) return;
      if (!res.ok || !body || !body.items) {
        setPage(null);
        setError(body?.error?.message || 'Could not load orders.');
        return;
      }
      setPage(body);
    })()
      .catch(() => live && setError('Could not load orders.'))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [month, query]);

  async function loadMore() {
    if (!page?.nextCursor || !month) return;
    setMore(true);
    const params = new URLSearchParams(query);
    params.set('cursor', page.nextCursor);
    try {
      const res = await fetch(`${API_URL}/v1/pob?${params}`, { credentials: 'include' });
      const body = (await res.json()) as Page;
      if (!res.ok) return;
      setPage((cur) =>
        cur
          ? {
              ...body,
              items: [...cur.items, ...body.items],
              totals: cur.totals,
              byHeadquarters: cur.byHeadquarters,
              byProduct: cur.byProduct,
              byPerson: cur.byPerson,
            }
          : body,
      );
    } finally {
      setMore(false);
    }
  }

  async function download() {
    if (!month) return;
    setSheet(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/v1/pob/excel?${query}`, { credentials: 'include' });
      if (!res.ok) {
        setError('Could not build the workbook. Try again.');
        return;
      }
      const blob = await res.blob();
      const a = document.createElement('a');
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = `pob-${month}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Could not build the workbook. Try again.');
    } finally {
      setSheet(false);
    }
  }

  const totals = page?.totals;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Orders booked</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Chemist and stockist orders from daily reports. Value is at price to stockist.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!month || sheet}
            onClick={() => void download()}
          >
            {sheet ? 'Preparing the workbook…' : 'Master POB Excel'}
          </Button>
          {month && <MonthSwitch month={month} />}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={qInput}
          onChange={(e) => setQInput(e.target.value)}
          placeholder="Chemist, product or stockist"
          aria-label="Search orders"
          className="w-64"
        />
        <SelectFilter
          label="HQ"
          value={hq}
          onChange={(value) => {
            setHq(value);
            setTown('');
          }}
          options={hqs}
        />
        <SelectFilter label="Territory" value={town} onChange={setTown} options={towns} />
        {manager && (
          <SelectFilter
            label="Person"
            value={person}
            onChange={setPerson}
            options={people.map((item) => ({ value: item.id, label: item.name }))}
          />
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ['Orders', totals?.orders ?? 0, false],
            ['Lines', totals?.lines ?? 0, false],
            ['Quantity', totals?.quantity ?? 0, false],
            ['Value', totals?.value ?? 0, true],
          ] as const
        ).map(([label, value, money]) => (
          <div key={label} className="rounded-lg border bg-card px-4 py-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">
              {totals ? (
                <NumberFlow
                  value={value}
                  locales="en-IN"
                  format={
                    money
                      ? { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }
                      : { maximumFractionDigits: 0 }
                  }
                />
              ) : (
                '—'
              )}
            </p>
          </div>
        ))}
      </div>
      {page &&
        (page.byHeadquarters.length > 0 ||
          page.byProduct.length > 0 ||
          page.byPerson.length > 0) && (
          <div className="grid gap-4 xl:grid-cols-2">
            <PobBars bars={page.byHeadquarters} label="Value by headquarters" />
            <PobBars bars={page.byPerson} label="Value by person" />
            <div className="xl:col-span-2">
              <PobBars bars={page.byProduct} label="Value by product" />
            </div>
          </div>
        )}
      <Table>
        <TableHeader>
          <TableRow>
            {[
              'Date',
              'Outlet',
              'Product',
              'Qty',
              'Stockist',
              'Value',
              'Booked by',
              'HQ',
              'Report',
            ].map((header) => (
              <TableHead key={header}>{header}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {busy && !page?.items.length ? (
            <TableRow>
              <TableCell colSpan={9} className="text-muted-foreground">
                Loading orders…
              </TableCell>
            </TableRow>
          ) : !page?.items.length ? (
            <TableRow>
              <TableCell colSpan={9}>No orders booked in this month.</TableCell>
            </TableRow>
          ) : (
            page.items.map((line) => (
              <TableRow key={line.id}>
                <TableCell>{line.date}</TableCell>
                <TableCell>
                  {line.outletName}
                  <span className="block text-xs text-muted-foreground">
                    {line.outletKind === 'chemist' ? 'Chemist' : 'Stockist'}
                  </span>
                </TableCell>
                <TableCell>{line.productName}</TableCell>
                <TableCell className="tabular-nums">{line.quantity}</TableCell>
                <TableCell>{line.stockistName ?? '—'}</TableCell>
                <TableCell className="tabular-nums">
                  {line.value == null ? '—' : inr.format(line.value)}
                </TableCell>
                <TableCell>{line.userName}</TableCell>
                <TableCell>{line.headquartersName ?? '—'}</TableCell>
                <TableCell>
                  {line.dcrStatus === 'draft' ? (
                    STATUS[line.dcrStatus]
                  ) : (
                    <a className="underline underline-offset-4" href={`/dcr/reports/${line.dcrId}`}>
                      {STATUS[line.dcrStatus]}
                    </a>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      {page?.nextCursor && (
        <Button type="button" variant="outline" disabled={more} onClick={() => void loadMore()}>
          {more && <LoaderCircle className="animate-spin" aria-hidden />}
          Load more
        </Button>
      )}
    </>
  );
}

function SelectFilter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      aria-label={label}
      className="h-9 rounded-md border bg-card px-2 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{label}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
