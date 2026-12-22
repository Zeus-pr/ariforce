/**
 * POB desk. One month, and a date field that opens a calendar.
 * Each row is one product at one chemist, with quantity and price.
 */
import { Redirect, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { PullToRefresh } from '@/components/refresh';
import { ScrollView } from '@/components/scroll';
import { SkeletonList } from '@/components/skeleton';
import { useBottomSpace } from '@/components/floating-tab-bar';
import { useAuth } from '@/lib/auth-context';
import { todayIST } from '@/lib/dcr/dates';
import { formatINR } from '@/lib/money';
import { monthKey, monthTitle } from '@/lib/perf';
import { pobMessage, usePobMonth, type PobLine } from '@/lib/pob';
import { isSalesRole } from '@/lib/roles';
import { colors, layout, radius, spacing, touch } from '@/theme';

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

/** Sales ladder only — same gate as DCR (POB lives on chemist calls). */
export default function PobScreen() {
  const { user } = useAuth();
  if (!isSalesRole(user?.roles ?? [])) return <Redirect href="/" />;
  return <PobDesk />;
}

function PobDesk() {
  const bottom = useBottomSpace();
  const today = todayIST();
  const nowMonth = today.slice(0, 7);
  const [month, setMonth] = useState(nowMonth);
  const [day, setDay] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const monthQ = usePobMonth(month);
  const items = monthQ.data?.items ?? [];
  const activeDay = day?.startsWith(month) ? day : null;
  const shown = useMemo(() => {
    const rows = activeDay ? items.filter((line) => line.date === activeDay) : items;
    return [...rows].sort(
      (a, b) => a.date.localeCompare(b.date) || a.productName.localeCompare(b.productName),
    );
  }, [activeDay, items]);
  const orderDays = useMemo(() => new Set(items.map((line) => line.date)), [items]);
  const people = monthQ.data?.byPerson ?? [];
  const dayValue = shown.reduce((sum, line) => sum + (line.value ?? 0), 0);
  const total = activeDay ? dayValue : (monthQ.data?.totals.value ?? 0);
  const lineCount = activeDay ? shown.length : (monthQ.data?.totals.lines ?? shown.length);
  const bookers = activeDay
    ? [...new Set(shown.map((line) => line.userName))]
    : people.map((person) => person.name);
  const who = monthQ.isPending
    ? '…'
    : `${bookers.length === 1 ? bookers[0] : `${bookers.length} people`} · ${lineCount} line${lineCount === 1 ? '' : 's'}`;
  const atCurrent = month >= nowMonth;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'POB', contentStyle: { backgroundColor: colors.surface } }} />
      <PullToRefresh onRefresh={() => monthQ.refetch()}>
        <ScrollView
          style={styles.screen}
          contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        >
          <View style={styles.monthBar}>
            <PressableScale
              onPress={() => {
                setMonth(monthKey(-1, month));
                setDay(null);
              }}
              accessibilityLabel="Previous month"
              style={styles.monthBtn}
            >
              <Icon name="chevron-left" size={22} color={colors.ink} />
            </PressableScale>
            <AppText variant="section" style={styles.monthTitle}>
              {monthTitle(month)}
            </AppText>
            <PressableScale
              onPress={() => {
                if (atCurrent) return;
                setMonth(monthKey(1, month));
                setDay(null);
              }}
              disabled={atCurrent}
              accessibilityLabel="Next month"
              style={styles.monthBtn}
            >
              <Icon
                name="chevron-right"
                size={22}
                color={atCurrent ? colors.borderStrong : colors.ink}
              />
            </PressableScale>
          </View>

          <PressableScale
            onPress={() => setOpen(true)}
            accessibilityLabel={activeDay ? shortDay(activeDay) : 'Whole month'}
            accessibilityState={{ expanded: open }}
            style={[styles.dateField, open && styles.dateFieldOpen]}
          >
            <Icon name="calendar-month-outline" size={18} color={colors.tealDeep} />
            <AppText variant="label" style={styles.dateLabel}>
              {activeDay ? shortDay(activeDay) : 'Whole month'}
            </AppText>
          </PressableScale>

          <View style={styles.hero}>
            <AppText variant="small">Orders booked</AppText>
            <AppText variant="title" style={styles.total} accessibilityRole="header">
              {monthQ.isPending ? '…' : formatINR(total)}
            </AppText>
            <AppText variant="small">{monthQ.isPending ? '…' : bookers.length ? who : ''}</AppText>
          </View>

          {monthQ.isPending ? (
            <SkeletonList count={4} />
          ) : monthQ.error ? (
            <AppText variant="bodyMuted">{pobMessage(monthQ.error)}</AppText>
          ) : !shown.length ? (
            <AppText variant="bodyMuted" style={styles.empty}>
              {activeDay ? 'No orders on this day.' : 'No orders this month.'}
            </AppText>
          ) : (
            <OrderList lines={shown} grouped={!activeDay} several={bookers.length > 1} />
          )}
        </ScrollView>
      </PullToRefresh>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <AppText variant="section" style={styles.sheetTitle}>
              {monthTitle(month)}
            </AppText>
            <PressableScale
              onPress={() => {
                setDay(null);
                setOpen(false);
              }}
              accessibilityLabel="Whole month"
              style={styles.whole}
            >
              <AppText variant="label" style={styles.dateLabel}>
                Whole month
              </AppText>
            </PressableScale>
            <View style={styles.week}>
              {WEEK.map((letter, i) => (
                <AppText key={`${letter}${i}`} variant="chip" style={styles.weekLetter}>
                  {letter}
                </AppText>
              ))}
            </View>
            <MonthDays
              month={month}
              today={today}
              selected={activeDay}
              orderDays={orderDays}
              onPick={(date) => {
                setDay(date);
                setOpen(false);
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function OrderList({
  lines,
  grouped,
  several,
}: {
  lines: PobLine[];
  grouped: boolean;
  several: boolean;
}) {
  let last = '';
  return (
    <View>
      {lines.map((line) => {
        const head = grouped && line.date !== last;
        if (head) last = line.date;
        const chemist =
          several && line.userName ? `${line.outletName} · ${line.userName}` : line.outletName;
        return (
          <View key={line.id}>
            {head ? (
              <AppText variant="small" style={styles.dayLabel}>
                {shortDay(line.date)}
              </AppText>
            ) : null}
            <View style={styles.row}>
              <AppText variant="label" numberOfLines={2} style={styles.product}>
                {line.productName}
              </AppText>
              <AppText variant="small" numberOfLines={2} style={styles.chemist}>
                {chemist}
              </AppText>
              <AppText variant="small">× {line.quantity}</AppText>
              <AppText variant="label" style={styles.price}>
                {formatINR(line.value ?? 0)}
              </AppText>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function MonthDays({
  month,
  today,
  selected,
  orderDays,
  onPick,
}: {
  month: string;
  today: string;
  selected: string | null;
  orderDays: Set<string>;
  onPick: (date: string) => void;
}) {
  const [year, monthNum] = month.split('-').map(Number) as [number, number];
  const start = new Date(Date.UTC(year, monthNum - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: start }, () => null),
    ...Array.from({ length: count }, (_, i) => i + 1),
  ];
  return (
    <View style={styles.grid}>
      {cells.map((day, i) => {
        if (!day) return <View key={`b${i}`} style={styles.cell} />;
        const date = `${month}-${String(day).padStart(2, '0')}`;
        const on = selected === date;
        const has = orderDays.has(date);
        return (
          <PressableScale
            key={date}
            onPress={() => onPick(date)}
            accessibilityLabel={shortDay(date)}
            accessibilityState={{ selected: on }}
            containerStyle={styles.cell}
            style={[
              styles.cellFace,
              has && styles.cellHas,
              date === today && styles.cellToday,
              on && styles.cellOn,
            ]}
          >
            <AppText
              variant="label"
              style={on ? styles.cellOnText : has ? styles.cellHasText : undefined}
            >
              {day}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

function shortDay(iso: string) {
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm },
  monthBar: { flexDirection: 'row', alignItems: 'center' },
  monthBtn: {
    width: touch.min,
    height: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthTitle: { flex: 1, textAlign: 'center' },
  dateField: {
    marginTop: spacing.sm,
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.separator,
    backgroundColor: colors.surface,
  },
  dateFieldOpen: { borderColor: colors.tealDeep },
  dateLabel: { color: colors.tealDeep },
  hero: { paddingTop: spacing.lg, paddingBottom: spacing.sm, gap: 2 },
  total: { color: colors.tealDeep },
  dayLabel: { marginTop: spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.separator,
  },
  product: { flex: 1.2 },
  chemist: { flex: 1 },
  price: { textAlign: 'right' },
  empty: { paddingTop: spacing.xl },
  scrim: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.scrim,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  sheetTitle: { textAlign: 'center', marginBottom: spacing.md },
  whole: {
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.tealWash,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  week: { flexDirection: 'row', marginBottom: spacing.xs },
  weekLetter: { flex: 1, textAlign: 'center', color: colors.muted },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.285%', height: 44, alignItems: 'center', justifyContent: 'center' },
  cellFace: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
  },
  cellHas: { backgroundColor: colors.tealWash },
  cellHasText: { color: colors.tealDeep },
  cellToday: { borderWidth: 1, borderColor: colors.tealDeep },
  cellOn: { backgroundColor: colors.tealDeep },
  cellOnText: { color: colors.onNavy },
});
