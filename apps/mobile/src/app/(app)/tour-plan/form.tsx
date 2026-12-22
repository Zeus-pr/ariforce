import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { DcrForm } from '@/components/dcr/day-form';
import { useAuth } from '@/lib/auth-context';
import { todayIST } from '@/lib/dcr/dates';
import { isSalesRole, roleRank } from '@/lib/roles';
import { tpDefaultFromDate, tpFutureMonthCutoffError } from '@/lib/tp/adapter';
import { tpWindowClosedMessage } from '@/lib/tp/month';
import { layout, spacing } from '@/theme';

/** New or saved tour plan: the DCR day form in TP mode (no calls, from-to, send for approval). */
export default function TourPlanFormScreen() {
  const { id, date } = useLocalSearchParams<{ id?: string; date?: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const today = todayIST();
  const rank = roleRank(user?.roles ?? []);
  if (!isSalesRole(user?.roles ?? [])) return <Redirect href="/" />;
  const tpId = typeof id === 'string' && id ? id : undefined;
  const openFrom = tpDefaultFromDate(rank);
  const requested = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
  const closed =
    (requested ? tpFutureMonthCutoffError(requested, rank) : null) ??
    (openFrom ? null : tpWindowClosedMessage(rank));
  const start = tpId
    ? requested && !tpFutureMonthCutoffError(requested, rank)
      ? requested
      : openFrom
    : requested && !tpFutureMonthCutoffError(requested, rank)
      ? requested
      : openFrom;

  if (!tpId && !start) {
    return (
      <View style={{ flex: 1, padding: layout.gutter, gap: spacing.lg, justifyContent: 'center' }}>
        <Stack.Screen options={{ title: 'Tour plan' }} />
        <AppText variant="body">{closed ?? 'Tour plans are only for the next month.'}</AppText>
        <Button label="Back" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <DcrForm
      key={tpId ?? `new-tp-${start}`}
      mode="tp"
      tpId={tpId}
      today={today}
      initialDate={start ?? openFrom ?? today}
      dateLocked
    />
  );
}
