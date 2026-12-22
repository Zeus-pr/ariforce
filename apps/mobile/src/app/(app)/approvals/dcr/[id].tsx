import type { Dcr } from '@ariforce/contracts';
import { useQueries } from '@tanstack/react-query';
import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { DecisionBar } from '@/components/approvals/decision-bar';
import { DetailsTime } from '@/components/approvals/details-time';
import { DcrSfcReview } from '@/components/approvals/sfc-review';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { KeyboardAwareScrollView as ScrollView } from '@/components/scroll';
import { SkeletonDetail } from '@/components/skeleton';
import { useBottomSpace } from '@/components/floating-tab-bar';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  REVIEW_LABEL,
  REVIEW_TONE,
  callPresentationOpened,
  doctorProductLabel,
  decisionErrorMessage,
  useDcrProducts,
  type ProductOpt,
  lineValue,
  reviewOf,
  useDecideDcr,
  useDecisions,
  useTeamNames,
} from '@/lib/dcr/adapter';
import { useDcrOptions, useDcrRecord, useDcrTerritories } from '@/lib/dcr/api';
import { dateLabel, savedLabel } from '@/lib/dcr/dates';
import { saveMessage } from '@/lib/dcr/errors';
import { BAND_LABEL, KIND_LABEL, timeOfIso, territoryRows } from '@/lib/dcr/model';
import { formatHHmmLabel } from '@/lib/clock12';
import { formatINR } from '@/lib/money';
import { isApprover } from '@/lib/roles';
import { colors, layout, spacing } from '@/theme';

const OUTLET_PATH = { doctor: '/v1/doctors', chemist: '/v1/chemists', stockist: '/v1/stockists' };

/** One team DCR, read-only, with approve / reject for the whole report. */
export default function ReviewDcrScreen() {
  const { user } = useAuth();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  if (!isApprover(user?.roles ?? [])) return <Redirect href="/" />;
  return <Review id={id} repName={name || 'Team member'} />;
}

function Review({ id, repName }: { id: string; repName: string }) {
  const router = useRouter();
  const bottom = useBottomSpace();
  const recordQ = useDcrRecord(id);
  const d = recordQ.data;
  const optionsQ = useDcrOptions(d?.date ?? '');
  const productsQ = useDcrProducts(optionsQ.data, !!d);
  const terrQ = useDcrTerritories(!!d);
  const namesQ = useTeamNames(!!d);
  const decisionsQ = useDecisions();
  const decide = useDecideDcr();
  const [error, setError] = useState<string | null>(null);

  const placeName = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of territoryRows(terrQ.data ?? [])) m.set(r.id, r.name);
    return m;
  }, [terrQ.data]);

  const stockistIds = [
    ...new Set(
      (d?.calls ?? []).flatMap((c) => c.pob.flatMap((l) => (l.stockistId ? [l.stockistId] : []))),
    ),
  ];
  const stockists = useQueries({
    queries: stockistIds.map((sid) => ({
      queryKey: ['outlet', 'stockist', sid],
      staleTime: 10 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        apiFetch<{ name: string }>(`/v1/stockists/${sid}`, { signal }),
    })),
  });
  const stockistName = new Map(stockistIds.map((sid, i) => [sid, stockists[i]?.data?.name]));
  const outlets = useQueries({
    queries: (d?.calls ?? []).map((c) => ({
      queryKey: ['outlet', c.outletKind, c.outletId],
      staleTime: 10 * 60_000,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        apiFetch<{ name: string }>(`${OUTLET_PATH[c.outletKind]}/${c.outletId}`, { signal }),
    })),
  });
  const product = useMemo(
    () => new Map((productsQ.data ?? []).map((p) => [p.id, p])),
    [productsQ.data],
  );

  if (recordQ.isPending)
    return (
      <View style={[styles.flex, styles.content]}>
        <Stack.Screen options={{ title: 'Review DCR' }} />
        <SkeletonDetail fields={6} />
      </View>
    );
  if (!d)
    return (
      <View style={[styles.flex, styles.content]}>
        <Stack.Screen options={{ title: 'Review DCR' }} />
        <AppText variant="bodyMuted">{saveMessage(recordQ.error)}</AppText>
      </View>
    );

  const review = reviewOf(d, decisionsQ.data);
  const sections = sectionsOf(d);
  const workName = (id: string) => optionsQ.data?.workTypes.find((w) => w.id === id)?.name;
  const lineAmount = (l: Dcr['calls'][number]['pob'][number]) =>
    typeof l.value === 'number'
      ? l.value
      : lineValue(product.get(l.productId)?.pts ?? null, l.quantity);
  const pobTotal = (c: Dcr['calls'][number]) => c.pob.reduce((s, l) => s + lineAmount(l), 0);
  const dayPob = d.calls.reduce((s, c) => s + pobTotal(c), 0);
  const what = `${repName}'s DCR for ${dateLabel(d.date)}`;
  const outletAt = (c: Dcr['calls'][number]) => {
    const i = d.calls.findIndex((x) => x.id === c.id);
    return i < 0 ? '…' : (outlets[i]?.data?.name ?? 'Loading name…');
  };

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title: 'Review DCR' }} />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
      >
        <Card style={styles.pad}>
          <View style={styles.row}>
            <AppText variant="section" style={styles.flex}>
              {repName}
            </AppText>
            <Chip label={REVIEW_LABEL[review.status]} tone={REVIEW_TONE[review.status]} />
          </View>
          <AppText variant="body">{dateLabel(d.date)}</AppText>
          <AppText variant="bodyMuted">
            {`${sections.length} report${sections.length === 1 ? '' : 's'} · ${d.calls.length} calls`}
          </AppText>
          {d.submittedAt ? (
            <AppText variant="small">Submitted {savedLabel(d.submittedAt)}</AppText>
          ) : null}
          {d.deviationReason ? (
            <AppText variant="small">Differs from tour plan: {d.deviationReason}</AppText>
          ) : null}
          {d.remarks ? <AppText variant="body">Remarks: {d.remarks}</AppText> : null}
          {review.status === 'rejected' && review.reason ? (
            <AppText variant="small">Rejected: {review.reason}</AppText>
          ) : null}
          {dayPob > 0 ? <AppText variant="label">Day POB {formatINR(dayPob)}</AppText> : null}
        </Card>

        {sections.map((section, index) => (
          <Card key={`${section.workTypeId}-${index}`} style={styles.section}>
            <AppText variant="label">
              {`Report ${index + 1} · ${workName(section.workTypeId) ?? 'Work type'}`}
              {section.band ? ` · ${BAND_LABEL[section.band]}` : ''}
            </AppText>
            {section.territoryIds.length ? (
              <Fact
                label="Territories"
                value={section.territoryIds.map((x) => placeName.get(x) ?? 'Territory').join(', ')}
              />
            ) : null}
            {section.band ? (
              <Fact
                label="Worked with"
                value={
                  section.workWithUserIds.length
                    ? section.workWithUserIds
                        .map((u) => namesQ.data?.get(u) ?? 'Colleague')
                        .join(', ')
                    : 'Alone'
                }
              />
            ) : null}
            {section.details ? (
              <>
                <AppText variant="label">
                  {section.details.kind[0]!.toUpperCase() + section.details.kind.slice(1)}
                </AppText>
                {'title' in section.details ? (
                  <AppText variant="body">{section.details.title}</AppText>
                ) : null}
                {'description' in section.details ? (
                  <AppText variant="body">{section.details.description}</AppText>
                ) : null}
                <DetailsTime details={section.details} />
              </>
            ) : null}
            <DcrSfcReview dcr={d} routes={section.sfcRoutes} embedded />
            {section.calls.map((c) => (
              <CallBlock
                key={c.id}
                call={c}
                name={outletAt(c)}
                product={product}
                total={pobTotal(c)}
                stockistName={stockistName}
              />
            ))}
          </Card>
        ))}

        {review.status === 'submitted' ? (
          <Card style={styles.pad}>
            <DecisionBar
              what={what}
              busy={decide.isPending}
              error={error}
              onDecide={(decision, reason) => {
                setError(null);
                decide.mutate(
                  { id: d.id, decision, reason },
                  {
                    onSuccess: () => {
                      Alert.alert(decision === 'approve' ? 'Approved' : 'Rejected', `${what}.`);
                      router.back();
                    },
                    onError: (e) => setError(decisionErrorMessage(e)),
                  },
                );
              }}
            />
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}

type DaySection = {
  workTypeId: string;
  band: Dcr['band'];
  territoryIds: string[];
  workWithUserIds: string[];
  sfcRoutes: Dcr['sfcRoutes'];
  details: Dcr['details'];
  calls: Dcr['calls'];
};

function sectionsOf(d: Dcr): DaySection[] {
  const extra = (d as Dcr & { sections?: DaySection[] }).sections;
  if (extra?.length) return extra;
  return [
    {
      workTypeId: d.workTypeId,
      band: d.band,
      territoryIds: d.territoryIds,
      workWithUserIds: d.workWithUserIds ?? [],
      sfcRoutes: d.sfcRoutes,
      details: d.details,
      calls: d.calls,
    },
  ];
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <AppText variant="small">{label}</AppText>
      <AppText variant="body">{value}</AppText>
    </View>
  );
}

function CallBlock({
  call,
  name,
  product,
  total,
  stockistName,
}: {
  call: Dcr['calls'][number];
  name: string;
  product: Map<string, ProductOpt>;
  total: number;
  stockistName: Map<string, string | undefined>;
}) {
  const opened = callPresentationOpened(call);
  return (
    <View style={styles.call}>
      <View style={styles.row}>
        <AppText variant="label" style={styles.flex}>
          {KIND_LABEL[call.outletKind]} · {name}
        </AppText>
        <AppText variant="small">{formatHHmmLabel(timeOfIso(call.calledAt))}</AppText>
      </View>
      {call.outletKind === 'doctor' ? (
        <>
          <AppText variant="body">
            {call.productsDetailed.length
              ? [...call.productsDetailed]
                  .sort((a, b) => a.order - b.order)
                  .map((p) =>
                    product.get(p.productId)
                      ? doctorProductLabel(product.get(p.productId)!)
                      : 'Product',
                  )
                  .join(', ')
              : 'No products'}
          </AppText>
          <AppText variant="small">
            Presentation {opened === undefined ? 'not reported' : opened ? 'opened' : 'not opened'}
          </AppText>
          {call.samples.length ? (
            <AppText variant="small">
              Samples{' '}
              {call.samples
                .map(
                  (s) =>
                    `${product.get(s.productId) ? doctorProductLabel(product.get(s.productId)!) : 'Product'} × ${s.quantity}`,
                )
                .join(', ')}
            </AppText>
          ) : null}
        </>
      ) : call.outletKind === 'stockist' ? (
        <AppText variant="small">{call.checkInId ? 'Checked in' : 'No check-in'}</AppText>
      ) : call.pob.length ? (
        <>
          {call.pob.map((l) => {
            const p = product.get(l.productId);
            return (
              <View key={l.productId} style={styles.row}>
                <AppText variant="body" style={styles.flex}>
                  {p?.label ?? 'Product'} × {l.quantity}
                </AppText>
                <AppText variant="body">
                  {typeof l.value === 'number'
                    ? formatINR(l.value)
                    : p?.pts == null
                      ? 'Price not set'
                      : formatINR(lineValue(p.pts, l.quantity))}
                </AppText>
              </View>
            );
          })}
          {[...new Set(call.pob.flatMap((l) => (l.stockistId ? [l.stockistId] : [])))].map(
            (sid) => (
              <AppText key={sid} variant="small">
                Stockist · {stockistName.get(sid) ?? '…'}
              </AppText>
            ),
          )}
          <View style={styles.row}>
            <AppText variant="label" style={styles.flex}>
              Call total
            </AppText>
            <AppText variant="label">{formatINR(total)}</AppText>
          </View>
        </>
      ) : (
        <AppText variant="bodyMuted">No order booked</AppText>
      )}
      {call.remarks ? <AppText variant="small">Remarks: {call.remarks}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: layout.gutter, paddingTop: spacing.sm, gap: spacing.md },
  pad: { padding: spacing.lg, gap: spacing.sm },
  section: {
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.teal,
  },
  fact: { gap: spacing.xs },
  call: {
    gap: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
