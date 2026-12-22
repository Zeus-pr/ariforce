import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { Icon } from '@/components/icon';
import { LoadError } from '@/components/load-error';
import { MonthPager } from '@/components/month-pager';
import { PullToRefresh } from '@/components/refresh';
import { ScrollView } from '@/components/scroll';
import { useBottomSpace } from '@/components/floating-tab-bar';
import { todayIST } from '@/lib/dcr/dates';
import { listTeamPeople } from '@/lib/field';
import { MASTERS, useLookups, useMasterRecord } from '@/lib/masters';
import {
  loadVisitProductNames,
  monthBounds,
  useOutletActivity,
  visitChips,
  visitWhen,
  type OutletVisit,
  type VisitChip,
} from '@/lib/outlet-activity';
import { roleLabel } from '@/lib/roles';
import { colors, layout, radius, sizes, spacing } from '@/theme';

export default function OutletVisitsScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id?: string }>();
  if ((kind !== 'doctors' && kind !== 'chemists') || typeof id !== 'string') {
    return <Redirect href="/business" />;
  }
  return <OutletVisits kind={kind} id={id} />;
}

function OutletVisits({ kind, id }: { kind: 'doctors' | 'chemists'; id: string }) {
  const bottom = useBottomSpace();
  const cfg = MASTERS[kind];
  const title = `${cfg.singular[0]!.toUpperCase()}${cfg.singular.slice(1)}`;
  const [month, setMonth] = useState(() => todayIST().slice(0, 7));
  const range = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    return monthBounds(y!, m! - 1);
  }, [month]);
  const rec = useMasterRecord(kind, id);
  const lk = useLookups();
  const visitsQ = useOutletActivity(kind === 'doctors' ? 'doctor' : 'chemist', id, range);
  const peopleQ = useQuery({ queryKey: ['users', 'team'], queryFn: listTeamPeople });
  const visits = visitsQ.data ?? [];
  const productIds = useMemo(() => {
    const ids = new Set<string>();
    for (const visit of visits) {
      for (const productId of visit.productIds) ids.add(productId);
      for (const productId of visit.pobProductIds) ids.add(productId);
      for (const line of visit.sampleLines) ids.add(line.productId);
    }
    return [...ids].sort();
  }, [visits]);
  const namesQ = useQuery({
    queryKey: ['outlet-visits', 'products', productIds.join(',')],
    enabled: productIds.length > 0,
    queryFn: () => loadVisitProductNames(productIds),
  });
  const people = useMemo(() => {
    const map = new Map<string, { name: string; roles: string[] }>();
    for (const person of peopleQ.data ?? []) map.set(person.id, person);
    return map;
  }, [peopleQ.data]);
  const names = namesQ.data ?? new Map<string, string>();
  const waiting =
    visitsQ.isPending ||
    (visits.length > 0 && peopleQ.isPending) ||
    (productIds.length > 0 && namesQ.isPending);
  const row = rec.data;
  const specialty =
    row && 'specialtyId' in row && row.specialtyId ? lk.byId.get(row.specialtyId) : undefined;
  const meta = [specialty, row?.city].filter(Boolean).join(' · ');

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title: 'Visits' }} />
      <PullToRefresh
        onRefresh={() =>
          Promise.all([rec.refetch(), visitsQ.refetch(), peopleQ.refetch(), namesQ.refetch()])
        }
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        >
          {row ? (
            <Card style={styles.record}>
              <AppText variant="small">{title}</AppText>
              <AppText variant="headline">{row.name}</AppText>
              {meta ? <AppText variant="subhead">{meta}</AppText> : null}
            </Card>
          ) : null}
          <MonthPager month={month} onChange={setMonth} />
          {waiting ? (
            <Card style={styles.pad}>
              <AppText variant="bodyMuted">Loading visits…</AppText>
            </Card>
          ) : visitsQ.isError ? (
            <LoadError message="Could not load visits." onRetry={() => void visitsQ.refetch()} />
          ) : !visits.length ? (
            <Card style={styles.pad}>
              <AppText variant="bodyMuted">No visits this month.</AppText>
            </Card>
          ) : (
            visits.map((visit) => (
              <VisitCard key={visit.id} visit={visit} people={people} names={names} />
            ))
          )}
        </ScrollView>
      </PullToRefresh>
    </View>
  );
}

function VisitCard({
  visit,
  people,
  names,
}: {
  visit: OutletVisit;
  people: Map<string, { name: string; roles: string[] }>;
  names: Map<string, string>;
}) {
  const person = visit.userId ? people.get(visit.userId) : undefined;
  const withNames = visit.withUserIds.flatMap((id) => {
    const name = people.get(id)?.name;
    return name ? [name] : [];
  });
  const chips = visitChips(visit, (id) => names.get(id) || 'Product');
  return (
    <Card style={styles.call}>
      <View style={styles.who}>
        <View style={styles.avatar}>
          <Icon name="account" size={22} color={colors.ink} />
        </View>
        <View style={styles.whoText}>
          <AppText variant="rowTitle">{person?.name ?? 'Team member'}</AppText>
          {person ? <AppText variant="small">{roleLabel(person.roles)}</AppText> : null}
        </View>
      </View>
      <AppText variant="small">{visitWhen(visit, withNames, visit.withUserIds.length)}</AppText>
      {chips.length ? (
        <View style={styles.chips}>
          {chips.map((chip) => (
            <ChipView key={chip.key} chip={chip} />
          ))}
        </View>
      ) : null}
      {visit.remarks ? <AppText variant="small">{visit.remarks}</AppText> : null}
      {visit.inFence === false ? (
        <AppText variant="small" style={styles.out}>
          Outside the saved location
        </AppText>
      ) : null}
    </Card>
  );
}

function ChipView({ chip }: { chip: VisitChip }) {
  const tone =
    chip.tone === 'sample' ? styles.sample : chip.tone === 'order' ? styles.order : styles.plain;
  const ink =
    chip.tone === 'sample' ? colors.tealDeep : chip.tone === 'order' ? colors.success : colors.ink;
  return (
    <View style={[styles.chip, tone]}>
      <AppText variant="chip" style={{ color: ink }}>
        {chip.label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, gap: spacing.md },
  record: { padding: spacing.lg, gap: spacing.xs },
  pad: { padding: spacing.lg },
  call: { padding: spacing.md, gap: spacing.sm },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  whoText: { flex: 1, gap: 2 },
  avatar: {
    width: sizes.avatar,
    height: sizes.avatar,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandNavyWash,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  plain: { backgroundColor: colors.ground },
  sample: { backgroundColor: colors.tealWash },
  order: { backgroundColor: colors.successWash },
  out: { color: colors.warn },
});
