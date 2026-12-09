'use client';

import { ChevronDown, ChevronLeft, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@ariforce/ui/components/button';
import { Input } from '@ariforce/ui/components/input';
import { Tabs, TabsList, TabsTrigger } from '@ariforce/ui/components/tabs';
import { cn } from '@ariforce/ui/lib/utils';
import { RowsSkeleton } from '@/components/shell/page-skeletons';
import {
  confirmFile,
  downloadPdf,
  fileLink,
  getStatement,
  removeFile,
  listStatements,
  listStockists,
  messageOf,
  openStatement,
  presignFile,
  saveLines,
  requestUnlock,
  submitStatement,
  type HistoryItem,
  type Statement,
  type StatementLine,
  type StatementStatus,
  type StockistOption,
} from '@/lib/stock-statements/api';
import { ProductColumnChart } from '@/components/performance/sales-charts';
import { API_URL, apiReady } from '@/lib/api';
import { useRole } from '@/components/shell/role-context';

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});
const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const statusOrder: Record<StatementStatus, number> = {
  pending: 0,
  rejected: 1,
  draft: 2,
  approved: 3,
};
const statusTone: Record<StatementStatus, string> = {
  pending: 'bg-amber-100 text-amber-950',
  approved: 'bg-teal-100 text-teal-950',
  rejected: 'bg-rose-100 text-rose-950',
  draft: 'bg-muted text-muted-foreground',
};
const filters = ['all', 'pending', 'approved', 'rejected', 'draft'] as const;
const monthNow = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const groups = [
  { title: 'Opening', head: 'bg-emerald-100', cell: 'bg-emerald-50' },
  { title: 'Purchase', head: 'bg-teal-100', cell: 'bg-teal-50' },
  { title: 'Free', head: 'bg-rose-100', cell: 'bg-rose-50' },
  { title: 'Secondary', head: 'bg-sky-100', cell: 'bg-sky-50' },
  { title: 'Closing', head: 'bg-violet-100', cell: 'bg-violet-50' },
  { title: 'FRS', head: 'bg-amber-100', cell: 'bg-amber-50' },
] as const;

type Draft = {
  openingQty: number | null;
  purchaseQty: number;
  freeQty: number;
  secondaryQty: number;
  frsQty: number;
};

export function AwsSsScreen() {
  const { role } = useRole();
  const head = role === 'distribution_head';
  const viewOnly = head;
  const [stockists, setStockists] = useState<StockistOption[] | null>(null);
  const [stockistId, setStockistId] = useState('');
  const [month, setMonth] = useState(monthNow);
  const [sheet, setSheet] = useState<Statement | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [statements, setStatements] = useState<HistoryItem[] | null>(null);
  const [waiting, setWaiting] = useState<HistoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<(typeof filters)[number]>('all');
  const [historyStatus, setHistoryStatus] = useState<StatementStatus | 'all'>('all');
  const historyRef = useRef<HTMLDialogElement>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [overriding, setOverriding] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const versionRef = useRef(0);

  function refreshLists() {
    return Promise.all([listStatements({}), listStatements({ waiting: true })])
      .then(([all, mine]) => {
        setStatements(all.items);
        setWaiting(mine.items);
      })
      .catch((e) => setError(messageOf(e)));
  }

  useEffect(() => {
    listStockists()
      .then((r) => setStockists(r.items))
      .catch((e) => setError(messageOf(e)));
    void refreshLists();
  }, []);

  const selected = (stockists ?? []).find((s) => s.id === stockistId) ?? null;

  function remember(stockist: string, m: string) {
    const q = new URLSearchParams(window.location.search);
    if (stockist) q.set('stockist', stockist);
    else q.delete('stockist');
    if (m) q.set('month', m);
    window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
  }

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const s = q.get('stockist');
    const m = q.get('month');
    if (m) setMonth(m);
    const statement = q.get('statement');
    if (statement) {
      void getStatement(statement)
        .then((next) => {
          setStockistId(next.stockistId);
          setMonth(next.month.slice(0, 7));
          setSheet(next);
        })
        .catch((e) => setError(messageOf(e)));
      return;
    }
    if (s) {
      setStockistId(s);
      void load(s, m || monthNow());
    }
  }, []);

  async function openRow(item: HistoryItem) {
    setBusy('open');
    setError(null);
    setSaved(false);
    setDrafts({});
    try {
      const next = await getStatement(item.id);
      setStockistId(next.stockistId);
      setMonth(next.month.slice(0, 7));
      setSheet(next);
      const q = new URLSearchParams(window.location.search);
      q.set('statement', next.id);
      q.delete('stockist');
      window.history.replaceState(null, '', `${window.location.pathname}?${q}`);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  function closeSheet() {
    setSheet(null);
    setDrafts({});
    setRejecting(false);
    setReason('');
    const q = new URLSearchParams(window.location.search);
    q.delete('statement');
    q.delete('stockist');
    const search = q.toString();
    window.history.replaceState(
      null,
      '',
      search ? `${window.location.pathname}?${search}` : window.location.pathname,
    );
  }

  async function load(id: string, m: string) {
    setBusy('open');
    setError(null);
    setSaved(false);
    setDrafts({});
    try {
      const next = await openStatement(id, m);
      setSheet(next);
    } catch (e) {
      setSheet(null);
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  function lineOf(line: StatementLine): Draft {
    return (
      drafts[line.productId] ?? {
        openingQty: line.openingQty,
        purchaseQty: line.purchaseQty,
        freeQty: line.freeQty ?? 0,
        secondaryQty: line.secondaryQty,
        frsQty: line.frsQty,
      }
    );
  }

  function setQty(line: StatementLine, key: keyof Draft, raw: string) {
    const current = lineOf(line);
    const trimmed = raw.trim();
    const value = trimmed === '' && key === 'openingQty' ? null : Number(trimmed);
    if (value != null && (!Number.isInteger(value) || value < 0)) return;
    setDrafts((d) => ({ ...d, [line.productId]: { ...current, [key]: value } }));
    setSaved(false);
  }

  const view = useMemo(() => {
    if (!sheet) return [];
    return sheet.lines.map((line) => {
      const d = lineOf(line);
      const value = (qty: number | null) =>
        qty == null ? null : line.pts == null ? 0 : Math.round(qty * line.pts * 100) / 100;
      const purchaseQty = d.purchaseQty ?? 0;
      const freeQty = d.freeQty ?? 0;
      const secondaryQty = d.secondaryQty ?? 0;
      const frsQty = d.frsQty ?? 0;
      const started =
        d.openingQty != null ||
        purchaseQty !== 0 ||
        freeQty !== 0 ||
        secondaryQty !== 0 ||
        frsQty !== 0;
      const closingQty = started
        ? (d.openingQty ?? 0) + purchaseQty + freeQty - secondaryQty - frsQty
        : null;
      return {
        ...line,
        ...d,
        openingValue: value(d.openingQty),
        purchaseValue: value(d.purchaseQty),
        freeValue: value(d.freeQty),
        secondaryValue: value(d.secondaryQty),
        frsValue: value(d.frsQty),
        closingQty,
        closingValue: value(closingQty),
      };
    });
  }, [sheet, drafts]);

  const actual = view.reduce((s, l) => s + (l.secondaryValue ?? 0) - (l.frsValue ?? 0), 0);
  const actualPrimary = view.reduce((s, l) => s + (l.purchaseValue ?? 0), 0);
  const totals = useMemo(() => {
    const sum = (pick: (line: (typeof view)[number]) => number | null) =>
      view.reduce((s, line) => s + (pick(line) ?? 0), 0);
    return {
      openingQty: sum((l) => l.openingQty),
      openingValue: sum((l) => l.openingValue),
      purchaseQty: sum((l) => l.purchaseQty),
      purchaseValue: sum((l) => l.purchaseValue),
      freeQty: sum((l) => l.freeQty),
      freeValue: sum((l) => l.freeValue),
      secondaryQty: sum((l) => l.secondaryQty),
      secondaryValue: sum((l) => l.secondaryValue),
      closingQty: sum((l) => l.closingQty),
      closingValue: sum((l) => l.closingValue),
      frsQty: sum((l) => l.frsQty),
      frsValue: sum((l) => l.frsValue),
    };
  }, [view]);

  useEffect(() => {
    if (sheet) versionRef.current = sheet.version;
  }, [sheet]);

  async function save() {
    if (!sheet) return;
    const lines = Object.entries(drafts).map(([productId, d]) => ({ productId, ...d }));
    if (!lines.length) return;
    setBusy('save');
    setError(null);
    const send = (version: number) =>
      saveLines(sheet.id, version, lines, overriding ? overrideReason.trim() : undefined);
    try {
      const next = await send(versionRef.current);
      versionRef.current = next.version;
      setSheet(next);
      setDrafts({});
      setSaved(true);
      setOverriding(false);
      setOverrideReason('');
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'VERSION_CONFLICT') {
        const fresh = await getStatement(sheet.id);
        versionRef.current = fresh.version;
        try {
          const next = await send(fresh.version);
          versionRef.current = next.version;
          setSheet(next);
          setDrafts({});
          setSaved(true);
          setOverriding(false);
          setOverrideReason('');
          return;
        } catch {
          setSheet(fresh);
        }
      }
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  async function submit() {
    if (!sheet) return;
    setBusy('submit');
    setError(null);
    try {
      let current = sheet;
      if (Object.keys(drafts).length) {
        current = await saveLines(
          sheet.id,
          versionRef.current,
          Object.entries(drafts).map(([productId, d]) => ({ productId, ...d })),
        );
        versionRef.current = current.version;
        setDrafts({});
      }
      const next = await submitStatement(current.id, versionRef.current);
      setSheet(next);
      void refreshLists();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  async function askUnlock() {
    if (!sheet) return;
    setBusy('unlock');
    setError(null);
    try {
      setSheet(await requestUnlock(sheet.id));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  async function upload(kind: 'aws' | 'ss', file: File) {
    if (!sheet) return;
    setBusy(kind);
    setError(null);
    try {
      const contentType = sheetFileType(file);
      if (!contentType) {
        setError('Use a PDF, a photo, or an Excel file.');
        return;
      }
      const up = await presignFile(sheet.id, kind, file, contentType);
      const put = await fetch(up.uploadUrl, { method: 'PUT', headers: up.headers, body: file });
      if (!put.ok) throw new Error('The file did not upload. Try again.');
      setSheet(await confirmFile(sheet.id, kind));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  async function deleteFile(kind: 'aws' | 'ss') {
    if (!sheet) return;
    setBusy(kind);
    setError(null);
    try {
      const next = await removeFile(sheet.id, kind);
      versionRef.current = next.version;
      setSheet(next);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  async function downloadFile(kind: 'aws' | 'ss') {
    if (!sheet) return;
    setError(null);
    try {
      const { downloadUrl } = await fileLink(sheet.id, kind);
      window.open(downloadUrl, '_blank', 'noopener');
    } catch (e) {
      setError(messageOf(e));
    }
  }

  async function decide(decision: 'approve' | 'reject') {
    if (!sheet?.approvalRequestId) return;
    setBusy('decide');
    setError(null);
    try {
      let current = sheet;
      if (decision === 'approve' && Object.keys(drafts).length) {
        current = await saveLines(
          sheet.id,
          versionRef.current,
          Object.entries(drafts).map(([productId, d]) => ({ productId, ...d })),
        );
        versionRef.current = current.version;
        setDrafts({});
        setSheet(current);
      }
      await apiReady();
      const res = await fetch(`${API_URL}/v1/approvals/${current.approvalRequestId}/decision`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          decision,
          comment: decision === 'reject' ? reason.trim() : undefined,
        }),
      });
      if (!res.ok) throw await res.json();
      setSheet(await getStatement(current.id));
      setRejecting(false);
      setReason('');
      void refreshLists();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    setEditing(false);
    setOverriding(false);
  }, [sheet?.id, sheet?.status]);
  const fieldsOpen =
    overriding ||
    (!viewOnly && !!sheet && sheet.editable && (sheet.status !== 'pending' || editing));
  const history = (sheet?.history ?? []).filter(
    (h) => historyStatus === 'all' || h.status === historyStatus,
  );
  const mine = useMemo(() => new Set(waiting.map((item) => item.id)), [waiting]);
  const forMonth = useMemo(
    () => (statements ?? []).filter((item) => item.month.slice(0, 7) === month),
    [statements, month],
  );
  const ledger = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = forMonth
      .filter((item) => statusFilter === 'all' || item.status === statusFilter)
      .filter((item) => !needle || item.stockistName.toLowerCase().includes(needle))
      .slice()
      .sort((a, b) => {
        const status = statusOrder[a.status] - statusOrder[b.status];
        if (status !== 0) return status;
        return a.stockistName.localeCompare(b.stockistName);
      });
    return rows.length ? [{ month, items: rows }] : [];
  }, [forMonth, month, query, statusFilter]);
  const counts = useMemo(() => {
    const tally = { all: 0, pending: 0, approved: 0, rejected: 0, draft: 0 };
    for (const item of forMonth) {
      tally.all += 1;
      tally[item.status] += 1;
    }
    return tally;
  }, [forMonth]);

  const opener = (
    <div className="relative z-50 grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-start">
      <StockistDropdown
        stockists={stockists}
        selected={selected}
        onSelect={(id) => {
          setStockistId(id);
          setDrafts({});
          if (id) {
            remember(id, month);
            void load(id, month);
          }
        }}
      />
      <label className="flex flex-col gap-1 text-sm">
        Month
        <Input
          type="month"
          value={month}
          max={monthNow()}
          onChange={(e) => {
            const next = e.target.value;
            setMonth(next);
            if (stockistId && next) {
              remember(stockistId, next);
              void load(stockistId, next);
            }
          }}
        />
      </label>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!sheet && (
        <>
          {opener}
          <StatementLedger
            statements={statements}
            groups={ledger}
            counts={counts}
            query={query}
            statusFilter={statusFilter}
            mine={mine}
            busy={busy === 'open'}
            onQuery={setQuery}
            onStatus={setStatusFilter}
            onOpen={(item) => void openRow(item)}
          />
        </>
      )}
      {sheet && (
        <div key={sheet.id + sheet.month} className="af-sheet flex flex-col gap-4">
          <button
            type="button"
            className="inline-flex w-fit items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
            onClick={closeSheet}
          >
            <ChevronLeft className="size-4" aria-hidden />
            All statements
          </button>
          {opener}
          <div className="min-w-0">
            {sheet.address && (
              <p className="break-words text-sm text-muted-foreground">{sheet.address}</p>
            )}
            <p className="text-sm text-muted-foreground">
              {sheet.month} · {label(sheet.status)}
              {sheet.currentApproverName ? ` · with ${sheet.currentApproverName}` : ''}
            </p>
            {sheet.rejectionReason && (
              <p className="text-sm text-destructive">Rejected: {sheet.rejectionReason}</p>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-lg font-medium tabular-nums">
              <p>Actual primary {inr.format(Math.round(actualPrimary * 100) / 100)}</p>
              <p>Actual secondary {inr.format(Math.round(actual * 100) / 100)}</p>
            </div>
            <ProductSales lines={view} />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-9"
                onClick={() => historyRef.current?.showModal()}
              >
                History
              </Button>
              {(!viewOnly || overriding) && (
                <FileButton
                  label={sheet.aws.status === 'confirmed' ? 'Replace AWS' : 'Upload AWS'}
                  disabled={!fieldsOpen || busy != null}
                  onFile={(f) => void upload('aws', f)}
                />
              )}
              {(!viewOnly || overriding) && (
                <FileButton
                  label={sheet.ss.status === 'confirmed' ? 'Replace SS' : 'Upload SS'}
                  disabled={!fieldsOpen || busy != null}
                  onFile={(f) => void upload('ss', f)}
                />
              )}
              {head && sheet.status === 'approved' && !overriding && (
                <Button
                  type="button"
                  className="h-9"
                  disabled={busy != null}
                  onClick={() => setOverriding(true)}
                >
                  Override
                </Button>
              )}
              {!viewOnly && sheet.canDecide && !editing && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-9"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </Button>
              )}
              {(!viewOnly || overriding) && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-9"
                  disabled={
                    !fieldsOpen ||
                    busy != null ||
                    !Object.keys(drafts).length ||
                    (overriding && overrideReason.trim().length < 1)
                  }
                  onClick={() => void save()}
                >
                  {busy === 'save'
                    ? 'Saving…'
                    : saved
                      ? 'Saved'
                      : overriding
                        ? 'Save override'
                        : 'Save draft'}
                </Button>
              )}
              {overriding && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-9"
                  disabled={busy != null}
                  onClick={() => {
                    setOverriding(false);
                    setOverrideReason('');
                    setDrafts({});
                  }}
                >
                  Cancel
                </Button>
              )}
              {!viewOnly && (
                <Button
                  type="button"
                  className="h-9"
                  disabled={!sheet.canSubmit || busy != null}
                  onClick={() => void submit()}
                >
                  {busy === 'submit' ? 'Submitting…' : 'Submit'}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="h-9"
                onClick={() =>
                  void downloadPdf(sheet.id, `${sheet.stockistName}-${sheet.month}.pdf`)
                }
              >
                Export
              </Button>
            </div>
            {overriding && (
              <div className="flex max-w-xl flex-col gap-2">
                <label className="flex flex-col gap-1 text-sm">
                  Reason
                  <Input
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Why this month is being corrected"
                    maxLength={500}
                  />
                </label>
                <p className="text-sm text-muted-foreground">
                  Closing and the rupee columns follow the quantities. A negative closing is
                  refused. Later months that still carry this closing are updated. An opening
                  someone typed is left, and that sheet shows it no longer matches.
                </p>
              </div>
            )}
            {(sheet.aws.status === 'confirmed' || sheet.ss.status === 'confirmed') && (
              <div className="flex flex-wrap gap-3">
                {sheet.aws.status === 'confirmed' && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9"
                      onClick={() => void downloadFile('aws')}
                    >
                      Download AWS
                    </Button>
                    {fieldsOpen && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9"
                        aria-label="Delete AWS"
                        disabled={busy != null}
                        onClick={() => void deleteFile('aws')}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                )}
                {sheet.ss.status === 'confirmed' && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9"
                      onClick={() => void downloadFile('ss')}
                    >
                      Download SS
                    </Button>
                    {fieldsOpen && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9"
                        aria-label="Delete SS"
                        disabled={busy != null}
                        onClick={() => void deleteFile('ss')}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="sticky top-0 z-40 -mx-4 flex items-center justify-between gap-3 border-b bg-background/95 px-4 py-2 backdrop-blur-sm sm:-mx-6 sm:px-6">
            <p className="truncate font-medium" title={sheet.stockistName}>
              {sheet.stockistName}
            </p>
            {sheet.locked && !sheet.editOpen && (
              <div className="flex shrink-0 items-center gap-2">
                <p className="text-sm text-muted-foreground">
                  {sheet.unlockPending ? 'Waiting for the director' : 'Locked on the 6th'}
                </p>
                {sheet.canRequestUnlock && (
                  <Button
                    type="button"
                    className="h-9"
                    disabled={busy != null}
                    onClick={() => void askUnlock()}
                  >
                    {busy === 'unlock' ? 'Sending…' : 'Request unlock'}
                  </Button>
                )}
              </div>
            )}
          </div>
          {sheet.canDecide && (
            <div className="flex flex-wrap items-end gap-2">
              <Button type="button" disabled={busy != null} onClick={() => void decide('approve')}>
                Approve
              </Button>
              <Button type="button" variant="outline" onClick={() => setRejecting((v) => !v)}>
                Reject
              </Button>
              {rejecting && (
                <>
                  <Input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason"
                    className="max-w-sm"
                  />
                  <Button
                    type="button"
                    disabled={reason.trim().length < 1 || busy != null}
                    onClick={() => void decide('reject')}
                  >
                    Send back
                  </Button>
                </>
              )}
            </div>
          )}
          <div
            tabIndex={0}
            role="region"
            aria-label="Stock and sales lines"
            className="overflow-x-auto overflow-y-clip rounded-md border"
          >
            <table className="w-full min-w-[74rem] table-fixed border-separate border-spacing-0 border-border text-sm tabular-nums [&_tbody_td]:border-b [&_tbody_th]:border-b [&_td]:border-border [&_th]:border-border">
              <colgroup>
                <col className="w-[10rem]" />
                <col className="w-[3.5rem]" />
                {groups.map((group) => (
                  <Fragment key={group.title}>
                    <col className="w-[4.75rem]" />
                    <col className="w-[7rem]" />
                  </Fragment>
                ))}
              </colgroup>
              <thead className="sticky top-10 z-20 text-left">
                <tr>
                  <th
                    rowSpan={3}
                    scope="col"
                    className="sticky left-0 z-30 border-r-2 border-b bg-background px-2 py-2 align-bottom font-medium"
                  >
                    Product
                  </th>
                  <th
                    rowSpan={3}
                    scope="col"
                    className="border-r-2 border-b bg-background px-1 py-2 align-bottom font-medium"
                  >
                    Pack
                  </th>
                  {groups.map((group) => (
                    <th
                      key={group.title}
                      colSpan={2}
                      scope="colgroup"
                      className={cn(
                        'border-r-2 border-b px-1 py-1 text-center font-medium',
                        group.head,
                      )}
                    >
                      {group.title}
                    </th>
                  ))}
                </tr>
                <tr>
                  {groups.map((group) => (
                    <Pair key={group.title} title={group.title} head={group.head} />
                  ))}
                </tr>
                <tr>
                  <Total label="Qty" value={totals.openingQty} tone={groups[0].head} />
                  <Total
                    label="Value"
                    value={totals.openingValue}
                    money
                    tone={groups[0].head}
                    edge
                  />
                  <Total label="Qty" value={totals.purchaseQty} tone={groups[1].head} />
                  <Total
                    label="Value"
                    value={totals.purchaseValue}
                    money
                    tone={groups[1].head}
                    edge
                  />
                  <Total label="Qty" value={totals.freeQty} tone={groups[2].head} />
                  <Total label="Value" value={totals.freeValue} money tone={groups[2].head} edge />
                  <Total label="Qty" value={totals.secondaryQty} tone={groups[3].head} />
                  <Total
                    label="Value"
                    value={totals.secondaryValue}
                    money
                    tone={groups[3].head}
                    edge
                  />
                  <Total label="Qty" value={totals.closingQty} tone={groups[4].head} />
                  <Total
                    label="Value"
                    value={totals.closingValue}
                    money
                    tone={groups[4].head}
                    edge
                  />
                  <Total label="Qty" value={totals.frsQty} tone={groups[5].head} />
                  <Total label="Value" value={totals.frsValue} money tone={groups[5].head} edge />
                </tr>
              </thead>
              <tbody>
                {view.map((line, row) => (
                  <tr key={line.productId} className="border-t">
                    <th
                      className="sticky left-0 z-10 border-r-2 bg-background px-2 py-1 text-left font-normal"
                      title={line.name}
                    >
                      <span className="block truncate">{line.name}</span>
                      {line.openingBreak && line.priorClosing != null && (
                        <span className="block text-xs text-destructive">
                          Last month closed {line.priorClosing}. This opening was kept.
                        </span>
                      )}
                    </th>
                    <td className="border-r-2 px-1 text-muted-foreground">{line.packSize}</td>
                    <Qty
                      row={row}
                      col={0}
                      tone={groups[0].cell}
                      value={line.openingQty}
                      locked={!fieldsOpen || (!overriding && line.openingLocked)}
                      onChange={(v) => setQty(line, 'openingQty', v)}
                    />
                    <Money tone={groups[0].cell} value={line.openingValue} edge />
                    <Qty
                      row={row}
                      col={1}
                      tone={groups[1].cell}
                      value={line.purchaseQty}
                      locked={!fieldsOpen}
                      onChange={(v) => setQty(line, 'purchaseQty', v)}
                    />
                    <Money tone={groups[1].cell} value={line.purchaseValue} edge />
                    <Qty
                      row={row}
                      col={2}
                      tone={groups[2].cell}
                      value={line.freeQty}
                      locked={!fieldsOpen}
                      onChange={(v) => setQty(line, 'freeQty', v)}
                    />
                    <Money tone={groups[2].cell} value={line.freeValue} edge />
                    <Qty
                      row={row}
                      col={3}
                      tone={groups[3].cell}
                      value={line.secondaryQty}
                      locked={!fieldsOpen}
                      onChange={(v) => setQty(line, 'secondaryQty', v)}
                    />
                    <Money tone={groups[3].cell} value={line.secondaryValue} edge />
                    <td className={cn('border-r px-1', groups[4].cell)}>
                      <div
                        className={cn(
                          'flex h-8 items-center justify-end rounded-md border bg-background px-1',
                          (line.closingQty ?? 0) < 0 && 'text-destructive',
                        )}
                      >
                        {line.closingQty ?? ''}
                      </div>
                    </td>
                    <Money tone={groups[4].cell} value={line.closingValue} edge />
                    <Qty
                      row={row}
                      col={4}
                      tone={groups[5].cell}
                      value={line.frsQty}
                      locked={!fieldsOpen}
                      onChange={(v) => setQty(line, 'frsQty', v)}
                    />
                    <Money tone={groups[5].cell} value={line.frsValue} edge />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dialog
            ref={historyRef}
            aria-labelledby="aws-history-title"
            className="aws-history bg-background p-6 text-foreground"
            onClick={(e) => {
              const box = historyRef.current?.getBoundingClientRect();
              if (!box) return;
              const outside =
                e.clientX < box.left ||
                e.clientX > box.right ||
                e.clientY < box.top ||
                e.clientY > box.bottom;
              if (outside) historyRef.current?.close();
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 id="aws-history-title" className="text-lg font-medium">
                History
              </h2>
              <button
                type="button"
                className="h-9 rounded-md border px-3 text-sm"
                onClick={() => historyRef.current?.close()}
              >
                Close
              </button>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {(['all', 'draft', 'pending', 'approved', 'rejected'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={cn(
                    'h-8 rounded-full px-3 text-sm',
                    historyStatus === s ? 'bg-foreground text-background' : 'bg-muted',
                  )}
                  onClick={() => setHistoryStatus(s)}
                >
                  {s === 'all' ? 'All' : label(s)}
                </button>
              ))}
            </div>
            <ul className="mt-4 flex flex-col">
              {history.length === 0 && (
                <li className="py-3 text-sm text-muted-foreground">No months for this stockist.</li>
              )}
              {history.map((item) => (
                <li key={item.id} className="border-b">
                  <button
                    type="button"
                    className={cn(
                      'w-full py-3 text-left text-sm',
                      item.id === sheet.id && 'font-medium',
                    )}
                    onClick={() => {
                      const next = item.month.slice(0, 7);
                      historyRef.current?.close();
                      setMonth(next);
                      remember(sheet.stockistId, next);
                      void load(sheet.stockistId, next);
                    }}
                  >
                    {item.month.slice(0, 7)} · {label(item.status)} ·{' '}
                    {inr.format(item.actualSecondary)}
                  </button>
                </li>
              ))}
            </ul>
          </dialog>
        </div>
      )}
      <style>{`
        .af-sheet { animation: af-sheet-in 480ms cubic-bezier(0.16, 1, 0.3, 1); }
        @keyframes af-sheet-in { from { opacity: 0; transform: translateY(10px); filter: blur(6px); } to { opacity: 1; transform: none; filter: none; } }
        .aws-history {
          position: fixed; top: 0; right: 0; bottom: 0; left: auto; width: 50vw; height: 100%; max-height: none; margin: 0; border: 0; overflow: auto;
          box-shadow: -24px 0 48px rgb(0 0 0 / 0.08);
          transform: translateX(100%);
          transition: transform 480ms cubic-bezier(0.16, 1, 0.3, 1), overlay 480ms allow-discrete, display 480ms allow-discrete;
        }
        .aws-history[open] {
          transform: translateX(0);
        }
        @starting-style { .aws-history[open] { transform: translateX(100%); } }
        dialog:modal { overscroll-behavior: contain; }
        .aws-history::backdrop {
          background: rgb(0 0 0 / 0.35);
          opacity: 0;
          transition: opacity 480ms ease, overlay 480ms allow-discrete, display 480ms allow-discrete;
        }
        .aws-history[open]::backdrop { opacity: 1; }
        @starting-style { .aws-history[open]::backdrop { opacity: 0; } }
        @media (prefers-reduced-motion: reduce) {
          .af-sheet, .aws-history, .aws-history::backdrop { animation: none; transition: none; }
        }
      `}</style>
    </div>
  );
}

function StockistDropdown({
  stockists,
  selected,
  onSelect,
}: {
  stockists: StockistOption[] | null;
  selected: StockistOption | null;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const needle = q.trim().toLowerCase();
  const items = (stockists ?? []).filter(
    (s) =>
      !needle ||
      s.name.toLowerCase().includes(needle) ||
      (s.city ?? '').toLowerCase().includes(needle),
  );
  return (
    <div ref={root} className="relative flex flex-col gap-1 text-sm">
      <span id="aws-ss-stockist-label">Stockist</span>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby="aws-ss-stockist-label"
        className="flex h-9 w-full items-center justify-between rounded-md border bg-background px-3 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className={cn('truncate', !selected && 'text-muted-foreground')}>
          {selected ? selected.name : stockists ? 'Choose a stockist' : 'Loading stockists…'}
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform',
            open && 'rotate-180',
          )}
        />
      </button>
      {open && (
        <div className="absolute top-full z-50 mt-1 flex w-full flex-col gap-2 rounded-md border bg-background p-2 shadow-md">
          <Input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name or city"
            aria-label="Search stockists"
          />
          <ul role="listbox" aria-label="Stockists" className="max-h-56 overflow-auto">
            {items.length === 0 ? (
              <li className="px-2 py-2 text-muted-foreground">No stockist matches.</li>
            ) : (
              items.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={s.id === selected?.id}
                    className={cn(
                      'flex w-full items-baseline justify-between rounded px-2 py-1.5 text-left hover:bg-muted',
                      s.id === selected?.id && 'bg-muted font-medium',
                    )}
                    onClick={() => {
                      onSelect(s.id);
                      setOpen(false);
                      setQ('');
                    }}
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="ml-3 shrink-0 text-xs text-muted-foreground">{s.city}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function Total({
  label,
  value,
  money,
  tone,
  edge,
}: {
  label: string;
  value: number;
  money?: boolean;
  tone: string;
  edge?: boolean;
}) {
  return (
    <th
      scope="col"
      className={cn(
        'border-b px-1 py-1 text-right font-medium tabular-nums',
        edge ? 'border-r-2' : 'border-r',
        tone,
      )}
    >
      <span className="sr-only">Total {label} </span>
      {money ? inr.format(Math.round(value * 100) / 100) : value}
    </th>
  );
}

function Pair({ title, head }: { title: string; head: string }) {
  return (
    <>
      <th scope="col" className={cn('border-r border-b px-1 py-1 text-right font-medium', head)}>
        <span className="sr-only">{title} </span>Qty
      </th>
      <th scope="col" className={cn('border-r-2 border-b px-1 py-1 text-right font-medium', head)}>
        <span className="sr-only">{title} </span>Value
      </th>
    </>
  );
}

function ProductSales({
  lines,
}: {
  lines: {
    productId: string;
    name: string;
    purchaseValue: number | null;
    secondaryValue: number | null;
    frsValue: number | null;
  }[];
}) {
  const places = lines
    .map((line) => ({
      id: line.productId,
      name: line.name,
      primary: line.purchaseValue ?? 0,
      secondary: (line.secondaryValue ?? 0) - (line.frsValue ?? 0),
    }))
    .filter((line) => line.primary !== 0 || line.secondary !== 0)
    .sort((a, b) => b.primary + b.secondary - (a.primary + a.secondary));
  if (!places.length) return null;
  return (
    <section aria-label="Product sales" className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">Products</h2>
      <ProductColumnChart places={places} label="Products, primary and secondary" />
    </section>
  );
}

function Qty({
  row,
  col,
  value,
  locked,
  tone,
  onChange,
}: {
  row: number;
  col: number;
  value: number | null;
  locked: boolean;
  tone: string;
  onChange: (v: string) => void;
}) {
  return (
    <td className={cn('border-r px-1', tone)}>
      <Input
        data-qty={`${row}-${col}`}
        inputMode="numeric"
        disabled={locked}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
          const [row, col] = (e.currentTarget.dataset.qty ?? '0-0').split('-').map(Number) as [
            number,
            number,
          ];
          const dRow = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
          const dCol = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
          const next = e.currentTarget.ownerDocument.querySelector<HTMLInputElement>(
            `input[data-qty="${row + dRow}-${col + dCol}"]`,
          );
          if (!next || next.disabled) return;
          e.preventDefault();
          next.focus();
          next.select();
        }}
        className="h-8 w-full bg-background px-1 text-right tabular-nums"
        aria-label="Quantity"
      />
    </td>
  );
}

function Money({ value, tone, edge }: { value: number | null; tone: string; edge?: boolean }) {
  return (
    <td
      className={cn(
        'px-1 text-right text-muted-foreground',
        edge ? 'border-r-2' : 'border-r',
        tone,
      )}
    >
      <span className="block h-8 leading-8">{value == null ? '' : inr.format(value)}</span>
    </td>
  );
}

const SHEET_FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  xlsb: 'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
};

const EXCEL_BROWSER_TYPES: Record<string, string> = {
  'application/excel': 'xls',
  'application/x-excel': 'xls',
  'application/x-msexcel': 'xls',
  'application/vnd.ms-office': 'xls',
  'application/vnd.ms-excel': 'xls',
};

function sheetFileType(file: File) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (SHEET_FILE_TYPES[ext]) return SHEET_FILE_TYPES[ext];
  const excel = EXCEL_BROWSER_TYPES[file.type];
  if (excel && SHEET_FILE_TYPES[excel]) return SHEET_FILE_TYPES[excel];
  return file.type;
}

function FileButton({
  label,
  disabled,
  onFile,
}: {
  label: string;
  disabled: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <label
      className={cn(
        'inline-flex h-9 cursor-pointer items-center justify-center rounded-md border px-3 text-sm',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      {label}
      <input
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp,.xls,.xlsx,.xlsm,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel.sheet.macroEnabled.12"
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

function label(status: StatementStatus) {
  if (status === 'draft') return 'Draft';
  if (status === 'pending') return 'Pending';
  if (status === 'approved') return 'Approved';
  return 'Rejected';
}

function monthLabel(month: string) {
  const [year, m] = month.slice(0, 7).split('-').map(Number);
  return new Date(year ?? 2000, (m ?? 1) - 1, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
}

function party(item: HistoryItem, mine: boolean) {
  if (item.status === 'pending') {
    if (mine) return 'With you';
    if (item.currentApproverName) return `With ${item.currentApproverName}`;
    return 'Waiting for approval';
  }
  if (item.status === 'approved')
    return item.decidedByName ? `Approved by ${item.decidedByName}` : null;
  if (item.status === 'rejected')
    return item.decidedByName ? `Rejected by ${item.decidedByName}` : null;
  if (item.submittedByName) return `Started by ${item.submittedByName}`;
  return null;
}

function StatementLedger({
  statements,
  groups,
  counts,
  query,
  statusFilter,
  mine,
  busy,
  onQuery,
  onStatus,
  onOpen,
}: {
  statements: HistoryItem[] | null;
  groups: { month: string; items: HistoryItem[] }[];
  counts: Record<(typeof filters)[number], number>;
  query: string;
  statusFilter: (typeof filters)[number];
  mine: Set<string>;
  busy: boolean;
  onQuery: (value: string) => void;
  onStatus: (value: (typeof filters)[number]) => void;
  onOpen: (item: HistoryItem) => void;
}) {
  const empty =
    statements != null && statements.length === 0
      ? 'No stock statements yet. Choose a stockist below to start one.'
      : statements != null && groups.length === 0
        ? query.trim() || statusFilter !== 'all'
          ? 'Nothing matches this search.'
          : 'No stock statements for this month.'
        : null;
  return (
    <section className="flex flex-col gap-4" aria-busy={statements == null || busy}>
      <div className="flex flex-col gap-3">
        <Input
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Search stockists"
          aria-label="Search statements"
        />
        <Tabs
          value={statusFilter}
          onValueChange={(value) => onStatus(value as typeof statusFilter)}
        >
          <TabsList className="h-auto flex-wrap">
            {filters.map((status) => (
              <TabsTrigger key={status} value={status} className="gap-1.5">
                {status === 'all' ? 'All' : label(status)}
                <span className="tabular-nums">{counts[status]}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      {statements == null ? (
        <RowsSkeleton rows={8} />
      ) : empty ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-background">
          {groups.map((group) => (
            <div key={group.month}>
              <h2 className="border-b bg-muted/60 px-4 py-2 text-sm font-medium">
                {monthLabel(group.month)}
              </h2>
              <ul>
                {group.items.map((item) => {
                  const who = party(item, mine.has(item.id));
                  return (
                    <li key={item.id} className="border-b last:border-b-0">
                      <button
                        type="button"
                        className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                        onClick={() => onOpen(item)}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{item.stockistName}</span>
                          {who && (
                            <span
                              className={cn(
                                'block truncate text-sm text-muted-foreground',
                                mine.has(item.id) && 'font-medium text-foreground',
                              )}
                            >
                              {who}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span
                            className={cn(
                              'rounded-md px-2 py-0.5 text-xs font-medium',
                              statusTone[item.status],
                            )}
                          >
                            {label(item.status)}
                          </span>
                          <span className="flex items-baseline gap-1.5 text-sm tabular-nums">
                            <span className="text-xs text-muted-foreground">Secondary</span>
                            <span className="font-medium">
                              {rupees.format(item.actualSecondary)}
                            </span>
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
