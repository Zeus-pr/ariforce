/**
 * In-app notifications (#35), live API: GET /v1/notifications (newest first, cursor paged),
 * GET /v1/notifications/unread-count, POST /v1/notifications/:id/read, POST .../read-all.
 *
 * Gaps (CONTRACT flags; the app is ready for them, nothing is mocked): the API has no DCR
 * notifications (dcr.approved / dcr.rejected, entityType 'dcr'), no dcr_unlock.approved, no
 * tour plan ITEM types (entityType 'tour_plan_item'), and no "waiting for you" notifications to
 * approvers for DCR / TP / unlock requests. Unknown future types still list and open by
 * entityType / data.date when present.
 */
import type { Notification } from '@ariforce/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { apiFetch } from './api';

export const CONTRACT = {
  dcrNotifications: false,
  tpItemNotifications: false,
  approverNotifications: false,
} as const;

/** The live shape, widened for the types/entities Architect may add. */
export type Notif = Omit<Notification, 'type' | 'entityType'> & {
  type: Notification['type'] | (string & {});
  entityType: Notification['entityType'] | 'dcr' | 'tour_plan_item' | (string & {});
};

const key = ['notifications'] as const;

export function useNotifications() {
  return useInfiniteQuery({
    queryKey: [...key, 'list'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      apiFetch<{ items: Notif[]; nextCursor: string | null }>('/v1/notifications', {
        signal,
        query: { limit: 30, ...(pageParam ? { cursor: pageParam } : {}) },
      }),
    getNextPageParam: (p) => p.nextCursor,
  });
}

export function useUnreadCount(enabled = true) {
  return useQuery({
    queryKey: [...key, 'unread'],
    enabled,
    refetchInterval: 60_000,
    queryFn: ({ signal }) =>
      apiFetch<{ count: number }>('/v1/notifications/unread-count', { signal }).then(
        (r) => r.count,
      ),
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<Notif>(`/v1/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
  });
}

export function useMarkAllRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<{ updated: number }>('/v1/notifications/read-all', { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
  });
}

const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

const BIRTHDAY_LINE = /^(.+): (birthday|anniversary) (today|tomorrow|in \d+ days)$/;
const BIRTHDAY_MORE = /^\+(\d+) more$/;

export type BirthdayLine = { name: string; kind: 'birthday' | 'anniversary'; when: string };

/** Names from a birthday note body. At most six, soonest first. The rest is `more`. */
export function birthdayLines(body: string): { lines: BirthdayLine[]; more: number } {
  const parsed: BirthdayLine[] = [];
  let extra = 0;
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    const more = BIRTHDAY_MORE.exec(line);
    if (more) {
      extra = Number(more[1]);
      continue;
    }
    const hit = BIRTHDAY_LINE.exec(line);
    if (!hit) continue;
    parsed.push({
      name: hit[1]!,
      kind: hit[2] as BirthdayLine['kind'],
      when: hit[3]!,
    });
  }
  const rank = (when: string) =>
    when === 'today' ? 0 : when === 'tomorrow' ? 1 : Number(when.replace(/\D/g, '')) || 9;
  parsed.sort((a, b) => rank(a.when) - rank(b.when));
  const lines = parsed.slice(0, 6);
  return { lines, more: parsed.length - lines.length + extra };
}

/** The unread birthday or doctor-date note to put on the card. Today comes first. */
export function birthdayNote(items: readonly Notif[]): Notif | null {
  const open = items.filter(
    (n) => !n.readAt && (n.type === 'employee.birthday' || n.type === 'doctor.occasion'),
  );
  const rank = (body: string) => (body.includes(' today') ? 0 : body.includes(' tomorrow') ? 1 : 2);
  return (
    [...open].sort(
      (a, b) => rank(a.body) - rank(b.body) || b.createdAt.localeCompare(a.createdAt),
    )[0] ?? null
  );
}

/** Where a notification opens (existing app routes), or null when there is nothing to open. */
export function notificationHref(n: {
  type: string;
  entityType: string | null;
  entityId: string | null;
  data?: Record<string, unknown> | null;
}): Href | null {
  const id = n.entityId;
  const date = str(n.data?.date) ?? str(n.data?.dcrDate);
  switch (n.entityType) {
    case 'leave_request':
      return n.type === 'leave.submitted' ? '/approvals' : '/leave';
    case 'expense_claim':
      return id ? { pathname: '/expenses/[id]', params: { id } } : '/expenses';
    case 'tour_plan':
      return '/tour-plan';
    case 'tour_plan_item':
      return id ? { pathname: '/tour-plan/form', params: { id } } : '/tour-plan';
    case 'doctor':
      return id ? { pathname: '/masters/[kind]/[id]', params: { kind: 'doctors', id } } : null;
    case 'dcr':
      return id ? { pathname: '/dcr/form', params: { id } } : '/dcr';
    case 'approval_request':
      // dcr_unlock.*: open that day's DCR when the payload has the date, else the DCR list.
      if (n.type.startsWith('dcr_unlock'))
        return date ? { pathname: '/dcr/form', params: { date } } : '/dcr';
      return '/approvals';
    default:
      return null;
  }
}

/** Icon per notification family. */
export function notificationIcon(n: Notif) {
  const t = n.type;
  if (t.startsWith('leave')) return 'beach' as const;
  if (t.startsWith('expense')) return 'receipt' as const;
  if (t.startsWith('tour_plan')) return 'calendar-month-outline' as const;
  if (t === 'company.message') return 'bullhorn-outline' as const;
  if (t.startsWith('doctor')) return 'stethoscope' as const;
  if (t.startsWith('dcr')) return 'clipboard-text-outline' as const;
  return 'bell-outline' as const;
}
