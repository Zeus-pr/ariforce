import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { AppText } from '../app-text';
import { Icon } from '../icon';
import { PunchButton } from '../punch-button';
import { useAuth } from '@/lib/auth-context';
import {
  countTodayVisits,
  fieldErrorMessage,
  getDutyState,
  punch,
  readRememberedDuty,
  rememberDuty,
} from '@/lib/field';
import { formatDate, formatTime } from '@/lib/format';
import { dailyTargetFromMeToday, dutyFromMeToday, fetchMeToday } from '@/lib/me-today';
import { leaveCovers, useLeaveData } from '@/lib/leave';
import { isSalesRole, roleRank } from '@/lib/roles';
import { todayIST } from '@/lib/dcr/dates';
import { useMyTps } from '@/lib/tp/adapter';
import { companyHolidayDates, useCompanyHolidays } from '@/lib/tp/holidays';
import { exemptLeaveDates, monthEnd, nextYm, tpPunchGate } from '@/lib/tp/month';
import {
  PUNCH_IN_BUTTONS,
  PUNCH_IN_MESSAGE,
  PUNCH_IN_TITLE,
  PUNCH_OUT_CONFIRM,
  PUNCH_OUT_SUBMIT,
  punchOutAsk,
} from '@/lib/punch-out';
import { colors, fonts, layout, radius, spacing } from '@/theme';

type Target = {
  done: number;
  total: number;
  cluster: string;
  stp: string;
  hasPlanTarget: boolean;
};

/**
 * Stitch Field Command canopy: identity, date, Punch In / Punch Out, daily target.
 * Duty + target hydrate from GET /v1/me/today (caller-scoped — survives app reload).
 */
export function CanopyHero({ name, role, now }: { name: string; role: string; now: Date }) {
  const { user } = useAuth();
  const router = useRouter();
  const leave = useLeaveData();
  const tps = useMyTps(isSalesRole(user?.roles ?? []) ? user?.id : undefined);
  const offs = leave.data?.settings.weeklyOffDays ?? [0];
  const today = todayIST();
  const leaveToday = leaveCovers(leave.data?.requests, today, offs);
  const nextMonth = nextYm(today.slice(0, 7));
  const holidayQ = useCompanyHolidays(Number(nextMonth.slice(0, 4)));
  const holidayDates = useMemo(
    () => companyHolidayDates(holidayQ.data?.items),
    [holidayQ.data?.items],
  );
  const punchGate = useMemo(() => {
    const nextFrom = `${nextMonth}-01`;
    const nextTo = monthEnd(nextFrom.slice(0, 7));
    return tpPunchGate({
      today,
      now,
      rank: roleRank(user?.roles ?? []),
      items: tps.data ?? [],
      leaveDates: exemptLeaveDates(leave.data?.requests, nextFrom, nextTo, offs),
      weeklyOff: offs,
      holidayDates,
    });
  }, [today, nextMonth, now, user?.roles, tps.data, leave.data?.requests, offs, holidayDates]);
  const [onDuty, setOnDuty] = useState(false);
  const [punchedInToday, setPunchedInToday] = useState(false);
  /** True only after today is known: a saved punch-in, or the server says there is none. */
  const [dutyKnown, setDutyKnown] = useState(false);
  const [since, setSince] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [dcrLoaded, setDcrLoaded] = useState(false);
  const [dcrStatus, setDcrStatus] = useState<
    'draft' | 'submitted' | 'approved' | 'rejected' | null
  >(null);

  const refreshDuty = useCallback(async () => {
    // 1) Local cache first — unlock Punch without waiting on network/GPS.
    // GPS only runs when the user taps Punch (see punch() → getFix()).
    let cached: Awaited<ReturnType<typeof readRememberedDuty>> = null;
    try {
      cached = await readRememberedDuty();
      if (cached?.punchedInToday) {
        setPunchedInToday(true);
        setDutyKnown(true);
        if (cached.onDuty) {
          setOnDuty(true);
          setSince(cached.punchedInAt);
        }
      }
    } catch {
      // No cache yet.
    } finally {
      setHydrated(true);
    }

    // 2) Live MeToday once (duty + target). Do not block the button on this.
    try {
      const today = await fetchMeToday();
      const d = dutyFromMeToday(today);
      const had = today.punch.status === 'in' || today.punch.status === 'out';
      setDutyKnown(true);
      setPunchedInToday(had);
      setOnDuty(d.onDuty);
      setSince(d.onDuty ? d.punchedInAt : null);
      void rememberDuty(d.onDuty, d.onDuty ? d.punchedInAt : null, had);
      let visits = today.dcr?.calls ?? 0;
      if (user?.id) {
        try {
          visits = await countTodayVisits(user.id);
        } catch {
          /* keep dcr.calls */
        }
      }
      setDcrLoaded(true);
      setDcrStatus(today.dcr?.status ?? null);
      setTarget(dailyTargetFromMeToday(today, visits));
    } catch {
      // Offline / slow: keep cache; fall back to check-ins when MeToday fails.
      try {
        const d = await getDutyState();
        if (d.onDuty) {
          setOnDuty(true);
          setPunchedInToday(true);
          setDutyKnown(true);
          setSince(d.punchedInAt);
          void rememberDuty(true, d.punchedInAt, true);
        } else if (!cached?.punchedInToday) {
          setOnDuty(false);
          setSince(null);
        }
      } catch {
        // Keep last painted state.
      }
    }
  }, [user?.id]);

  useEffect(() => {
    void refreshDuty();
  }, [refreshDuty]);

  async function runPunch(kind: 'punch_in' | 'punch_out') {
    setBusy(true);
    try {
      const row = await punch(kind);
      const nextOn = kind === 'punch_in';
      const nextSince = nextOn ? new Date(row.capturedAt) : null;
      setDutyKnown(true);
      setPunchedInToday(true);
      setOnDuty(nextOn);
      setSince(nextSince);
      await rememberDuty(nextOn, nextSince, true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Unblock the button as soon as the punch lands; refresh duty/target in the background.
      setBusy(false);
      if (nextOn) {
        Alert.alert(PUNCH_IN_TITLE, PUNCH_IN_MESSAGE, [...PUNCH_IN_BUTTONS]);
      }
      void (async () => {
        try {
          const d = await getDutyState();
          if (kind === 'punch_in') {
            if (d.onDuty) {
              setOnDuty(true);
              setSince(d.punchedInAt ?? nextSince);
              await rememberDuty(true, d.punchedInAt ?? nextSince);
            }
          } else {
            setOnDuty(false);
            setSince(null);
            await rememberDuty(false, null, true);
          }
          const today = await fetchMeToday();
          let visits = 0;
          if (user?.id) {
            try {
              visits = await countTodayVisits(user.id);
            } catch {
              visits = today.dcr?.calls ?? 0;
            }
          } else {
            visits = today.dcr?.calls ?? 0;
          }
          setDcrLoaded(true);
          setDcrStatus(today.dcr?.status ?? null);
          setTarget(dailyTargetFromMeToday(today, visits));
        } catch {
          // Local success state already applied.
        }
      })();
    } catch (e) {
      const msg = fieldErrorMessage(e);
      await refreshDuty();
      Alert.alert(kind === 'punch_in' ? 'Punch in' : 'Punch out', msg);
      setBusy(false);
    }
  }

  function onPress() {
    if (busy || !hydrated) return;
    if (!dutyKnown || (punchedInToday && !onDuty)) return;
    if (!onDuty && (leaveToday || punchGate.blocked)) return;
    if (!onDuty) {
      void runPunch('punch_in');
      return;
    }
    void askPunchOut();
  }

  async function askPunchOut() {
    let ask = punchOutAsk(dcrLoaded, dcrStatus, leaveToday);
    let dcrId: string | undefined;
    try {
      const todayRow = await fetchMeToday();
      setDcrLoaded(true);
      setDcrStatus(todayRow.dcr?.status ?? null);
      dcrId = todayRow.dcr?.id;
      ask = punchOutAsk(true, todayRow.dcr?.status ?? null, leaveToday);
    } catch {
      // Keep the last known report. A failed refresh still asks before punching out.
    }
    if (ask === 'submit_dcr') {
      Alert.alert('Punch out', PUNCH_OUT_SUBMIT, [
        { text: 'Not now', style: 'cancel' },
        {
          text: "Open today's DCR",
          onPress: () =>
            router.push({
              pathname: '/dcr/form',
              params: dcrId ? { id: dcrId, date: today } : { date: today, new: '1' },
            }),
        },
      ]);
      return;
    }
    Alert.alert('Punch out', PUNCH_OUT_CONFIRM, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Punch out', style: 'destructive', onPress: () => void runPunch('punch_out') },
    ]);
  }

  const done = target?.done ?? 0;
  const total = target?.total ?? 0;
  const hasPlan = target?.hasPlanTarget ?? false;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const segCount = hasPlan ? Math.max(total, 1) : Math.max(done, 1);
  const segments = Array.from({ length: segCount }, (_, i) => i < done);
  const statusLine = busy
    ? 'Getting location…'
    : !dutyKnown
      ? 'Checking today…'
      : onDuty && since
        ? `Since ${formatTime(since)}`
        : punchedInToday
          ? 'Punched out for today'
          : 'Not punched in';

  return (
    <View style={styles.canopy}>
      <View style={styles.sky} pointerEvents="none" />
      <View style={styles.identity}>
        <View style={styles.identityLeft}>
          <AppText variant="small" style={styles.onCanopyMuted}>
            {statusLine}
          </AppText>
          <AppText
            variant="name"
            style={styles.onCanopy}
            numberOfLines={1}
            accessibilityRole="header"
          >
            {name}
          </AppText>
          <AppText variant="small" style={styles.onCanopyMuted} numberOfLines={1}>
            {role}
          </AppText>
        </View>
        <View style={styles.identityRight}>
          <AppText variant="action" style={styles.onCanopy}>
            {formatDate(now).replace(/ \d{4}$/, '')}
          </AppText>
          <AppText variant="small" style={styles.onCanopyMuted}>
            Today
          </AppText>
        </View>
      </View>

      {punchGate.blocked && !onDuty ? (
        <AppText variant="small" style={styles.onCanopyMuted}>
          {`Submit ${punchGate.month}’s tour plan to punch in.`}
        </AppText>
      ) : null}
      <PunchButton
        punchedIn={onDuty}
        closed={!onDuty && (!dutyKnown || punchedInToday)}
        closedLabel={!dutyKnown && !punchedInToday ? 'Checking…' : 'Done for today'}
        onPress={onPress}
        loading={busy}
        disabled={
          !hydrated ||
          !dutyKnown ||
          (punchedInToday && !onDuty) ||
          ((leaveToday || punchGate.blocked) && !onDuty)
        }
      />
      {leaveToday && !onDuty ? (
        <AppText variant="small" style={styles.onCanopyMuted}>
          Punch in stays closed while leave covers today.
        </AppText>
      ) : null}

      <View style={styles.target}>
        <View style={styles.targetRow}>
          <AppText variant="action" style={styles.onCanopySoft}>
            Daily Target
          </AppText>
          <AppText variant="action" style={styles.onCanopy}>
            {hasPlan ? (
              <>
                {done} of {total} Visits{' '}
                <AppText variant="small" style={styles.onCanopyMuted}>
                  ({pct}%)
                </AppText>
              </>
            ) : (
              <AppText variant="small" style={styles.onCanopyMuted}>
                {done > 0
                  ? `${done} visit${done === 1 ? '' : 's'} today · No plan target`
                  : 'No plan target'}
              </AppText>
            )}
          </AppText>
        </View>
        <View style={styles.segments}>
          {segments.map((on, i) => (
            <View key={i} style={[styles.segment, on ? styles.segmentOn : styles.segmentOff]} />
          ))}
        </View>
        <View style={styles.targetRow}>
          <View style={styles.gps}>
            <Icon name="crosshairs-gps" size={14} color="#6EE7B7" />
            <AppText variant="small" style={styles.onCanopySoft} numberOfLines={1}>
              {busy ? 'Capturing GPS…' : `GPS · ${target?.cluster ?? '—'}`}
            </AppText>
          </View>
          <AppText variant="small" style={styles.onCanopy} numberOfLines={1}>
            {target?.stp ?? '—'}
          </AppText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  canopy: {
    backgroundColor: colors.canopy,
    marginHorizontal: -layout.gutter,
    paddingHorizontal: layout.gutter,
    paddingTop: spacing.sm,
    // Extra bottom so the overlapping sheet radius sits fully on teal (no white peek).
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  sky: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: '100%',
    height: 1000,
    backgroundColor: colors.canopy,
  },
  identity: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  identityLeft: { flex: 1, minWidth: 0 },
  identityRight: { alignItems: 'flex-end', gap: 2 },
  onCanopy: { color: colors.onNavy, fontFamily: fonts.bold },
  onCanopySoft: { color: 'rgba(255,255,255,0.95)' },
  onCanopyMuted: { color: colors.onSkyMuted },
  target: {
    backgroundColor: colors.canopyDeep,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.sm,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  segments: { flexDirection: 'row', gap: 6, height: 8 },
  segment: { flex: 1, borderRadius: radius.full },
  segmentOn: { backgroundColor: colors.onNavy },
  segmentOff: { backgroundColor: 'rgba(255,255,255,0.25)' },
  gps: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 },
});
