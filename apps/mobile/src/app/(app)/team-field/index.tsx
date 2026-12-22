import { Redirect, Stack, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { MonthCalendar } from '@/components/tp/month-calendar';
import { PullToRefresh } from '@/components/refresh';
import { AppText } from '@/components/app-text';
import { SearchBox } from '@/components/masters/search-box';
import { Card } from '@/components/card';
import { LoadError } from '@/components/load-error';
import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { List } from '@/components/scroll';
import { SkeletonList } from '@/components/skeleton';
import { useBottomSpace } from '@/components/floating-tab-bar';
import { useAuth } from '@/lib/auth-context';
import { dateLabel, todayIST } from '@/lib/dcr/dates';
import { addDays } from '@/lib/leave';
import { canViewTeamField } from '@/lib/roles';
import {
  checkInsForUser,
  punchChip,
  teamDayLine,
  teamFieldMessage,
  useTeamDcrFiled,
  useTeamFieldDay,
  visitCount,
  type PunchChip,
} from '@/lib/team-field';
import type { AttendanceDay } from '@ariforce/contracts';
import { colors, layout, radius, sizes, spacing, touch } from '@/theme';

/** ABM+ / director / system admin: who was in the field on one IST day. */
export default function TeamFieldScreen() {
  const { user } = useAuth();
  const roles = user?.roles ?? [];
  if (!canViewTeamField(roles)) return <Redirect href="/" />;
  return <TeamField />;
}

const FILTERS: { key: PunchChip; label: string }[] = [
  { key: 'in', label: 'On field' },
  { key: 'out', label: 'Day done' },
  { key: 'absent', label: 'Absent' },
  { key: 'incomplete', label: 'Incomplete' },
];

const FILTER_FILL: Record<PunchChip, string> = {
  in: colors.success,
  out: colors.tealDeep,
  absent: colors.danger,
  incomplete: colors.warn,
};

const PUNCH_WORD: Record<PunchChip, string> = {
  in: 'In',
  out: 'Out',
  absent: 'Absent',
  incomplete: 'Open',
};

function TeamField() {
  const { user } = useAuth();
  const router = useRouter();
  const bottom = useBottomSpace();
  const today = todayIST();
  const [date, setDate] = useState(today);
  const [filter, setFilter] = useState<PunchChip | null>(null);
  const [search, setSearch] = useState('');
  const [calOpen, setCalOpen] = useState(false);
  const [cal, setCal] = useState(() => {
    const [y, m] = today.split('-').map(Number);
    return { year: y!, monthIndex: m! - 1 };
  });
  const q = useTeamFieldDay(date, user?.id);
  const filedQ = useTeamDcrFiled(date);
  const reduce = useReduceMotion();
  const pending = q.isPending || filedQ.isPending;
  const failed = q.isError || filedQ.isError;
  const subtitle = useMemo(() => dateLabel(date), [date]);
  const needle = search.trim().toLowerCase();
  const shown = useMemo(() => {
    const base = filter ? q.days.filter((d) => punchChip(d) === filter) : q.days;
    if (!needle) return base;
    return base.filter((d) => d.userName.toLowerCase().includes(needle));
  }, [filter, needle, q.days]);
  const cells = useMemo(() => (shown.length % 2 === 1 ? [...shown, null] : shown), [shown]);

  function shift(delta: number) {
    const next = addDays(date, delta);
    if (next > today) return;
    setDate(next);
  }

  function openCalendar() {
    const [y, m] = date.split('-').map(Number);
    setCal({ year: y!, monthIndex: m! - 1 });
    setCalOpen(true);
  }

  function line(day: AttendanceDay) {
    const visits = q.isPending ? day.visits : visitCount(checkInsForUser(q.checkIns, day.userId));
    return teamDayLine(day, visits);
  }

  function open(day: AttendanceDay) {
    router.push({
      pathname: '/team-field/[userId]',
      params: { userId: day.userId, date, name: day.userName },
    });
  }

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title: 'Team field' }} />
      <PullToRefresh onRefresh={() => Promise.all([q.refetch(), filedQ.refetch()])}>
        <List
          style={styles.flex}
          data={pending || failed || !shown.length ? [] : cells}
          keyExtractor={(day) => day?.userId ?? 'pad'}
          numColumns={2}
          columnWrapperStyle={styles.columns}
          contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
          ListHeaderComponent={
            <View style={styles.header}>
              <Card style={styles.dateCard}>
                <View style={styles.dateRow}>
                  <PressableScale
                    onPress={() => shift(-1)}
                    hitSlop={8}
                    accessibilityLabel="Previous day"
                    scaleTo={0.92}
                    style={styles.dateBtn}
                    pressedStyle={styles.dateBtnPressed}
                  >
                    <Icon name="chevron-left" color={colors.ink} />
                  </PressableScale>
                  <PressableScale
                    onPress={openCalendar}
                    accessibilityRole="button"
                    accessibilityLabel={`Choose a date, ${subtitle}`}
                    style={styles.dateCenter}
                    pressedStyle={styles.datePressed}
                  >
                    <AppText variant="label">{subtitle}</AppText>
                    <AppText variant="small">{date === today ? 'Today · IST' : 'IST'}</AppText>
                  </PressableScale>
                  <PressableScale
                    onPress={() => shift(1)}
                    disabled={date >= today}
                    hitSlop={8}
                    accessibilityLabel="Next day"
                    haptic={date < today}
                    scaleTo={0.92}
                    style={[styles.dateBtn, date >= today && styles.dateBtnDisabled]}
                    pressedStyle={date < today ? styles.dateBtnPressed : undefined}
                  >
                    <Icon name="chevron-right" color={date >= today ? colors.subtle : colors.ink} />
                  </PressableScale>
                </View>
              </Card>

              <SearchBox value={search} onChange={setSearch} placeholder="Search a person" />

              {!pending && !failed ? (
                <View style={styles.kpiRow}>
                  {FILTERS.map(({ key, label }) => (
                    <Kpi
                      key={key}
                      label={label}
                      value={q.summary[key]}
                      selected={filter === key}
                      fill={FILTER_FILL[key]}
                      onPress={() => setFilter((cur) => (cur === key ? null : key))}
                    />
                  ))}
                </View>
              ) : null}

              {pending ? (
                <SkeletonList count={4} />
              ) : failed ? (
                <LoadError
                  message={teamFieldMessage(q.error ?? filedQ.error)}
                  onRetry={() => void Promise.all([q.refetch(), filedQ.refetch()])}
                />
              ) : !q.days.length ? (
                <Card style={styles.pad}>
                  <AppText variant="bodyMuted">Nobody on your team for this day.</AppText>
                </Card>
              ) : !shown.length ? (
                <Card style={styles.pad}>
                  <AppText variant="bodyMuted">
                    {needle ? 'No one matches that name.' : 'No one in this group for this day.'}
                  </AppText>
                </Card>
              ) : null}
            </View>
          }
          renderItem={({ item: day }) =>
            day ? (
              <PersonBox
                day={day}
                detail={line(day)}
                filed={filedQ.data?.has(day.userId) ?? false}
                reduce={reduce}
                onPress={() => open(day)}
              />
            ) : (
              <View style={styles.cell} />
            )
          }
        />
      </PullToRefresh>
      <Modal
        visible={calOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCalOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setCalOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <MonthCalendar
              year={cal.year}
              monthIndex={cal.monthIndex}
              selected={date}
              pills={new Map()}
              isDayDisabled={(day) => day > today}
              onSelectMonth={(year, monthIndex) => setCal({ year, monthIndex })}
              onSelectDay={(next) => {
                if (next > today) return;
                setDate(next);
                setCalOpen(false);
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function Kpi({
  label,
  value,
  selected,
  fill,
  onPress,
}: {
  label: string;
  value: number;
  selected: boolean;
  fill: string;
  onPress: () => void;
}) {
  const ink = selected ? colors.onNavy : colors.ink;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}, ${value}${selected ? ', filter on' : ''}`}
      containerStyle={styles.kpiSlot}
      style={[styles.kpi, selected && { backgroundColor: fill, borderColor: 'transparent' }]}
      pressedStyle={selected ? undefined : styles.kpiPressed}
    >
      <AppText variant="count" style={{ color: ink }}>
        {value}
      </AppText>
      <AppText
        variant="small"
        numberOfLines={1}
        style={[styles.kpiLabel, { color: selected ? colors.onNavy : colors.muted }]}
      >
        {label}
      </AppText>
    </PressableScale>
  );
}

function PersonBox({
  day,
  detail,
  filed,
  reduce,
  onPress,
}: {
  day: AttendanceDay;
  detail: string;
  filed: boolean;
  reduce: boolean;
  onPress: () => void;
}) {
  const punch = punchChip(day);
  const word = PUNCH_WORD[punch];
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={`${day.userName}, ${detail}, ${word}, ${filed ? 'DCR submitted' : 'no DCR'}`}
      containerStyle={styles.cell}
      style={styles.person}
      pressedStyle={styles.personPressed}
    >
      <View style={styles.avatar}>
        <Icon name="account" size={22} color={colors.ink} />
      </View>
      <AppText variant="rowTitle" numberOfLines={2} style={styles.center}>
        {day.userName}
      </AppText>
      <AppText variant="small" numberOfLines={3} style={styles.center}>
        {detail}
      </AppText>
      <View style={styles.pills}>
        <View
          style={[
            styles.pill,
            punch === 'in'
              ? styles.pillLive
              : punch === 'incomplete'
                ? styles.pillMissing
                : styles.pillQuiet,
          ]}
        >
          {punch === 'in' ? <LiveDot reduce={reduce} /> : null}
          <AppText
            variant="chip"
            numberOfLines={1}
            style={{
              color:
                punch === 'in'
                  ? colors.success
                  : punch === 'incomplete'
                    ? colors.warn
                    : colors.muted,
            }}
          >
            {word}
          </AppText>
        </View>
        <View style={[styles.pill, filed ? styles.pillSent : styles.pillMissing]}>
          <AppText
            variant="chip"
            numberOfLines={1}
            style={{ color: filed ? colors.tealDeep : colors.warn }}
          >
            {filed ? 'DCR' : 'No DCR'}
          </AppText>
        </View>
      </View>
    </PressableScale>
  );
}

function LiveDot({ reduce }: { reduce: boolean }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.25, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reduce]);
  return <Animated.View style={[styles.dot, { opacity }]} />;
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (live) setReduce(value);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm },
  columns: { gap: spacing.sm },
  cell: { flexGrow: 1, flexBasis: 0, maxWidth: 220, marginBottom: spacing.sm },
  header: { gap: spacing.lg, marginBottom: spacing.md },
  pad: { padding: spacing.lg },
  dateCard: { padding: spacing.lg },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  dateBtn: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ground,
  },
  dateBtnPressed: { backgroundColor: colors.separator },
  dateBtnDisabled: { opacity: 0.45 },
  dateCenter: { alignItems: 'center', minWidth: 148, paddingVertical: spacing.xs },
  datePressed: { opacity: 0.6 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 42, 74, 0.4)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  kpiRow: { flexDirection: 'row', gap: spacing.sm },
  kpiSlot: { flex: 1 },
  kpi: {
    width: '100%',
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.separator,
  },
  kpiPressed: { backgroundColor: colors.ground },
  kpiLabel: { textAlign: 'center' },
  person: {
    flex: 1,
    aspectRatio: 1,
    minHeight: 168,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.separator,
  },
  personPressed: { backgroundColor: colors.ground },
  avatar: {
    width: sizes.avatar,
    height: sizes.avatar,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandNavyWash,
  },
  center: { textAlign: 'center' },
  pills: { flexDirection: 'row', gap: 6, width: '100%' },
  pill: {
    flex: 1,
    height: 26,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    overflow: 'hidden',
  },
  pillLive: { backgroundColor: colors.successWash },
  pillQuiet: { backgroundColor: colors.ground },
  pillSent: { backgroundColor: colors.tealWash },
  pillMissing: { backgroundColor: colors.warnWash },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
});
