import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PlannedDoctors } from '@ariforce/contracts';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { ScrollView } from '@/components/scroll';
import { PullToRefresh } from '@/components/refresh';
import { CanopyHero } from '@/components/home/canopy-hero';
import { KpiGrid } from '@/components/home/kpi-grid';
import { BusinessTiles } from '@/components/home/business-tiles';
import { QuickActions } from '@/components/home/quick-actions';
import { ScheduleToday } from '@/components/home/schedule-today';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { featureHref, type FeatureKey } from '@/lib/features';
import { useHomeAttention } from '@/lib/home-attention';
import { scheduleFromPlan } from '@/lib/home-schedule';
import { useHomeKpis } from '@/lib/home-kpis';
import { useMarkObserveInteractive } from '@/lib/observe';
import { canViewTeamField, isApprover, isSalesRole, roleLabel } from '@/lib/roles';
import { colors, fonts, layout, radius, shadows, spacing } from '@/theme';
import { TabScene, useBottomSpace } from '@/components/floating-tab-bar';

/**
 * Home: canopy, actions, attention, this month’s live KPIs, and today’s tour-plan doctors.
 */
export default function HomeScreen() {
  useMarkObserveInteractive();
  const { user, refresh } = useAuth();
  const router = useRouter();
  const [now, setNow] = useState(() => new Date());
  const bottom = useBottomSpace();

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const schedule = useQuery({
    queryKey: ['me', 'planned-doctors'],
    queryFn: () => apiFetch<PlannedDoctors>('/v1/me/planned-doctors'),
    staleTime: 60_000,
  });
  const scheduleRows = useMemo(() => scheduleFromPlan(schedule.data?.items ?? []), [schedule.data]);

  const name = user?.name?.trim() || user?.email || 'there';
  const role = roleLabel(user?.roles ?? []);
  const roles = user?.roles ?? [];
  const approver = isApprover(roles);
  const teamField = canViewTeamField(roles);
  const attention = useHomeAttention(user);
  const waiting =
    attention.counts.dcr +
    attention.counts.tourPlans +
    attention.counts.leave +
    attention.counts.expenses +
    attention.counts.unlock;
  const kpis = useHomeKpis(roles);
  const open = useCallback(
    (f: FeatureKey) => router.push(featureHref(f, roles ?? [])),
    [router, roles],
  );

  async function onRefresh() {
    await Promise.all([refresh(), attention.refetch(), kpis.refetch(), schedule.refetch()]);
    setNow(new Date());
  }

  return (
    <TabScene>
      <PullToRefresh onRefresh={onRefresh}>
        <ScrollView
          overScrollMode="auto"
          bounces
          alwaysBounceVertical
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          style={styles.flex}
          contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        >
          <CanopyHero name={name} role={role} now={now} />

          <View style={styles.sheet}>
            <QuickActions onOpen={open} roles={roles} waiting={waiting} />

            <View style={styles.section}>
              <BusinessTiles onOpen={open} roles={roles} />
            </View>

            {teamField || approver ? (
              <View style={styles.section}>
                <View style={styles.managerLinks}>
                  <View style={styles.pair}>
                    {teamField ? (
                      <PressableScale
                        onPress={() => open('teamField')}
                        accessibilityLabel="Team field. Today's time in the field."
                        containerStyle={styles.pairCell}
                        style={[styles.linkTile, { backgroundColor: colors.indigo }]}
                        pressedStyle={styles.linkPressed}
                      >
                        <Icon name="account-group-outline" size={26} color={colors.onNavy} />
                        <View style={styles.linkCopy}>
                          <AppText variant="label" style={styles.linkTitle}>
                            Team field
                          </AppText>
                          <AppText variant="small" style={styles.linkHint}>
                            Today's time
                          </AppText>
                        </View>
                      </PressableScale>
                    ) : null}
                    {approver && isSalesRole(roles) ? (
                      <PressableScale
                        onPress={() => open('pob')}
                        accessibilityLabel="POB. Today's orders."
                        containerStyle={styles.pairCell}
                        style={[styles.linkTile, { backgroundColor: colors.success }]}
                        pressedStyle={styles.linkPressed}
                      >
                        <Icon name="cart-outline" size={26} color={colors.onNavy} />
                        <View style={styles.linkCopy}>
                          <AppText variant="label" style={styles.linkTitle}>
                            POB
                          </AppText>
                          <AppText variant="small" style={styles.linkHint}>
                            Today's orders
                          </AppText>
                        </View>
                      </PressableScale>
                    ) : null}
                  </View>
                  <View style={styles.pair}>
                    {approver ? (
                      <PressableScale
                        onPress={() => open('team')}
                        accessibilityLabel="Team performance. This month."
                        containerStyle={styles.pairCell}
                        style={[styles.linkTile, { backgroundColor: colors.holiday }]}
                        pressedStyle={styles.linkPressed}
                      >
                        <Icon name="chart-bar" size={26} color={colors.onNavy} />
                        <View style={styles.linkCopy}>
                          <AppText variant="label" style={styles.linkTitle}>
                            Team performance
                          </AppText>
                          <AppText variant="small" style={styles.linkHint}>
                            This month
                          </AppText>
                        </View>
                      </PressableScale>
                    ) : null}
                    {isSalesRole(roles) ? (
                      <PressableScale
                        onPress={() => open('coverage')}
                        accessibilityLabel="Coverage. Doctors seen this month."
                        containerStyle={styles.pairCell}
                        style={[styles.linkTile, { backgroundColor: colors.rose }]}
                        pressedStyle={styles.linkPressed}
                      >
                        <Icon name="target" size={26} color={colors.onNavy} />
                        <View style={styles.linkCopy}>
                          <AppText variant="label" style={styles.linkTitle}>
                            Coverage
                          </AppText>
                          <AppText variant="small" style={styles.linkHint}>
                            Doctors seen
                          </AppText>
                        </View>
                      </PressableScale>
                    ) : null}
                  </View>
                </View>
              </View>
            ) : null}

            <View style={styles.section}>
              <ScheduleToday
                items={scheduleRows}
                pending={schedule.isPending}
                error={schedule.isError}
                onRetry={() => void schedule.refetch()}
                onFullRoute={() => open('tour-plan')}
              />
            </View>

            {isSalesRole(roles) ? (
              <View style={styles.section}>
                <KpiGrid
                  cards={kpis.cards}
                  pending={kpis.pending}
                  error={kpis.error}
                  onRetry={() => void kpis.refetch()}
                />
              </View>
            ) : null}
          </View>
        </ScrollView>
      </PullToRefresh>
    </TabScene>
  );
}

const styles = StyleSheet.create({
  // Transparent so the tab watermark (TabScene) shows; the scene paints colors.ground.
  flex: { flex: 1 },
  content: { paddingHorizontal: layout.gutter, paddingTop: 0 },
  sheet: {
    // Full-bleed under the canopy so rounded corners don’t leave a white gap
    // at the screen edges below the teal band.
    marginHorizontal: -layout.gutter,
    marginTop: -spacing.lg,
    paddingHorizontal: layout.gutter,
    backgroundColor: colors.ground,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderCurve: 'continuous',
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
    gap: 0,
  },
  section: { marginTop: layout.section },
  managerLinks: { gap: spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm },
  pairCell: { flex: 1 },
  linkTile: {
    minHeight: 96,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    borderTopColor: colors.onNavyEdge,
    boxShadow: shadows.button,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  linkPressed: { boxShadow: shadows.buttonPressed },
  linkCopy: { alignItems: 'center', gap: 2 },
  linkTitle: { color: colors.onNavy, fontFamily: fonts.bold, fontSize: 13, textAlign: 'center' },
  linkHint: { color: colors.onSkyMuted, textAlign: 'center' },
});
