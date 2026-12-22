import type { Dcr } from '@ariforce/contracts';
import { Pressable, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { SkeletonCard } from '@/components/skeleton';
import type { FlowState } from '@/lib/dcr/model';
import { colors } from '@/theme';
import { dcrStyles, Errors } from './field';
import { candidateFacts, SfcRouteCard } from './sfc-route-card';

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

/** SFC / TA·DA of a field day (web dcr-sections SfcSection): route per HQ, read-only facts. */
export function SfcSection({
  sfc,
  routeChoice,
  countedRouteIds,
  readOnly,
  dcr,
  errors,
  onChooseRoute,
}: {
  sfc: FlowState['sfc'];
  routeChoice: FlowState['routeChoice'];
  countedRouteIds?: ReadonlySet<string>;
  readOnly: boolean;
  dcr: Dcr | null;
  errors: string[];
  onChooseRoute: () => void;
}) {
  return (
    <View style={dcrStyles.section}>
      <AppText variant="label">SFC / TA·DA</AppText>
      {sfc.state === 'loading' ? (
        <SkeletonCard lines={4} />
      ) : sfc.state === 'error' ? (
        <AppText variant="caption" style={dcrStyles.err}>
          SFC could not be loaded. Retry before submitting.
        </AppText>
      ) : sfc.state === 'no_match' ? (
        <AppText variant="caption" style={dcrStyles.err}>
          No matching SFC record. Change the territory or band.
        </AppText>
      ) : sfc.state === 'ok' ? (
        <Routes
          sfc={sfc}
          routeChoice={routeChoice}
          countedRouteIds={countedRouteIds}
          readOnly={readOnly}
          onChoose={onChooseRoute}
        />
      ) : readOnly && dcr?.sfcRoutes?.some((r) => r.snapshot) ? (
        dcr.sfcRoutes.map((r) =>
          r.snapshot ? (
            <SfcRouteCard
              key={r.sfcRouteId}
              title={`${r.snapshot.fromPlace} to ${r.snapshot.toPlace}`}
              facts={{
                fromPlace: r.snapshot.fromPlace,
                toPlace: r.snapshot.toPlace,
                oneWayKm: r.snapshot.oneWayKm,
                bothWayKm: r.snapshot.bothWayKm,
                oneWayAmount: r.snapshot.oneWayAmount,
                bothWayAmount: r.snapshot.bothWayAmount,
                actualFare: r.snapshot.actualFare,
                travelMode: r.snapshot.travelMode,
                category: r.snapshot.category,
                band: r.snapshot.band,
                da: r.snapshot.da,
                source: r.snapshot.source,
                ratePerKm: r.snapshot.ratePerKm,
              }}
              note={`Frozen at submit · TA rate ${inr.format(r.snapshot.ratePerKm)}/km`}
            />
          ) : null,
        )
      ) : sfc.state === 'idle' && readOnly ? (
        <AppText variant="bodyMuted">No SFC / TA·DA on this day.</AppText>
      ) : null}
      <Errors list={errors} />
    </View>
  );
}

function chosenRoutes(sfc: FlowState['sfc'], routeChoice: FlowState['routeChoice']) {
  const seen = new Set<string>();
  return sfc.hqs.flatMap((hq) => {
    const picked = (routeChoice[hq.hqTerritoryId] ?? []).filter((id) =>
      hq.candidates.some((c) => c.id === id),
    );
    const ids = picked.length ? picked : hq.autoSelectedId ? [hq.autoSelectedId] : [];
    return ids.flatMap((id) => {
      const route = hq.candidates.find((c) => c.id === id);
      if (!route || seen.has(route.id)) return [];
      seen.add(route.id);
      return [{ route }];
    });
  });
}

function Routes({
  sfc,
  routeChoice,
  countedRouteIds,
  readOnly,
  onChoose,
}: {
  sfc: FlowState['sfc'];
  routeChoice: FlowState['routeChoice'];
  countedRouteIds?: ReadonlySet<string>;
  readOnly: boolean;
  onChoose: () => void;
}) {
  const chosen = chosenRoutes(sfc, routeChoice);
  const label = chosen.length
    ? chosen.map(({ route }) => `${route.fromPlace} to ${route.toPlace}`).join(', ')
    : 'Choose routes';
  return (
    <>
      {readOnly ? null : (
        <Pressable
          onPress={onChoose}
          accessibilityRole="button"
          accessibilityLabel={`SFC routes: ${label}`}
          style={dcrStyles.select}
        >
          <AppText variant="body" style={[dcrStyles.selectText, !chosen.length && dcrStyles.ph]}>
            {label}
          </AppText>
          <Icon name="chevron-down" color={colors.subtle} />
        </Pressable>
      )}
      {chosen.map(({ route }) => {
        const counted = countedRouteIds?.has(route.id) ?? false;
        const facts = candidateFacts(route);
        return (
          <SfcRouteCard
            key={route.id}
            title={`${route.fromPlace} to ${route.toPlace}`}
            facts={
              counted ? { ...facts, oneWayAmount: 0, bothWayAmount: 0, actualFare: false } : facts
            }
            note={
              counted
                ? 'Already counted earlier today. This plan adds ₹0.'
                : route.bothWayAmount == null
                  ? 'TA not set on this route'
                  : `Both-way TA ${inr.format(route.bothWayAmount)}`
            }
          />
        );
      })}
    </>
  );
}
