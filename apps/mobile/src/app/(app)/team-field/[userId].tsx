import { Stack, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Linking, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { List } from '@/components/scroll';
import { useAuth } from '@/lib/auth-context';
import { dateLabel } from '@/lib/dcr/dates';
import { googleMapsUrl, listCheckInsInRange } from '@/lib/field';
import {
  callDetailLines,
  checkInTitle,
  fieldStops,
  loadTeamDayCalls,
  teamDayLine,
  timeIST,
  useTeamFieldDay,
  visitCount,
} from '@/lib/team-field';
import type { CheckIn } from '@ariforce/contracts';
import { colors, radius, spacing, touch } from '@/theme';

/** One person's punches and visits for the day. A full screen so the list scrolls. */
export default function TeamFieldDayScreen() {
  const { user } = useAuth();
  const { userId, date, name } = useLocalSearchParams<{
    userId: string;
    date: string;
    name?: string;
  }>();
  const q = useTeamFieldDay(date, user?.id);
  const callsQ = useQuery({
    queryKey: ['team-field', 'calls', userId, date],
    enabled: !!userId && !!date,
    queryFn: () => loadTeamDayCalls(userId, date),
  });
  const pinsQ = useQuery({
    queryKey: ['team-field', 'pins', userId, date],
    enabled: !!userId && !!date,
    queryFn: () => listCheckInsInRange(date, date, userId),
  });
  const day = q.days.find((d) => d.userId === userId);
  const stops = fieldStops(pinsQ.data ?? [], callsQ.data?.calls ?? []);
  const title = day?.userName ?? name ?? 'Field day';
  const line = day
    ? teamDayLine(day, pinsQ.data ? visitCount(stops.map((s) => s.checkIn)) : day.visits)
    : '';

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title }} />
      <List
        style={styles.flex}
        data={stops}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.head}>
            <AppText variant="headline" numberOfLines={2}>
              {title}
            </AppText>
            <AppText variant="small">
              {dateLabel(date)}
              {line ? ` · ${line}` : ''}
            </AppText>
            {callsQ.data?.remarks ? <AppText variant="body">{callsQ.data.remarks}</AppText> : null}
            {q.isPending || pinsQ.isPending ? (
              <AppText variant="bodyMuted">Loading this day.</AppText>
            ) : !day ? (
              <AppText variant="bodyMuted">This person is not on your team for this day.</AppText>
            ) : !stops.length ? (
              <AppText variant="bodyMuted">No check-ins recorded.</AppText>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <ActivityCard
            checkIn={item.checkIn}
            title={checkInTitle(item.checkIn, q.outletNames)}
            presentedAt={item.call?.call.presentationOpenedAt ?? null}
            rejected={item.call?.rejected ?? false}
            details={
              item.call ? callDetailLines(item.call.call, callsQ.data?.names ?? new Map()) : []
            }
          />
        )}
      />
    </View>
  );
}

function ActivityCard({
  checkIn,
  title,
  presentedAt,
  rejected,
  details,
}: {
  checkIn: CheckIn;
  title: string;
  presentedAt: string | null;
  rejected: boolean;
  details: string[];
}) {
  const { lat, lng } = checkIn.location;
  const hasGps = Number.isFinite(lat) && Number.isFinite(lng);
  const when =
    checkIn.kind === 'visit'
      ? `Check-in · ${timeIST(checkIn.capturedAt)}`
      : timeIST(checkIn.capturedAt);

  return (
    <View style={styles.card}>
      <View style={styles.copy}>
        <AppText variant="label" numberOfLines={2}>
          {title}
        </AppText>
        <AppText variant="small">{when}</AppText>
        {presentedAt ? (
          <AppText variant="small">Presentation · {timeIST(presentedAt)}</AppText>
        ) : null}
        {rejected ? (
          <AppText variant="small" style={styles.rejected}>
            Rejected
          </AppText>
        ) : null}
        {details.map((line, i) => (
          <AppText key={`${i}-${line}`} variant="small" style={styles.detail}>
            {line}
          </AppText>
        ))}
        {checkIn.kind === 'visit' && checkIn.inFence === false ? (
          <AppText variant="small" style={styles.outside}>
            Outside fence
            {checkIn.distanceM != null ? ` · ${Math.round(checkIn.distanceM)} m` : ''}
          </AppText>
        ) : null}
      </View>
      {hasGps ? (
        <PressableScale
          onPress={() => Linking.openURL(googleMapsUrl(lat, lng)).catch(() => {})}
          hitSlop={8}
          accessibilityLabel={`Open ${title} in Google Maps`}
          scaleTo={0.92}
          style={styles.map}
          pressedStyle={styles.mapPressed}
        >
          <Icon name="map-marker-radius-outline" size={20} color={colors.tealDeep} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl },
  head: { gap: spacing.xs, marginBottom: spacing.md },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  copy: { flex: 1, gap: 2 },
  map: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tealWash,
  },
  mapPressed: { backgroundColor: colors.tealSoft },
  outside: { color: colors.muted },
  rejected: { color: colors.danger },
  detail: { color: colors.ink },
});
