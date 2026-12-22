import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { AppText } from '../app-text';
import { Icon, type IconName } from '../icon';
import { PressableScale } from '../pressable-scale';
import { canOpenFeature, type FeatureKey } from '@/lib/features';
import { isApprover } from '@/lib/roles';
import { colors, fonts, radius, shadows, spacing } from '@/theme';

const ACTIONS: {
  key: FeatureKey;
  label: string;
  icon: IconName;
  face: string;
}[] = [
  { key: 'dcr', label: 'DCR Entry', icon: 'file-document-outline', face: colors.tealDeep },
  { key: 'tour-plan', label: 'Tour Plan', icon: 'map-outline', face: colors.info },
  { key: 'pob', label: 'POB', icon: 'cart-outline', face: colors.success },
  { key: 'approvals', label: 'Approvals', icon: 'check-decagram-outline', face: colors.danger },
  { key: 'expenses', label: 'Expense', icon: 'receipt-text-outline', face: colors.warn },
];

const GAP = spacing.sm;

/** Home quick actions. */
export function QuickActions({
  onOpen,
  roles,
  waiting = 0,
}: {
  onOpen: (feature: FeatureKey) => void;
  roles: readonly string[];
  /** Waiting approvals. Approvals takes the POB slot for a manager. */
  waiting?: number;
}) {
  // Measure the container (not the window) so tiles fill the column; 4 across on wide screens.
  const [w, setW] = useState(0);
  const cols = w >= 560 ? 4 : 2;
  const tileW = w > 0 ? Math.floor((w - GAP * (cols - 1)) / cols) : undefined;
  const approver = isApprover(roles);
  const items = ACTIONS.filter((a) => {
    if (a.key === 'approvals') return approver;
    if (a.key === 'pob' && approver) return false;
    return canOpenFeature(a.key, roles);
  });

  return (
    <View style={styles.wrap}>
      <AppText variant="chip" style={styles.section}>
        QUICK ACTIONS
      </AppText>
      <View style={styles.grid} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        {items.map((a) => {
          const alert = a.key === 'approvals' && waiting > 0;
          return (
            <Blink key={a.key} on={alert} style={tileW ? { width: tileW } : styles.pending}>
              <PressableScale
                onPress={() => onOpen(a.key)}
                accessibilityLabel={
                  a.key === 'approvals' ? `Approvals. ${waiting} waiting.` : a.label
                }
                containerStyle={styles.fill}
                style={[styles.tile, { backgroundColor: a.face }]}
                pressedStyle={styles.tilePressed}
              >
                <Icon name={a.icon} size={28} color={colors.onNavy} />
                <View style={styles.copy}>
                  <AppText variant="action" style={styles.title} numberOfLines={1}>
                    {a.label}
                  </AppText>
                </View>
              </PressableScale>
            </Blink>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  section: {
    color: colors.subtle,
    fontFamily: fonts.bold,
    letterSpacing: 0.6,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  tile: {
    height: 88,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderTopWidth: 1,
    borderTopColor: colors.onNavyEdge,
    boxShadow: shadows.button,
    padding: spacing.md,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  tilePressed: { boxShadow: shadows.buttonPressed },
  pending: { opacity: 0 },
  fill: { width: '100%' },
  copy: { alignItems: 'center', gap: 2 },
  title: { color: colors.onNavy, fontFamily: fonts.bold, fontSize: 14 },
});

/** Pulses the whole tile while approvals are waiting. */
function Blink({
  on,
  style,
  children,
}: {
  on: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!on || reduce) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.35, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on, opacity, reduce]);
  if (!on || reduce) return <View style={style}>{children}</View>;
  return (
    <Animated.View style={[style, { opacity }]} pointerEvents="box-none">
      {children}
    </Animated.View>
  );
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
