import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { useAuth } from '@/lib/auth-context';
import { todayIST } from '@/lib/dcr/dates';
import { expenseReminder, prevYm, type ExpenseReminderStatus } from '@/lib/expense-deadline';
import { useMyClaims } from '@/lib/expenses';
import { useLeaveData } from '@/lib/leave';
import { isSalesRole, roleRank } from '@/lib/roles';
import { useMyTps } from '@/lib/tp/adapter';
import { companyHolidayDates, useCompanyHolidays } from '@/lib/tp/holidays';
import {
  exemptLeaveDates,
  monthEnd,
  monthView,
  nextYm,
  TP_REMINDER_GAP_MS,
  tpReminder,
  type MonthItem,
} from '@/lib/tp/month';
import { colors, radius, spacing } from '@/theme';

const tpKeyFor = (userId: string, month: string) => `ariforce.tp-reminder.${userId}.${month}`;
const expenseKeyFor = (userId: string, month: string) =>
  `ariforce.expense-reminder.${userId}.${month}`;

/** One card at a time. OK hides that reminder for eight hours. A sent plan or claim never appears. */
export function TpReminder() {
  const { user } = useAuth();
  const roles = user?.roles ?? [];
  const sales = isSalesRole(roles);
  const tps = useMyTps(sales ? user?.id : undefined);
  const claims = useMyClaims(sales ? user?.id : undefined);
  const leave = useLeaveData();
  const [tick, setTick] = useState(0);
  const [dismissed, setDismissed] = useState<Record<string, number | null>>({});
  const [loaded, setLoaded] = useState('');

  const today = todayIST();
  const next = nextYm(today.slice(0, 7));
  const holidayQ = useCompanyHolidays(Number(next.slice(0, 4)));
  const holidayDates = useMemo(
    () => companyHolidayDates(holidayQ.data?.items),
    [holidayQ.data?.items],
  );
  const owed = prevYm(today.slice(0, 7));
  const tpKey = user?.id ? tpKeyFor(user.id, next) : '';
  const expenseKey = user?.id ? expenseKeyFor(user.id, owed) : '';
  const keys = `${tpKey}|${expenseKey}`;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setTick((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const times = Object.values(dismissed).filter((n): n is number => n != null);
    if (!times.length) return;
    const wait = Math.min(...times.map((t) => t + TP_REMINDER_GAP_MS)) - Date.now();
    if (wait <= 0) return;
    const t = setTimeout(() => setTick((n) => n + 1), wait);
    return () => clearTimeout(t);
  }, [dismissed]);

  useEffect(() => {
    if (!tpKey) return;
    let cancel = false;
    Promise.all([
      SecureStore.getItemAsync(tpKey).catch(() => null),
      SecureStore.getItemAsync(expenseKey).catch(() => null),
    ]).then(([tpRaw, expenseRaw]) => {
      if (cancel) return;
      const at = (raw: string | null) => {
        const n = raw ? Number(raw) : NaN;
        return Number.isFinite(n) ? n : null;
      };
      setDismissed({ [tpKey]: at(tpRaw), [expenseKey]: at(expenseRaw) });
      setLoaded(keys);
    });
    return () => {
      cancel = true;
    };
  }, [tpKey, expenseKey, keys]);

  const offs = leave.data?.settings.weeklyOffDays ?? [0];
  const from = `${next}-01`;
  const to = monthEnd(next);
  const sent =
    !!tps.data &&
    monthView(
      tps.data as MonthItem[],
      from,
      to,
      exemptLeaveDates(leave.data?.requests, from, to, offs),
      offs,
      holidayDates,
    ).kind === 'sent';
  const claim = claims.data?.find((c) => c.month === owed);
  const expenseStatus: ExpenseReminderStatus | null = !claims.data
    ? null
    : claim
      ? claim.status
      : 'missing';
  const now = useMemo(() => new Date(), [tick]);
  const ready =
    sales &&
    !!tpKey &&
    loaded === keys &&
    !tps.isPending &&
    !claims.isPending &&
    !holidayQ.isPending;
  const notes = ready
    ? [
        tpReminder({
          today,
          now,
          rank: roleRank(roles),
          sent,
          lastDismissedAt: dismissed[tpKey] ?? null,
        }),
        expenseReminder({
          today,
          now,
          status: expenseStatus,
          lastDismissedAt: dismissed[expenseKey] ?? null,
        }),
      ]
        .map((note, i) => (note ? { ...note, key: i === 0 ? tpKey : expenseKey } : null))
        .filter((note): note is { title: string; body: string; key: string } => !!note)
    : [];
  const message = notes[0] ?? null;

  const ok = useCallback(() => {
    if (!message) return;
    const at = Date.now();
    setDismissed((prev) => ({ ...prev, [message.key]: at }));
    void SecureStore.setItemAsync(message.key, String(at)).catch(() => undefined);
  }, [message]);

  if (!message) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={ok} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={ok}>
        <Pressable style={styles.card} onPress={() => {}}>
          <AppText variant="headline">{message.title}</AppText>
          <AppText variant="body">{message.body}</AppText>
          <Button label="OK" onPress={ok} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 42, 74, 0.4)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.md,
  },
});
