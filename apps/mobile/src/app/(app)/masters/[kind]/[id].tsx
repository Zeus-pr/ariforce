import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { PullToRefresh } from '@/components/refresh';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { Icon } from '@/components/icon';
import { ScrollView } from '@/components/scroll';
import { OutletActivity } from '@/components/outlet-activity';
import { OutletLocksCard } from '@/components/outlet-locks-card';
import { TintedIcon } from '@/components/tinted-icon';
import { SkeletonDetail } from '@/components/skeleton';
import { useBottomSpace } from '@/components/floating-tab-bar';
import { useAuth } from '@/lib/auth-context';
import { FEATURES } from '@/lib/features';
import type { OutletKind } from '@/lib/field';
import {
  aripCode,
  APPROVAL_LABEL,
  isMasterKind,
  isPlaceholderName,
  MASTERS,
  useLookups,
  useMasterRecord,
  type MasterKind,
} from '@/lib/masters';
import { canWriteMasters } from '@/lib/roles';
import { colors, layout, radius, spacing, touch } from '@/theme';

const OUTLET_KIND: Record<MasterKind, OutletKind> = {
  doctors: 'doctor',
  chemists: 'chemist',
  stockists: 'stockist',
};

export default function MasterDetailScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  if (!isMasterKind(kind) || typeof id !== 'string') return <Redirect href="/business" />;
  return <MasterDetail kind={kind} id={id} />;
}

const LOOKUP_TYPES = ['territory', 'hq', 'town', 'specialty', 'category'];

function dayLabel(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * One record (web doctors-view.tsx Doctor360 header + record-sheet.tsx ReadOnlyDetails):
 * name, category and approval status, rejection note, every field. Edit for RBM and above.
 */
function MasterDetail({ kind, id }: { kind: MasterKind; id: string }) {
  const cfg = MASTERS[kind];
  const router = useRouter();
  const bottom = useBottomSpace();
  const { user } = useAuth();
  const canWrite = canWriteMasters(user?.roles ?? []);
  const lk = useLookups();
  const rec = useMasterRecord(kind, id);
  const qc = useQueryClient();
  const row = rec.data;
  const title = `${cfg.singular[0]!.toUpperCase()}${cfg.singular.slice(1)}`;

  if (rec.isPending)
    return (
      <View style={[styles.flex, styles.content]}>
        <Stack.Screen options={{ title }} />
        <SkeletonDetail fields={cfg.fields.length} />
      </View>
    );
  if (!row)
    return (
      <View style={[styles.flex, styles.centerFill]}>
        <Stack.Screen options={{ title }} />
        <AppText variant="bodyMuted" style={styles.centerText}>
          {`This ${cfg.singular} isn’t in your list.`}
        </AppText>
      </View>
    );

  const values = row as unknown as Record<string, string | null>;
  const doctor = kind === 'doctors' && 'approvalStatus' in row ? row : null;
  const category = doctor?.categoryId
    ? lk.categories.find((c) => c.id === doctor.categoryId)
    : null;
  const rejection = doctor?.approvalStatus === 'rejected' && doctor.rejectionReason ? doctor : null;
  const summary = doctor
    ? [
        doctor.qualification,
        doctor.specialtyId && lk.byId.get(doctor.specialtyId),
        doctor.registrationNo && `Reg. ${doctor.registrationNo}`,
      ]
    : ['gstin' in row && row.gstin && `GSTIN ${row.gstin}`];
  const town = 'localTerritoryId' in row ? lk.byId.get(row.localTerritoryId ?? '') : undefined;
  const place = [row.addressLine, row.city, town, lk.byId.get(row.territoryId)]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title }} />
      <PullToRefresh
        onRefresh={() =>
          Promise.all([
            rec.refetch(),
            kind === 'stockists'
              ? qc.refetchQueries({ queryKey: ['outlet-activity', 'stockist', id] })
              : Promise.resolve(),
          ])
        }
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        >
          <Card style={styles.hero}>
            <TintedIcon name={FEATURES[kind].icon} tone={FEATURES[kind].tone} large />
            <AppText variant="name" accessibilityRole="header">
              {row.name}
            </AppText>
            {aripCode(row) ? <AppText variant="subhead">ARIP code {aripCode(row)}</AppText> : null}
            <View style={styles.chips}>
              {category ? <Chip label={category.name} tone="teal" /> : null}
              {doctor && doctor.approvalStatus !== 'approved' ? (
                <Chip
                  label={APPROVAL_LABEL[doctor.approvalStatus] ?? doctor.approvalStatus}
                  tone={doctor.approvalStatus === 'rejected' ? 'red' : 'orange'}
                />
              ) : null}
              {doctor && isPlaceholderName(row.name) ? (
                <Chip label="Placeholder" tone="neutral" />
              ) : null}
            </View>
            {summary.some(Boolean) ? (
              <AppText variant="subhead">{summary.filter(Boolean).join(' · ')}</AppText>
            ) : null}
            {place ? (
              <View style={styles.line}>
                <Icon name="map-marker-outline" size={18} color={colors.muted} />
                <AppText variant="subhead" style={styles.flexText}>
                  {place}
                </AppText>
              </View>
            ) : null}
            {row.phone ? (
              <Pressable
                onPress={() => void Linking.openURL(`tel:${row.phone}`)}
                accessibilityRole="link"
                accessibilityLabel={`Call ${row.phone}`}
                style={[styles.line, styles.call]}
              >
                <Icon name="phone-outline" size={18} color={colors.tealDeep} />
                <AppText variant="label" style={styles.callText}>
                  {row.phone}
                </AppText>
              </Pressable>
            ) : null}
            {values.email ? (
              <Pressable
                onPress={() => void Linking.openURL(`mailto:${values.email}`)}
                accessibilityRole="link"
                accessibilityLabel={`Email ${values.email}`}
                style={[styles.line, styles.call]}
              >
                <Icon name="email-outline" size={18} color={colors.tealDeep} />
                <AppText variant="label" style={styles.callText}>
                  {values.email}
                </AppText>
              </Pressable>
            ) : null}
          </Card>

          {rejection ? (
            <View style={styles.rejection}>
              <AppText variant="label" style={styles.rejectionTitle}>
                Rejected{rejection.rejectedBy?.name ? ` by ${rejection.rejectedBy.name}` : ''}
              </AppText>
              <AppText variant="body">{rejection.rejectionReason}</AppText>
            </View>
          ) : null}

          <OutletLocksCard
            outletKind={OUTLET_KIND[kind]}
            outletId={row.id}
            roles={user?.roles ?? []}
          />

          {kind === 'stockists' ? (
            <OutletActivity kind="stockist" outletId={row.id} />
          ) : (
            <Button
              label="Visits"
              variant="teal"
              onPress={() =>
                router.push({ pathname: '/masters/[kind]/visits', params: { kind, id: row.id } })
              }
            />
          )}

          <Card style={styles.facts}>
            {cfg.fields.map((f) => {
              const raw = values[f.key];
              const v =
                raw && LOOKUP_TYPES.includes(f.type)
                  ? (lk.byId.get(raw) ?? raw)
                  : raw && f.type === 'date'
                    ? dayLabel(raw)
                    : raw;
              return (
                <View
                  key={f.key}
                  style={styles.fact}
                  accessible
                  accessibilityLabel={`${f.label}: ${v || 'none'}`}
                >
                  <AppText variant="small">{f.label}</AppText>
                  <AppText variant="body">{v || '—'}</AppText>
                </View>
              );
            })}
          </Card>

          {canWrite ? (
            <Button
              label={`Edit ${cfg.singular}`}
              onPress={() =>
                router.push({ pathname: '/masters/[kind]/form', params: { kind, id: row.id } })
              }
            />
          ) : null}
        </ScrollView>
      </PullToRefresh>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.ground },
  flexText: { flex: 1 },
  centerFill: { alignItems: 'center', justifyContent: 'center', padding: layout.gutter },
  centerText: { textAlign: 'center' },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, gap: layout.inner },
  hero: { padding: spacing.lg, gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  call: { minHeight: touch.min, alignSelf: 'flex-start' },
  callText: { color: colors.tealDeep },
  rejection: {
    padding: spacing.lg,
    gap: spacing.xs,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.dangerWash,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
  },
  rejectionTitle: { color: colors.danger },
  fact: { width: '48%', paddingVertical: spacing.sm, gap: 2 },
  facts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
});
