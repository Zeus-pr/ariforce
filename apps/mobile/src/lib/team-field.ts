/**
 * Manager team field view: attendance summary + check-in timeline (GET /v1/attendance, /v1/check-ins).
 */
import type { AttendanceDay, CheckIn, Dcr, DcrCall } from '@ariforce/contracts';
import { useQuery } from '@tanstack/react-query';
import { ApiError, apiFetch } from './api';
import { listAttendanceDays, listCheckInsInRange } from './field';
import type { OutletKind } from './field';
import { todayIST } from './dcr/dates';
import { formatINR } from './money';

const isSunday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;

type Page<T> = { items: T[] };

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const minuteKeyFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export const timeIST = (iso: string) => `${timeFmt.format(new Date(iso))} IST`;

const KIND_LABEL: Record<CheckIn['kind'], string> = {
  punch_in: 'Punch in',
  visit: 'Visit',
  punch_out: 'Punch out',
};

const OUTLET_LABEL: Record<OutletKind, string> = {
  doctor: 'Doctor',
  chemist: 'Chemist',
  stockist: 'Stockist',
};

export function checkInTitle(c: CheckIn, outletNames: ReadonlyMap<string, string>) {
  if (c.kind === 'visit' && c.outletId && c.outletKind) {
    const name = outletNames.get(c.outletId);
    const kind = OUTLET_LABEL[c.outletKind];
    return name ? `${kind} · ${name}` : `${kind} visit`;
  }
  return KIND_LABEL[c.kind];
}

export type PunchChip = 'in' | 'out' | 'absent' | 'incomplete';

export const PUNCH_CHIP_LABEL: Record<PunchChip, string> = {
  in: 'In',
  out: 'Out',
  absent: 'Absent',
  incomplete: 'Incomplete',
};

/** Punch status label for a team member's day row (plain text — no colored pills). */
export function punchChip(day: AttendanceDay): PunchChip {
  if (day.status === 'absent' || day.status === 'leave' || day.status === 'holiday') {
    return 'absent';
  }
  if (day.status === 'incomplete') return 'incomplete';
  if (day.punchIn && !day.punchOut) return 'in';
  if (day.punchIn && day.punchOut) return 'out';
  return 'incomplete';
}

export function visitCount(checkIns: CheckIn[]): number {
  const seen = new Set<string>();
  for (const c of checkIns) {
    if (c.kind !== 'visit') continue;
    seen.add(c.outletId ? `${c.outletKind ?? ''}:${c.outletId}` : c.id);
  }
  return seen.size;
}

/** One line under a name: status and visit count, without the punch times spelled as dashes. */
export function teamDayLine(day: AttendanceDay, visits = day.visits): string {
  const status = punchChip(day);
  const visitLabel = `${visits} visit${visits === 1 ? '' : 's'}`;
  if (day.status === 'holiday') return isSunday(day.date) && !day.punchIn ? 'Sunday' : 'Holiday';
  if (status === 'absent' && day.leave) {
    const half = day.leave.half ? ` ${day.leave.half}` : '';
    return `Leave · ${day.leave.typeCode}${half}`;
  }
  if (status === 'absent' && day.date >= '2026-11-23' && day.date < todayIST()) return 'Absent';
  if (status === 'absent') return 'No punch';
  const inn = day.punchIn ? timeFmt.format(new Date(day.punchIn.capturedAt)) : null;
  const out = day.punchOut ? timeFmt.format(new Date(day.punchOut.capturedAt)) : null;
  if (status === 'in' && inn) return `In at ${inn} · ${visitLabel}`;
  if (status === 'out' && inn && out) return `${inn}–${out} · ${visitLabel}`;
  return `${PUNCH_CHIP_LABEL[status]} · ${visitLabel}`;
}

const FILED_DCR = new Set<Dcr['status']>(['submitted', 'locked', 'approved']);

/** People who already sent that day's report. A draft or a rejection does not count. */
export function filedDcrUserIds(
  reports: readonly Pick<Dcr, 'userId' | 'status' | 'date'>[],
  date: string,
) {
  const day = date.slice(0, 10);
  const ids = new Set<string>();
  for (const report of reports) {
    if (report.date.slice(0, 10) !== day) continue;
    if (FILED_DCR.has(report.status)) ids.add(report.userId);
  }
  return ids;
}

async function listDayReports(date: string) {
  const items: Dcr[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await apiFetch<{ items?: Dcr[]; nextCursor?: string | null }>('/v1/dcrs', {
      query: { from: date, to: date, sort: '-date', limit: 100, ...(cursor ? { cursor } : {}) },
    });
    items.push(...(page.items ?? []));
    cursor = page.nextCursor ?? undefined;
    if (!cursor) break;
  }
  return items;
}

/** Who on the team has a sent DCR for this day. */
export function useTeamDcrFiled(date: string) {
  return useQuery({
    queryKey: ['team-field', 'dcr-filed', date],
    queryFn: async () => filedDcrUserIds(await listDayReports(date), date),
  });
}

export function teamFieldMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Could not load team field data.';
}

const OUTLET_PATH: Record<OutletKind, string> = {
  doctor: '/v1/doctors',
  chemist: '/v1/chemists',
  stockist: '/v1/stockists',
};

async function fetchOutletNames(kind: OutletKind, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!ids.length) return names;
  for (let i = 0; i < ids.length; i += 100) {
    const slice = ids.slice(i, i + 100);
    const page = await apiFetch<Page<{ id: string; name: string }>>(OUTLET_PATH[kind], {
      query: { ids: slice.join(','), limit: 100 },
    });
    for (const row of page.items ?? []) names.set(row.id, row.name);
  }
  return names;
}

/** Resolve outlet names for visit check-ins on this day. */
export async function loadOutletNames(checkIns: CheckIn[]): Promise<Map<string, string>> {
  const byKind: Record<OutletKind, Set<string>> = {
    doctor: new Set(),
    chemist: new Set(),
    stockist: new Set(),
  };
  for (const c of checkIns) {
    if (c.kind === 'visit' && c.outletId && c.outletKind) byKind[c.outletKind].add(c.outletId);
  }
  const merged = new Map<string, string>();
  await Promise.all(
    (Object.keys(byKind) as OutletKind[]).map(async (kind) => {
      const part = await fetchOutletNames(kind, [...byKind[kind]]);
      part.forEach((v, k) => merged.set(k, v));
    }),
  );
  return merged;
}

const KIND_ORDER: Record<string, number> = {
  punch_in: 0,
  geo_tag: 1,
  visit: 2,
  punch_out: 3,
};

/** The minute the card shows. Seconds inside that minute do not change the order. */
function minuteKey(iso: string) {
  const parts = minuteKeyFmt.formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** Same shown minute: punch-in, then a visit, then punch-out. */
function byCapturedAt(a: CheckIn, b: CheckIn) {
  return (
    minuteKey(a.capturedAt).localeCompare(minuteKey(b.capturedAt)) ||
    (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) ||
    a.capturedAt.localeCompare(b.capturedAt) ||
    a.id.localeCompare(b.id)
  );
}

export function dayCheckIns(checkIns: CheckIn[], userId: string) {
  return [...checkIns].filter((c) => c.userId === userId).sort(byCapturedAt);
}

export function checkInsForUser(checkIns: CheckIn[], userId: string) {
  const seen = new Set<string>();
  return dayCheckIns(checkIns, userId).filter((c) => {
    if (c.kind !== 'visit' || !c.outletId) return true;
    const key = `${c.outletKind ?? ''}:${c.outletId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const REPORT_RANK: Record<Dcr['status'], number> = {
  approved: 0,
  submitted: 1,
  locked: 2,
  draft: 3,
  rejected: 4,
};

export type FieldCall = { call: DcrCall; rejected: boolean };

/** One call per outlet. A later live report replaces a rejected one for that outlet. */
export function callsForDay(reports: readonly Dcr[], date: string): FieldCall[] {
  const day = reports.filter((d) => d.date.slice(0, 10) === date.slice(0, 10));
  const byOutlet = new Map<string, FieldCall>();
  const put = (report: Dcr, rejected: boolean) => {
    for (const call of report.calls ?? []) {
      const key = `${call.outletKind}:${call.outletId}`;
      if (!byOutlet.has(key)) byOutlet.set(key, { call, rejected });
    }
  };
  const live = day
    .filter((d) => d.status !== 'rejected')
    .sort(
      (a, b) =>
        REPORT_RANK[a.status] - REPORT_RANK[b.status] || b.updatedAt.localeCompare(a.updatedAt),
    );
  for (const report of live) put(report, false);
  const rejected = day
    .filter((d) => d.status === 'rejected')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const report of rejected) put(report, true);
  return [...byOutlet.values()];
}

export type FieldStop = {
  id: string;
  checkIn: CheckIn;
  call: FieldCall | null;
};

/**
 * One card per outlet. The presentation pin is folded into that check-in.
 * Punch in and punch out stay their own cards.
 */
export function fieldStops(pins: readonly CheckIn[], calls: readonly FieldCall[]): FieldStop[] {
  const sorted = [...pins].sort(byCapturedAt);
  const callByOutlet = new Map(calls.map((c) => [`${c.call.outletKind}:${c.call.outletId}`, c]));
  const presentationIds = new Set(
    calls.flatMap((c) =>
      c.call.presentationOpenedAt && c.call.checkInId ? [c.call.checkInId] : [],
    ),
  );
  const seen = new Set<string>();
  const stops: FieldStop[] = [];
  const addOutlet = (pin: CheckIn) => {
    const key = `${pin.outletKind}:${pin.outletId}`;
    if (seen.has(key)) return;
    seen.add(key);
    stops.push({ id: pin.id, checkIn: pin, call: callByOutlet.get(key) ?? null });
  };
  for (const pin of sorted) {
    if (pin.kind === 'visit' && pin.outletId && pin.outletKind) {
      if (presentationIds.has(pin.id)) continue;
      addOutlet(pin);
      continue;
    }
    stops.push({ id: pin.id, checkIn: pin, call: null });
  }
  for (const pin of sorted) {
    if (pin.kind !== 'visit' || !pin.outletId || !pin.outletKind) continue;
    addOutlet(pin);
  }
  return stops.sort((a, b) => byCapturedAt(a.checkIn, b.checkIn));
}

type ProductName = { id: string; name: string; displayName: string };

export function callDetailLines(call: DcrCall, names: ReadonlyMap<string, ProductName>) {
  const brand = (id: string) => names.get(id)?.displayName || names.get(id)?.name || 'Product';
  const sku = (id: string) => names.get(id)?.name || brand(id);
  const lines: string[] = [];
  if (call.outletKind === 'doctor' && call.productsDetailed.length) {
    const detailed = [...call.productsDetailed]
      .sort((a, b) => a.order - b.order)
      .map((p) => brand(p.productId));
    lines.push(`Detailed ${detailed.join(', ')}`);
  }
  if (call.samples.length) {
    lines.push(
      `Samples ${call.samples.map((s) => `${brand(s.productId)} × ${s.quantity}`).join(', ')}`,
    );
  }
  if (call.outletKind === 'chemist' && call.pob.length) {
    lines.push(
      `POB ${call.pob
        .map((p) => {
          const qty = `${sku(p.productId)} × ${p.quantity}`;
          return p.value == null ? qty : `${qty} · ${formatINR(p.value)}`;
        })
        .join(', ')}`,
    );
  }
  if (call.remarks) lines.push(call.remarks);
  return lines;
}

/** One person's report for the day, plus the product names on its calls. */
export async function loadTeamDayCalls(userId: string, date: string) {
  const page = await apiFetch<{ items: Dcr[] }>('/v1/dcrs', {
    query: { userId, from: date, to: date, limit: 20 },
  });
  const calls = callsForDay(page.items ?? [], date);
  const ids = [
    ...new Set(
      calls.flatMap((c) => [
        ...c.call.productsDetailed.map((p) => p.productId),
        ...c.call.samples.map((p) => p.productId),
        ...c.call.pob.map((p) => p.productId),
      ]),
    ),
  ];
  const names = new Map<string, ProductName>();
  for (let i = 0; i < ids.length; i += 100) {
    const slice = ids.slice(i, i + 100);
    const products = await apiFetch<{ products: ProductName[] }>('/v1/dcrs/products', {
      query: { ids: slice.join(',') },
    });
    for (const row of products.products ?? []) names.set(row.id, row);
  }
  const live = (page.items ?? [])
    .filter((d) => d.date.slice(0, 10) === date.slice(0, 10) && d.status !== 'rejected')
    .sort(
      (a, b) =>
        REPORT_RANK[a.status] - REPORT_RANK[b.status] || b.updatedAt.localeCompare(a.updatedAt),
    );
  return { calls, names, remarks: live[0]?.remarks ?? null };
}

/**
 * Team field for managers: attendance + check-ins of the reporting line for one day.
 * Pass `selfUserId` to drop the caller's own row — this screen is about the team, not self.
 */
export function useTeamFieldDay(date: string, selfUserId?: string) {
  const attendanceQ = useQuery({
    queryKey: ['team-field', 'attendance', date],
    queryFn: () => listAttendanceDays(date, date),
  });
  const checkInsQ = useQuery({
    queryKey: ['team-field', 'check-ins', date],
    queryFn: () => listCheckInsInRange(date, date),
  });

  const days = (attendanceQ.data ?? []).filter((d) => d.userId !== selfUserId);
  const checkIns = (checkInsQ.data ?? []).filter((c) => c.userId !== selfUserId);
  const sortedDays = [...days].sort((a, b) => a.userName.localeCompare(b.userName));

  const namesQ = useQuery({
    queryKey: ['team-field', 'outlet-names', date, checkIns.map((c) => c.id).join(',')],
    queryFn: () => loadOutletNames(checkIns),
    enabled: checkIns.length > 0,
  });

  const summary = sortedDays.reduce(
    (acc, d) => {
      const chip = punchChip(d);
      acc[chip] += 1;
      return acc;
    },
    { in: 0, out: 0, absent: 0, incomplete: 0 } as Record<PunchChip, number>,
  );

  return {
    days: sortedDays,
    checkIns,
    outletNames: namesQ.data ?? new Map<string, string>(),
    summary,
    isPending: attendanceQ.isPending || checkInsQ.isPending,
    isError: attendanceQ.isError || checkInsQ.isError,
    error: attendanceQ.error ?? checkInsQ.error,
    refetch: () => Promise.all([attendanceQ.refetch(), checkInsQ.refetch(), namesQ.refetch()]),
  };
}
