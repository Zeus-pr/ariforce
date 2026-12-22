import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from './app-text';
import { LoadError } from './load-error';
import { Card } from './card';
import { MonthCalendar } from './tp/month-calendar';
import type { DayPill } from '@/lib/calendar-pills';
import { dateLabel, todayIST } from '@/lib/dcr/dates';
import { formatINR } from '@/lib/money';
import { useOutletActivity, type OutletVisit } from '@/lib/outlet-activity';
import type { OutletKind } from '@/lib/field';
import { colors, radius, spacing } from '@/theme';

function facts(v: OutletVisit) {
  const parts: string[] = [];
  if (v.samples > 0) parts.push(`${v.samples} ${v.samples === 1 ? 'sample' : 'samples'}`);
  if (v.pob != null) parts.push(`Order ${formatINR(v.pob)}`);
  if (v.rcpa > 0) parts.push(`${v.rcpa} RCPA`);
  return parts.join('  ·  ');
}

/** Real visit, sample, and order history for a doctor, chemist, or stockist. */
export function OutletActivity({ kind, outletId }: { kind: OutletKind; outletId: string }) {
  const q = useOutletActivity(kind, outletId);
  const [day, setDay] = useState(todayIST);
  const openedOn = useRef(todayIST());
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const rows = q.data;
    if (!rows?.length || day !== openedOn.current) return;
    if (rows.some((v) => v.date === day)) return;
    setDay(rows[0]!.date);
  }, [q.data, day]);
  const pills = useMemo(() => {
    const marks = new Map<string, DayPill[]>();
    for (const v of q.data ?? []) {
      const list = marks.get(v.date) ?? [];
      list.push({ date: v.date, label: 'Visit', status: 'approved', itemId: v.id });
      marks.set(v.date, list);
    }
    return marks;
  }, [q.data]);
  const [cal, setCal] = useState(() => {
    const [y, m] = todayIST().split('-').map(Number);
    return { year: y!, monthIndex: m! - 1 };
  });
  const visits = (q.data ?? []).filter((v) => v.date === day);

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <AppText variant="section">Visits</AppText>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Visits on ${dateLabel(day)}`}
          style={styles.date}
        >
          <AppText variant="label">{dateLabel(day)}</AppText>
        </Pressable>
      </View>
      {q.isPending ? (
        <Card style={styles.pad}>
          <AppText variant="bodyMuted">Loading visits…</AppText>
        </Card>
      ) : q.isError ? (
        <Card style={styles.pad}>
          <LoadError message="Could not load visits." onRetry={() => void q.refetch()} />
        </Card>
      ) : !visits.length ? (
        <Card style={styles.pad}>
          <AppText variant="bodyMuted">No visit on this day.</AppText>
        </Card>
      ) : (
        <Card>
          {visits.map((v, i) => {
            const line = facts(v);
            return (
              <View key={v.id} style={[styles.row, i < visits.length - 1 && styles.divider]}>
                <AppText variant="label">{dateLabel(v.date)}</AppText>
                {line ? <AppText variant="small">{line}</AppText> : null}
                {v.remarks ? (
                  <AppText variant="small" numberOfLines={2}>
                    {v.remarks}
                  </AppText>
                ) : null}
                {v.inFence === false ? (
                  <AppText variant="small" style={styles.out}>
                    Outside the saved location
                  </AppText>
                ) : null}
              </View>
            );
          })}
        </Card>
      )}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <MonthCalendar
              year={cal.year}
              monthIndex={cal.monthIndex}
              selected={day}
              pills={pills}
              onSelectMonth={(year, monthIndex) => setCal({ year, monthIndex })}
              onSelectDay={(date) => {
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

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  date: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.separator,
  },
  pad: { padding: spacing.lg },
  row: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: 2 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  out: { color: colors.warn },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 42, 74, 0.4)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md },
});
