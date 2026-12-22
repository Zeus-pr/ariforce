import { useQuery } from '@tanstack/react-query';
import type { Dcr } from '@ariforce/contracts';
import { apiFetch } from './api';
import type { UnlockRequest } from './dcr/adapter';
import { dateLabel, todayIST } from './dcr/dates';
import { monthLabel, type ClaimSummary } from './expenses';
import { addDays, rangeLabel as leaveRange, type LeaveReq } from './leave';
import { allTpItems, rangeLabel } from './tp/adapter';

export type HistoryKind = 'DCR' | 'Tour plan' | 'Leave' | 'Expense' | 'Unlock';
export type HistoryStatus = 'approved' | 'rejected' | 'paid';

export type HistoryItem = {
  id: string;
  kind: HistoryKind;
  userId: string;
  who: string;
  summary: string;
  status: HistoryStatus;
  when: string;
  href: {
    pathname: '/approvals/dcr/[id]' | '/approvals/tp/[id]' | '/expenses/[id]';
    params: Record<string, string>;
  } | null;
};

type Page<T> = { items: T[]; nextCursor?: string | null };

async function pages<T>(
  path: string,
  query: Record<string, string | number | undefined>,
  signal: AbortSignal,
) {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < 20; n++) {
    const page = await apiFetch<Page<T>>(path, {
      signal,
      query: { ...query, limit: 100, ...(cursor ? { cursor } : {}) },
    });
    items.push(...(page.items ?? []));
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return items;
}

function overlaps(from: string, to: string, start: string, end: string) {
  return start.slice(0, 10) <= to && end.slice(0, 10) >= from;
}

function nextName(row: object) {
  const name = (row as { currentApprover?: { name?: string | null } | null }).currentApprover?.name;
  const trimmed = name?.trim();
  return trimmed ? trimmed : null;
}

function waitingFor(step: number | null | undefined, name?: string | null) {
  if (name) return `Waiting for ${name}`;
  if ((step ?? 1) > 1) return `Waiting for level ${step}`;
  return 'Waiting for the next approval';
}

function expenseMoved(c: ClaimSummary) {
  if ((c.approvalStep ?? 1) > 1) return true;
  return (c.approvalTrail ?? []).some((level) => level.status === 'approved');
}

/** Approved and rejected items a manager can still open, for a from–to range. */
export function useApprovalHistory(
  myId: string | undefined,
  from: string,
  to: string,
  unlocks: boolean,
  manager: boolean,
) {
  return useQuery({
    queryKey: ['approvals', 'history', myId, from, to, unlocks, manager],
    enabled: !!myId && from <= to,
    queryFn: async ({ signal }) => {
      const dcrs = !manager
        ? []
        : (
            await Promise.all(
              (['approved', 'rejected'] as const).map((status) =>
                pages<Dcr>('/v1/dcrs', { status, from, to, sort: '-date' }, signal),
              ),
            )
          )
            .flat()
            .filter((d) => d.userId !== myId);

      const tps = !manager
        ? []
        : (
            await Promise.all(
              (['approved', 'rejected'] as const).map((status) => allTpItems(signal, { status })),
            )
          )
            .flat()
            .filter((t) => t.userId !== myId && overlaps(from, to, t.from, t.to));

      const leave = !manager
        ? []
        : (
            await Promise.all(
              (['approved', 'rejected', 'pending'] as const).map((status) =>
                apiFetch<{ items: LeaveReq[] }>('/v1/leave/requests', {
                  signal,
                  query: { status, mine: 'false', from, to },
                }).then((r) => r.items),
              ),
            )
          )
            .flat()
            .filter(
              (l) => l.userId !== myId && (l.status !== 'pending' || (l.approvalStep ?? 1) > 1),
            );

      const expenses = !manager
        ? []
        : (
            await Promise.all(
              (['approved', 'rejected', 'paid', 'submitted'] as const).map((status) =>
                pages<ClaimSummary>('/v1/expense-claims', { status }, signal),
              ),
            )
          )
            .flat()
            .filter(
              (c) =>
                c.userId !== myId &&
                c.month.slice(0, 7) >= from.slice(0, 7) &&
                c.month.slice(0, 7) <= to.slice(0, 7) &&
                (c.status !== 'submitted' || expenseMoved(c)),
            );

      const unlockRows = unlocks
        ? (
            await Promise.all(
              (['approved', 'rejected'] as const).flatMap((status) =>
                (['dcr_unlock', 'stock_statement_unlock'] as const).map((subjectType) =>
                  pages<UnlockRequest>('/v1/approvals', { status, subjectType, from, to }, signal),
                ),
              ),
            )
          )
            .flat()
            .filter((a) => a.requestedBy !== myId)
        : [];

      const rows: HistoryItem[] = [
        ...dcrs.map((d) => ({
          id: `dcr:${d.id}`,
          kind: 'DCR' as const,
          userId: d.userId,
          who: '',
          summary: `${dateLabel(d.date)} · ${d.callCount ?? d.calls?.length ?? 0} calls`,
          status: (d.status === 'rejected' ? 'rejected' : 'approved') as HistoryStatus,
          when: d.updatedAt,
          href: { pathname: '/approvals/dcr/[id]' as const, params: { id: d.id } },
        })),
        ...tps.map((t) => ({
          id: `tp:${t.id}`,
          kind: 'Tour plan' as const,
          userId: t.userId,
          who: t.userName,
          summary: rangeLabel(t.from, t.to),
          status: (t.status === 'rejected' ? 'rejected' : 'approved') as HistoryStatus,
          when: t.decidedAt ?? t.updatedAt,
          href: { pathname: '/approvals/tp/[id]' as const, params: { id: t.id } },
        })),
        ...leave.map((l) => {
          const waiting = l.status === 'pending' ? waitingFor(l.approvalStep, nextName(l)) : null;
          return {
            id: `leave:${l.id}`,
            kind: 'Leave' as const,
            userId: l.userId,
            who: l.userName,
            summary: waiting
              ? `${l.typeName} · ${leaveRange(l)} · ${waiting}`
              : `${l.typeName} · ${leaveRange(l)}`,
            status: (l.status === 'rejected' ? 'rejected' : 'approved') as HistoryStatus,
            when: l.decidedAt ?? l.createdAt,
            href: null,
          };
        }),
        ...expenses.map((c) => {
          const waiting =
            c.status === 'submitted' ? waitingFor(c.approvalStep, c.currentApprover?.name) : null;
          return {
            id: `exp:${c.id}`,
            kind: 'Expense' as const,
            userId: c.userId,
            who: c.userName,
            summary: waiting ? `${monthLabel(c.month)} · ${waiting}` : `${monthLabel(c.month)}`,
            status: (c.status === 'rejected'
              ? 'rejected'
              : c.status === 'paid'
                ? 'paid'
                : 'approved') as HistoryStatus,
            when: c.decidedAt ?? c.paidAt ?? c.submittedAt ?? c.month,
            href: { pathname: '/expenses/[id]' as const, params: { id: c.id } },
          };
        }),
        ...unlockRows.map((a) => ({
          id: `unlock:${a.id}`,
          kind: 'Unlock' as const,
          userId: a.requestedBy,
          who: a.requestedByName,
          summary: a.summary,
          status: (a.status === 'rejected' ? 'rejected' : 'approved') as HistoryStatus,
          when: a.createdAt,
          href:
            a.subjectType === 'stock_statement_unlock'
              ? null
              : {
                  pathname: '/approvals/dcr/[id]' as const,
                  params: { id: a.subjectId, name: a.requestedByName },
                },
        })),
      ];
      rows.sort((a, b) => b.when.localeCompare(a.when));
      return rows;
    },
  });
}

/** Today, then optional future days, then the previous 180 days. */
export function historyDateOptions(today = todayIST(), futureDays = 0) {
  const out: { value: string; label: string }[] = [];
  for (let i = 0; i <= futureDays; i++) {
    const value = addDays(today, i);
    out.push({ value, label: dateLabel(value) });
  }
  for (let i = 1; i <= 180; i++) {
    const value = addDays(today, -i);
    out.push({ value, label: dateLabel(value) });
  }
  return out;
}
