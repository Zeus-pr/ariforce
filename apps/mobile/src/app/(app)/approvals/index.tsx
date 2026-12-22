import { Redirect, Stack, useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ApprovalInboxCard } from '@/components/approvals/inbox-card';
import { PullToRefresh } from '@/components/refresh';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { Icon } from '@/components/icon';
import { SelectSheet } from '@/components/masters/select-sheet';
import { KeyboardAwareScrollView as ScrollView } from '@/components/scroll';
import { SkeletonList } from '@/components/skeleton';
import { useBottomSpace } from '@/components/floating-tab-bar';
import { useAuth } from '@/lib/auth-context';
import { LoadError } from '@/components/load-error';
import {
  decisionErrorMessage,
  reviewOf,
  useDecideApproval,
  useDecideDcr,
  useDecisions,
  useTeamNames,
  useTeamSubmitted,
  useUnlockQueue,
} from '@/lib/dcr/adapter';
import { dateLabel, savedLabel, todayIST } from '@/lib/dcr/dates';
import {
  historyDateOptions,
  useApprovalHistory,
  type HistoryItem,
  type HistoryKind,
} from '@/lib/approval-history';
import { saveMessage } from '@/lib/dcr/errors';
import { canDecideUnlocks, isApprover } from '@/lib/roles';
import {
  claimDcrRejected,
  expenseMessage,
  monthLabel,
  useClaimQueue,
  useDecideExpenseClaim,
} from '@/lib/expenses';
import { formatINR } from '@/lib/money';
import {
  daysLabel,
  leaveMessage,
  rangeLabel as leaveRange,
  useDecideLeave,
  useLeaveQueue,
} from '@/lib/leave';
import { rangeLabel, tpMessage, useDecideTp, useTpQueue } from '@/lib/tp/adapter';
import { colors, layout, radius, spacing } from '@/theme';

/** Manager review, plus DCR and stock-sheet unlocks for a director or system admin. */
export default function ApprovalsScreen() {
  const { user } = useAuth();
  const roles = user?.roles ?? [];
  const manager = isApprover(roles);
  const unlocks = canDecideUnlocks(roles);
  if (!manager && !unlocks) return <Redirect href="/" />;
  return <Approvals myId={user?.id} manager={manager} unlocks={unlocks} />;
}

function Queue({
  title,
  detail,
  open,
  onPress,
  children,
}: {
  title: string;
  detail: string;
  open: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <View style={styles.queue}>
      <Card>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          style={styles.queueHead}
        >
          <View style={styles.queueCopy}>
            <AppText variant="label">{title}</AppText>
            <AppText variant="small">{detail}</AppText>
          </View>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.subtle} />
        </Pressable>
      </Card>
      {open ? children : null}
    </View>
  );
}

function EmptyCard({ message }: { message: string }) {
  return (
    <Card style={styles.pad}>
      <AppText variant="bodyMuted">{message}</AppText>
    </Card>
  );
}

function Approvals({
  myId,
  manager,
  unlocks,
}: {
  myId?: string;
  manager: boolean;
  unlocks: boolean;
}) {
  const router = useRouter();
  const bottom = useBottomSpace();
  const teamQ = useTeamSubmitted(manager ? myId : undefined);
  const decisionsQ = useDecisions();
  const namesQ = useTeamNames(manager);
  const unlockQ = useUnlockQueue(unlocks);
  const leaveQ = useLeaveQueue(myId, true);
  const expQ = useClaimQueue(myId, true);
  const tpQ = useTpQueue(myId, true);
  const decideLeave = useDecideLeave();
  const decideDcr = useDecideDcr();
  const decideTp = useDecideTp();
  const decideExpense = useDecideExpenseClaim();
  const decideUnlock = useDecideApproval();
  const [deciding, setDeciding] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const toReview = useMemo(
    () => (teamQ.data ?? []).filter((d) => reviewOf(d, decisionsQ.data).status === 'submitted'),
    [teamQ.data, decisionsQ.data],
  );
  const name = (id: string) => namesQ.data?.get(id) ?? 'Team member';

  const refresh = () =>
    Promise.all([
      teamQ.refetch(),
      decisionsQ.refetch(),
      tpQ.refetch(),
      leaveQ.refetch(),
      expQ.refetch(),
      unlocks ? unlockQ.refetch() : null,
      historyQ.refetch(),
    ]);

  const decideKey = (kind: string, id: string) => `${kind}:${id}`;
  const [open, setOpen] = useState<string | null>(null);
  const today = todayIST();
  const [from, setFrom] = useState(() => `${todayIST().slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [pick, setPick] = useState<'from' | 'to' | null>(null);
  const [historyKind, setHistoryKind] = useState<HistoryKind | null>(null);
  const historyQ = useApprovalHistory(myId, from, to, unlocks, manager);
  const fromDates = useMemo(() => historyDateOptions(today), [today]);
  const toDates = useMemo(() => historyDateOptions(today, 90), [today]);
  const historyRows = useMemo(
    () => (historyQ.data ?? []).filter((item) => !historyKind || item.kind === historyKind),
    [historyQ.data, historyKind],
  );
  const toggle = (id: string) => setOpen((cur) => (cur === id ? null : id));
  const openHistory = (item: HistoryItem) => {
    const href = item.href;
    if (!href) return;
    const id = href.params.id ?? '';
    const who = item.who || name(item.userId);
    if (href.pathname === '/expenses/[id]') {
      router.push({ pathname: '/expenses/[id]', params: { id } });
    } else if (href.pathname === '/approvals/tp/[id]') {
      router.push({ pathname: '/approvals/tp/[id]', params: { id } });
    } else {
      router.push({ pathname: '/approvals/dcr/[id]', params: { id, name: who } });
    }
  };
  const waiting = (pending: boolean, n: number) =>
    pending ? 'Loading…' : n === 0 ? 'Nothing waiting' : `${n} waiting`;

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title: 'Approvals' }} />
      <PullToRefresh onRefresh={refresh}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        >
          {manager ? (
            <>
              <Queue
                title="DCRs"
                detail={waiting(teamQ.isPending, toReview.length)}
                open={open === 'dcr'}
                onPress={() => toggle('dcr')}
              >
                {teamQ.isPending ? (
                  <SkeletonList count={3} />
                ) : teamQ.isError ? (
                  <LoadError
                    message={saveMessage(teamQ.error)}
                    onRetry={() => void teamQ.refetch()}
                  />
                ) : !toReview.length ? (
                  <EmptyCard message="Nothing to review. Submitted DCRs from your team show here." />
                ) : (
                  toReview.map((d, i) => {
                    const rep = name(d.userId);
                    const n = d.callCount ?? d.calls?.length ?? 0;
                    const submitted = d.submittedAt
                      ? ` · Submitted ${savedLabel(d.submittedAt)}`
                      : '';
                    const what = `${rep}'s DCR for ${dateLabel(d.date)}`;
                    const key = decideKey('dcr', d.id);
                    return (
                      <ApprovalInboxCard
                        key={d.id}
                        index={i}
                        icon="clipboard-text-outline"
                        tone="teal"
                        who={rep}
                        typeLabel="DCR"
                        typeTone="teal"
                        summary={`${dateLabel(d.date)} · ${n} call${n === 1 ? '' : 's'}${submitted}`}
                        what={what}
                        busy={deciding === key}
                        error={errors[key]}
                        onDetails={() =>
                          router.push({
                            pathname: '/approvals/dcr/[id]',
                            params: { id: d.id, name: rep },
                          })
                        }
                        onDecide={(decision, reason) => {
                          setDeciding(key);
                          setErrors((x) => {
                            const next = { ...x };
                            delete next[key];
                            return next;
                          });
                          decideDcr.mutate(
                            { id: d.id, decision, reason },
                            {
                              onSettled: () => setDeciding(null),
                              onError: (e) =>
                                setErrors((x) => ({ ...x, [key]: decisionErrorMessage(e) })),
                            },
                          );
                        }}
                      />
                    );
                  })
                )}
              </Queue>

              <Queue
                title="Tour plans"
                detail={waiting(tpQ.isPending, tpQ.data?.length ?? 0)}
                open={open === 'tp'}
                onPress={() => toggle('tp')}
              >
                {tpQ.isPending ? (
                  <SkeletonList count={2} />
                ) : tpQ.isError ? (
                  <LoadError message={saveMessage(tpQ.error)} onRetry={() => void tpQ.refetch()} />
                ) : !tpQ.data?.length ? (
                  <EmptyCard message="No tour plans waiting for you." />
                ) : (
                  tpQ.data.map((t, i) => {
                    const who = t.userName || name(t.userId);
                    const what = `${who}'s tour plan for ${rangeLabel(t.from, t.to)}`;
                    const key = decideKey('tp', t.id);
                    return (
                      <ApprovalInboxCard
                        key={t.id}
                        index={i}
                        icon="calendar-month-outline"
                        tone="blue"
                        who={who}
                        typeLabel="Tour plan"
                        typeTone="blue"
                        summary={
                          t.submittedAt
                            ? `${rangeLabel(t.from, t.to)} · Sent ${savedLabel(t.submittedAt)}`
                            : `${rangeLabel(t.from, t.to)} · Sent for approval`
                        }
                        what={what}
                        busy={deciding === key}
                        error={errors[key]}
                        onDetails={() =>
                          router.push({ pathname: '/approvals/tp/[id]', params: { id: t.id } })
                        }
                        onDecide={(decision, reason) => {
                          setDeciding(key);
                          setErrors((x) => {
                            const next = { ...x };
                            delete next[key];
                            return next;
                          });
                          decideTp.mutate(
                            { id: t.id, decision, reason },
                            {
                              onSettled: () => setDeciding(null),
                              onError: (e) => setErrors((x) => ({ ...x, [key]: tpMessage(e) })),
                            },
                          );
                        }}
                      />
                    );
                  })
                )}
              </Queue>

              <Queue
                title="Leave"
                detail={waiting(leaveQ.isPending, leaveQ.data?.length ?? 0)}
                open={open === 'leave'}
                onPress={() => toggle('leave')}
              >
                {leaveQ.isPending ? (
                  <SkeletonList count={2} />
                ) : leaveQ.isError ? (
                  <LoadError
                    message={leaveMessage(leaveQ.error)}
                    onRetry={() => void leaveQ.refetch()}
                  />
                ) : !leaveQ.data?.length ? (
                  <EmptyCard message="No leave requests waiting for you." />
                ) : (
                  leaveQ.data.map((l, i) => {
                    const what = `${l.userName}'s ${l.typeName} (${leaveRange(l)})`;
                    const key = decideKey('leave', l.id);
                    return (
                      <ApprovalInboxCard
                        key={l.id}
                        index={i}
                        icon="calendar-clock-outline"
                        tone="green"
                        who={l.userName}
                        typeLabel="Leave"
                        typeTone="green"
                        summary={`${l.typeName} · ${leaveRange(l)} · ${daysLabel(l.days)}`}
                        expandOnDetails={
                          <AppText variant="bodyMuted">
                            {l.reason ? `Reason: ${l.reason}` : 'No reason provided.'}
                          </AppText>
                        }
                        what={what}
                        busy={deciding === key}
                        error={errors[key]}
                        onDecide={(decision, reason) => {
                          setDeciding(key);
                          setErrors((x) => {
                            const next = { ...x };
                            delete next[key];
                            return next;
                          });
                          decideLeave.mutate(
                            { id: l.id, decision, comment: reason ?? undefined },
                            {
                              onSettled: () => setDeciding(null),
                              onError: (e) => setErrors((x) => ({ ...x, [key]: leaveMessage(e) })),
                            },
                          );
                        }}
                      />
                    );
                  })
                )}
              </Queue>

              <Queue
                title="Expenses"
                detail={waiting(expQ.isPending, expQ.data?.length ?? 0)}
                open={open === 'exp'}
                onPress={() => toggle('exp')}
              >
                {expQ.isPending ? (
                  <SkeletonList count={2} />
                ) : expQ.isError ? (
                  <LoadError
                    message={expenseMessage(expQ.error)}
                    onRetry={() => void expQ.refetch()}
                  />
                ) : !expQ.data?.length ? (
                  <EmptyCard message="No expense claims waiting for you." />
                ) : (
                  expQ.data.map((c, i) => {
                    const dcrBlocked = claimDcrRejected(c, () => false);
                    const what = `${c.userName}'s expense claim for ${monthLabel(c.month)}`;
                    const key = decideKey('exp', c.id);
                    return (
                      <ApprovalInboxCard
                        key={c.id}
                        index={i}
                        icon="receipt"
                        tone="orange"
                        who={c.userName}
                        typeLabel="Expense"
                        typeTone="orange"
                        summary={`${monthLabel(c.month)} · ${formatINR(c.total)} · Level ${c.approvalStep ?? 1} of ${c.totalLevels ?? 1}`}
                        meta={dcrBlocked ? <Chip label="DCR rejected" tone="red" /> : undefined}
                        what={what}
                        busy={deciding === key}
                        error={errors[key]}
                        approveBlocked={
                          dcrBlocked ? 'Fix rejected DCR days on the claim before approving.' : null
                        }
                        onDetails={() =>
                          router.push({ pathname: '/expenses/[id]', params: { id: c.id } })
                        }
                        onDecide={(decision, reason) => {
                          setDeciding(key);
                          setErrors((x) => {
                            const next = { ...x };
                            delete next[key];
                            return next;
                          });
                          decideExpense.mutate(
                            { id: c.id, decision, comment: reason ?? undefined },
                            {
                              onSettled: () => setDeciding(null),
                              onError: (e) =>
                                setErrors((x) => ({ ...x, [key]: expenseMessage(e) })),
                            },
                          );
                        }}
                      />
                    );
                  })
                )}
              </Queue>
            </>
          ) : null}

          {unlocks ? (
            <Queue
              title="Unlock requests"
              detail={waiting(unlockQ.isPending, unlockQ.data?.length ?? 0)}
              open={open === 'unlock'}
              onPress={() => toggle('unlock')}
            >
              {unlockQ.isPending ? (
                <SkeletonList count={2} />
              ) : unlockQ.isError ? (
                <LoadError
                  message={saveMessage(unlockQ.error)}
                  onRetry={() => void unlockQ.refetch()}
                />
              ) : !unlockQ.data?.length ? (
                <EmptyCard message="No pending unlock requests." />
              ) : (
                unlockQ.data.map((a, i) => {
                  const sheet = a.subjectType === 'stock_statement_unlock';
                  const what = sheet
                    ? `${a.requestedByName}'s stock sheet unlock`
                    : `${a.requestedByName}'s DCR unlock`;
                  const key = decideKey('unlock', a.id);
                  return (
                    <ApprovalInboxCard
                      key={a.id}
                      index={i}
                      icon="lock-open-variant-outline"
                      tone="navy"
                      who={a.requestedByName}
                      typeLabel={sheet ? 'Stock sheet' : 'DCR'}
                      typeTone="navy"
                      summary={a.summary}
                      meta={
                        <>
                          {a.comment ? (
                            <AppText variant="caption" numberOfLines={2}>
                              {a.comment}
                            </AppText>
                          ) : null}
                          <AppText variant="caption">Requested {savedLabel(a.createdAt)}</AppText>
                        </>
                      }
                      what={what}
                      busy={deciding === key}
                      error={errors[key]}
                      detailsLabel={sheet ? undefined : 'View DCR'}
                      onDetails={
                        sheet
                          ? undefined
                          : () =>
                              router.push({
                                pathname: '/approvals/dcr/[id]',
                                params: { id: a.subjectId, name: a.requestedByName },
                              })
                      }
                      onDecide={(decision, reason) => {
                        setDeciding(key);
                        setErrors((x) => {
                          const next = { ...x };
                          delete next[key];
                          return next;
                        });
                        decideUnlock.mutate(
                          { id: a.id, decision, comment: reason ?? undefined },
                          {
                            onSettled: () => setDeciding(null),
                            onError: (e) => setErrors((x) => ({ ...x, [key]: saveMessage(e) })),
                          },
                        );
                      }}
                    />
                  );
                })
              )}
            </Queue>
          ) : null}

          <View style={styles.history}>
            <AppText variant="label">History</AppText>
            <AppText variant="small">
              Approved, rejected, and items still waiting for the next person.
            </AppText>
            <View style={styles.pills}>
              {HISTORY_KINDS.map((kind) => {
                const on = historyKind === kind;
                return (
                  <Pressable
                    key={kind}
                    onPress={() => setHistoryKind(on ? null : kind)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={[styles.pill, on && styles.pillOn]}
                  >
                    <AppText variant="small" style={on ? styles.pillOnText : undefined}>
                      {kind}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.range}>
              <Pressable
                onPress={() => setPick('from')}
                accessibilityRole="button"
                accessibilityLabel={`From ${dateLabel(from)}`}
                style={styles.rangeBtn}
              >
                <AppText variant="small">From</AppText>
                <AppText variant="label">{dateLabel(from)}</AppText>
              </Pressable>
              <Pressable
                onPress={() => setPick('to')}
                accessibilityRole="button"
                accessibilityLabel={`To ${dateLabel(to)}`}
                style={styles.rangeBtn}
              >
                <AppText variant="small">To</AppText>
                <AppText variant="label">{dateLabel(to)}</AppText>
              </Pressable>
            </View>
            {from > to ? (
              <EmptyCard message="From is after To." />
            ) : historyQ.isPending ? (
              <SkeletonList count={3} />
            ) : historyQ.isError ? (
              <LoadError
                message={saveMessage(historyQ.error)}
                onRetry={() => void historyQ.refetch()}
              />
            ) : !historyRows.length ? (
              <EmptyCard
                message={
                  historyKind
                    ? `No ${historyKind.toLowerCase()} in this range.`
                    : 'Nothing approved or rejected in this range.'
                }
              />
            ) : (
              historyRows.map((item) => (
                <HistoryRow
                  key={item.id}
                  item={item}
                  who={item.who || name(item.userId)}
                  onPress={item.href ? () => openHistory(item) : undefined}
                />
              ))
            )}
          </View>
        </ScrollView>
      </PullToRefresh>
      <SelectSheet
        visible={pick != null}
        title={pick === 'from' ? 'From' : 'To'}
        options={pick === 'to' ? toDates : fromDates}
        value={pick === 'from' ? from : to}
        onPick={(v) => {
          if (!v) return;
          if (pick === 'from') {
            setFrom(v);
            if (v > to) setTo(v);
          } else {
            setTo(v);
            if (v < from) setFrom(v);
          }
        }}
        onClose={() => setPick(null)}
      />
    </View>
  );
}

const HISTORY_KINDS = [
  'DCR',
  'Tour plan',
  'Leave',
  'Expense',
] as const satisfies readonly HistoryKind[];

function HistoryRow({
  item,
  who,
  onPress,
}: {
  item: HistoryItem;
  who: string;
  onPress?: () => void;
}) {
  const tone = item.status === 'rejected' ? 'red' : 'green';
  const label =
    item.status === 'paid' ? 'Paid' : item.status === 'rejected' ? 'Rejected' : 'Approved';
  const body = (
    <>
      <View style={styles.historyCopy}>
        <AppText variant="label" numberOfLines={1}>
          {who}
        </AppText>
        <AppText variant="small" numberOfLines={2}>
          {item.kind} · {item.summary}
        </AppText>
      </View>
      <Chip label={label} tone={tone} />
      {onPress ? <Icon name="chevron-right" size={20} color={colors.subtle} /> : null}
    </>
  );
  if (!onPress) return <Card style={styles.historyRow}>{body}</Card>;
  return (
    <Card>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${who}, ${item.kind}, ${label}`}
        style={styles.historyRow}
      >
        {body}
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.lg, gap: spacing.md },
  queue: { gap: spacing.md },
  queueHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  queueCopy: { flex: 1, gap: 2 },
  pad: { padding: spacing.lg, gap: spacing.sm },
  history: { marginTop: spacing.xl, gap: spacing.sm },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  pillOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  pillOnText: { color: colors.onNavy },
  range: { flexDirection: 'row', gap: spacing.sm },
  rangeBtn: {
    flex: 1,
    gap: 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  historyCopy: { flex: 1, gap: 2 },
});
