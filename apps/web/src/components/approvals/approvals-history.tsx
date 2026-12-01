'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Approval } from '@ariforce/contracts';
import { Input } from '@ariforce/ui/components/input';
import { Skeleton } from '@ariforce/ui/components/skeleton';
import { todayIST } from '@/components/attendance/format';
import { useRole } from '@/components/shell/role-context';
import { api, apiReady } from '@/lib/api';
import { failureMessage } from '@/lib/dcr/errors';
import type { TpItem } from '@/lib/tour-plans/items';
import { ApprovalLine } from './approval-line';
import { InboxRow } from './inbox-row';
import { TourPlanReview } from './tour-plan-review';

function monthStart(today: string) {
  return `${today.slice(0, 7)}-01`;
}

function decidedByMe(approval: Approval, userId: string) {
  if (approval.decidedBy === userId) return true;
  return (approval.trail ?? []).some((level) => level.decidedBy?.id === userId);
}

function deciderName(approval: Approval) {
  const named = [...(approval.trail ?? [])].reverse().find((level) => level.decidedBy?.name)
    ?.decidedBy?.name;
  return named || null;
}

export function ApprovalsHistory() {
  const { role, user } = useRole();
  const director = role === 'director' || role === 'system_admin';
  const today = todayIST();
  const [from, setFrom] = useState(() => monthStart(today));
  const [to, setTo] = useState(today);
  const [search, setSearch] = useState('');
  const q = useQuery({
    queryKey: ['approvals-history', from, to, director, user.id],
    enabled: from <= to,
    queryFn: async () => {
      await apiReady();
      const load = async (status: 'approved' | 'rejected') => {
        const r = await api.GET('/v1/approvals', {
          params: {
            query: {
              scope: 'org',
              include: 'dcr,signup',
              status,
              from,
              to,
              limit: 100,
            },
          },
        });
        if (!r.data) throw new Error(failureMessage(r, 'Could not load approval history.'));
        return r.data.items as Approval[];
      };
      const plans = async (status: 'approved' | 'rejected') => {
        const r = await api.GET('/v1/tour-plans/items', {
          params: { query: { status, limit: 100 } },
        });
        if (!r.data || !('items' in r.data))
          throw new Error(failureMessage(r, 'Could not load tour plan history.'));
        return r.data.items as unknown as TpItem[];
      };
      const [approved, rejected, approvedPlans, rejectedPlans] = await Promise.all([
        load('approved'),
        load('rejected'),
        plans('approved'),
        plans('rejected'),
      ]);
      return {
        approvals: [...approved, ...rejected],
        plans: [...approvedPlans, ...rejectedPlans],
      };
    },
  });

  const needle = search.trim().toLowerCase();
  const rows = useMemo(() => {
    const approvals = (q.data?.approvals ?? []).filter((item) => {
      if (!director && !decidedByMe(item, user.id)) return false;
      const text =
        `${item.requestedByName} ${item.summary} ${deciderName(item) ?? ''}`.toLowerCase();
      return !needle || text.includes(needle);
    });
    const plans = (q.data?.plans ?? []).filter((item) => {
      if (item.from > to || item.to < from) return false;
      if (!director && item.decidedBy !== user.id) return false;
      const text = `${item.userName} ${item.from} ${item.to}`.toLowerCase();
      return !needle || text.includes(needle);
    });
    return { approvals, plans };
  }, [q.data, director, user.id, needle, from, to]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-2 sm:grid-cols-[1fr_10rem_10rem]">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search name or request"
          aria-label="Search history"
        />
        <Input
          type="date"
          aria-label="From"
          value={from}
          max={to}
          onChange={(event) => setFrom(event.target.value)}
        />
        <Input
          type="date"
          aria-label="To"
          value={to}
          min={from}
          max={today}
          onChange={(event) => setTo(event.target.value)}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        {director
          ? 'Everything that has been approved or rejected, and who decided it.'
          : 'What you have approved or rejected.'}
      </p>
      {from > to ? (
        <p className="text-sm text-destructive">From has to be on or before to.</p>
      ) : q.error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-danger-soft p-3 text-sm"
        >
          <span>{(q.error as Error).message}</span>
          <button type="button" className="shrink-0 underline" onClick={() => void q.refetch()}>
            Try again
          </button>
        </div>
      ) : !q.data ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : rows.approvals.length + rows.plans.length === 0 ? (
        <p className="rounded-lg border p-8 text-center text-sm text-muted-foreground">
          Nothing decided in this range.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {rows.plans.map((item) => (
            <InboxRow
              key={item.id}
              name={item.userName}
              badge="Tour plan"
              summary={`${item.from} to ${item.to}`}
              meta={`${item.status === 'approved' ? 'Approved' : 'Rejected'}${item.decidedAt ? ` · ${item.decidedAt.slice(0, 10)}` : ''}`}
              details={<TourPlanReview item={item} />}
            />
          ))}
          {rows.approvals.map((item) => (
            <ApprovalLine
              key={item.id}
              approval={item}
              decidable={false}
              meta={
                director
                  ? `${item.status === 'approved' ? 'Approved' : 'Rejected'}${deciderName(item) ? ` by ${deciderName(item)}` : ''}`
                  : item.status === 'approved'
                    ? 'Approved by you'
                    : 'Rejected by you'
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}
