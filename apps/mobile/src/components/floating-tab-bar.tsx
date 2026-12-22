import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as Haptics from 'expo-haptics';
import { Watermark } from './watermark';
import { useFocusEffect, type Tabs as TabsType } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolateColor,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { type IconName } from './icon';
import { canBlur, getBlurKit } from '@/lib/blur';
import { getGlassKit, type GlassKit } from '@/lib/glass';
import {
  colors,
  glass,
  iconSize,
  layout,
  radius,
  shadows,
  sizes,
  spacing,
  tabLabel,
  touch,
} from '@/theme';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof TabsType>['tabBar']>>[0];
type TargetRef = RefObject<ComponentRef<typeof View> | null>;

export type TabMeta = {
  /** Short word shown in the bar ("Plans"). */
  label: string;
  /** Full name for screen readers ("Tour Plan"); the screen title stays the full name too. */
  a11yLabel: string;
  icon: IconName;
  iconActive: IconName;
};

type TabBarState = {
  /** Android: the focused scene's BlurTargetView (what the blur samples), with a change counter. */
  target: { ref: TargetRef; id: number } | null;
  setTarget: (ref: TargetRef) => void;
  /** The focused tab's scroller. A second tap on that tab brings it back to the top. */
  scroller: RefObject<(() => void) | null>;
  registerScroller: (fn: (() => void) | null) => void;
};

/** Non-null inside the tab navigator: screens there pad for the floating bar. */
const TabBarContext = createContext<TabBarState | null>(null);

export function TabBarProvider({ children }: { children: ReactNode }) {
  const [target, setTargetState] = useState<TabBarState['target']>(null);
  const scroller = useRef<(() => void) | null>(null);
  const setTarget = useCallback(
    (ref: TargetRef) => setTargetState((t) => (t?.ref === ref ? t : { ref, id: (t?.id ?? 0) + 1 })),
    [],
  );
  const registerScroller = useCallback((fn: (() => void) | null) => {
    scroller.current = fn;
  }, []);
  const value = useMemo(
    () => ({ target, setTarget, scroller, registerScroller }),
    [target, setTarget, registerScroller],
  );
  return <TabBarContext.Provider value={value}>{children}</TabBarContext.Provider>;
}

/** Focused tab scroll views call this so a second tap on their tab returns to the top. */
export function useRegisterTabScroll(scroll: () => void) {
  const ctx = useContext(TabBarContext);
  const scrollRef = useRef(scroll);
  scrollRef.current = scroll;
  useFocusEffect(
    useCallback(() => {
      if (!ctx) return;
      const fn = () => scrollRef.current();
      ctx.registerScroller(fn);
      return () => {
        if (ctx.scroller.current === fn) ctx.registerScroller(null);
      };
    }, [ctx]),
  );
}

/**
 * Wrap each tab screen: full height on the ground colour, so content scrolls behind the bar. On
 * Android, when the binary has expo-blur's BlurTargetView, the scene is one and registers itself
 * as the blur target while focused; otherwise it is a plain View (never a missing native view).
 */
export function TabScene({ children }: { children: ReactNode }) {
  const Target = getBlurKit()?.BlurTargetView ?? null;
  const ref = useRef<ComponentRef<typeof View>>(null);
  const setTarget = useContext(TabBarContext)?.setTarget;
  useFocusEffect(
    useCallback(() => {
      if (Target) setTarget?.(ref);
    }, [Target, setTarget]),
  );
  if (!Target)
    return (
      <View style={styles.scene}>
        <Watermark />
        {children}
      </View>
    );
  return (
    <Target ref={ref} style={styles.scene}>
      <Watermark />
      {children}
    </Target>
  );
}

const PILL_STRETCH = 0.18;
const PILL_GLIDE = { duration: 560, dampingRatio: 1, overshootClamping: true };

function tabIndexAt(x: number, slot: number, count: number) {
  'worklet';
  if (slot <= 0 || count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor(x / slot)));
}

function selectionTick() {
  Haptics.selectionAsync().catch(() => {});
}

/** Bar's distance from the bottom edge: above the home indicator / gesture bar, never flush. */
const barBottom = (safeBottom: number) => Math.max(safeBottom, spacing.sm) + layout.tabBarLift;

/**
 * Bottom padding for scroll content so the last item clears the floating bar (inside tabs) or
 * the safe area (pushed screens). Always ends with one section gap of air.
 */
export function useBottomSpace() {
  const insets = useSafeAreaInsets();
  const inTabs = useContext(TabBarContext) !== null;
  return inTabs
    ? barBottom(insets.bottom) + sizes.tabBar + layout.section
    : insets.bottom + layout.section;
}

/** iOS "Reduce Transparency" (Android always reports false). */
function useReduceTransparency() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceTransparencyEnabled()
      .then((v) => alive && setOn(v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setOn);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return on;
}

/**
 * The bar's background, never a native view the binary lacks:
 * - iOS with expo-blur in the binary: native blur + white wash.
 * - Android with ExpoBlurView + ExpoBlurTargetView: Dimezis blur of the focused scene.
 * - Otherwise (Expo Go or a build without expo-blur, or Android before the scene registers):
 *   "frosted" translucent white. iOS Reduce Transparency: solid white.
 */
function Glass({ liquid }: { liquid: GlassKit | null }) {
  const target = useContext(TabBarContext)?.target ?? null;
  const solid = useReduceTransparency();
  const kit = getBlurKit();
  if (solid) return <View style={[styles.fill, styles.solid]} />;
  if (liquid) {
    const { GlassView, GlassContainer } = liquid;
    return (
      <GlassContainer pointerEvents="none" style={styles.fill} spacing={12}>
        <GlassView style={styles.glassFill} glassEffectStyle="regular" colorScheme="light" />
      </GlassContainer>
    );
  }
  const android = Platform.OS === 'android';
  if (!kit || !canBlur() || (android && !target)) {
    return <View style={[styles.fill, styles.fallback]} />;
  }
  const { BlurView } = kit;
  return (
    <BlurView
      key={android ? target?.id : undefined}
      tint={glass.tint}
      intensity={glass.intensity}
      blurMethod={android ? 'dimezisBlurView' : undefined}
      blurTarget={android ? target?.ref : undefined}
      style={[styles.fill, styles.round]}
    >
      <View style={[styles.fill, styles.tint]} />
    </BlurView>
  );
}

const AnimatedIcon = Animated.createAnimatedComponent(MaterialCommunityIcons);

/** Teal follows the pill: full canopy on the slot it covers, gray one slot away. */
function tabTint(position: number, index: number, slot: number) {
  'worklet';
  if (slot <= 0) return colors.subtle;
  return interpolateColor(
    position,
    [(index - 1) * slot, index * slot, (index + 1) * slot],
    [colors.subtle, colors.canopy, colors.subtle],
  );
}

/** 1 when the pill is on this tab, 0 when it has reached a neighbour. */
function tabPresence(position: number, index: number, slot: number) {
  'worklet';
  if (slot <= 0) return 0;
  return Math.max(0, 1 - Math.abs(position - index * slot) / slot);
}

function TabItem({
  index,
  slot,
  x,
  meta,
  focused,
  onPress,
  onLongPress: _onLongPress,
}: {
  index: number;
  slot: number;
  x: SharedValue<number>;
  meta: TabMeta;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const outlineColor = useAnimatedProps(() => ({ color: tabTint(x.value, index, slot) }));
  const fillColor = useAnimatedProps(() => ({ color: tabTint(x.value, index, slot) }));
  const outlineStyle = useAnimatedStyle(() => ({
    opacity: 1 - tabPresence(x.value, index, slot),
  }));
  const fillStyle = useAnimatedStyle(() => ({ opacity: tabPresence(x.value, index, slot) }));
  const labelStyle = useAnimatedStyle(() => ({ color: tabTint(x.value, index, slot) }));

  return (
    <View
      accessible
      accessibilityRole="tab"
      accessibilityLabel={meta.a11yLabel}
      accessibilityState={{ selected: focused }}
      onAccessibilityTap={onPress}
      style={styles.hit}
    >
      <View style={styles.tab}>
        <View style={styles.iconSlot}>
          <AnimatedIcon
            name={meta.icon}
            size={iconSize.md}
            animatedProps={outlineColor}
            style={[styles.iconLayer, outlineStyle]}
          />
          <AnimatedIcon
            name={meta.iconActive}
            size={iconSize.md}
            animatedProps={fillColor}
            style={[styles.iconLayer, fillStyle]}
          />
        </View>
        <Animated.Text
          style={[styles.label, labelStyle]}
          numberOfLines={1}
          importantForAccessibility="no"
        >
          {meta.label}
        </Animated.Text>
      </View>
    </View>
  );
}

/**
 * Stitch Field Command bottom nav: floating frosted capsule, equal tabs, always-visible
 * labels, active tint = canopy teal, with a pill that springs to the selected tab.
 */
export function FloatingTabBar({
  state,
  emitter,
  navigateToTab,
  meta,
}: TabBarProps & { meta: Record<string, TabMeta> }) {
  const insets = useSafeAreaInsets();
  const routes = state.routes.filter((r) => meta[r.name]);
  const active = state.routes[state.index];
  const reduced = useReducedMotion();
  const [rowW, setRowW] = useState(0);
  const slot = routes.length > 0 ? rowW / routes.length : 0;
  const activeIdx = Math.max(
    0,
    routes.findIndex((r) => r.key === active?.key),
  );
  const liquid = Platform.OS === 'ios' ? getGlassKit() : null;
  const x = useSharedValue(0);
  const from = useSharedValue(0);
  const dest = useSharedValue(0);
  const slotSv = useSharedValue(0);
  const originX = useSharedValue(0);
  const countSv = useSharedValue(routes.length);
  const activeX = useSharedValue(0);
  const reducedSv = useSharedValue(!!reduced);

  function glide(to: number) {
    if (to === dest.value) return;
    from.value = x.value;
    dest.value = to;
    x.value = reduced ? to : withSpring(to, PILL_GLIDE);
  }
  function jump(to: number) {
    from.value = to;
    dest.value = to;
    x.value = to;
  }
  const placed = useRef(false);
  const rowRef = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    countSv.value = routes.length;
    activeX.value = activeIdx * slot;
    reducedSv.value = !!reduced;
    if (slot === 0) return;
    const to = activeIdx * slot;
    if (!placed.current || reduced) jump(to);
    else glide(to);
    placed.current = true;
  }, [activeIdx, slot, reduced, routes.length]);

  const scrollToTop = useContext(TabBarContext)?.scroller;
  const commit = useCallback(
    (index: number) => {
      const route = routes[index];
      const event = route
        ? emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          })
        : null;
      if (!route || route.key === active?.key || event?.defaultPrevented) {
        if (route && route.key === active?.key && !event?.defaultPrevented)
          scrollToTop?.current?.();
        const to = activeIdx * slot;
        from.value = x.value;
        dest.value = to;
        x.value = reduced ? to : withSpring(to, PILL_GLIDE);
        return;
      }
      navigateToTab(route.key);
    },
    [routes, active?.key, activeIdx, slot, reduced, emitter, navigateToTab, scrollToTop],
  );

  useAnimatedReaction(
    () => (slotSv.value <= 0 ? -1 : Math.round(x.value / slotSv.value)),
    (cur, prev) => {
      if (prev === null || prev < 0 || cur < 0 || cur === prev) return;
      scheduleOnRN(selectionTick);
    },
  );

  const barGesture = useMemo(() => {
    const at = (absoluteX: number) => {
      'worklet';
      return tabIndexAt(absoluteX - originX.value, slotSv.value, countSv.value);
    };
    const place = (i: number, velocity = 0) => {
      'worklet';
      const to = i * slotSv.value;
      from.value = x.value;
      dest.value = to;
      x.value = reducedSv.value ? to : withSpring(to, { ...PILL_GLIDE, velocity });
    };
    const tap = Gesture.Tap().onEnd((e, success) => {
      if (!success) return;
      const i = at(e.absoluteX);
      place(i);
      scheduleOnRN(commit, i);
    });
    const pan = Gesture.Pan()
      .activeOffsetX([-12, 12])
      .onUpdate((e) => {
        const s = slotSv.value;
        const max = Math.max(0, (countSv.value - 1) * s);
        const next = Math.min(max, Math.max(0, e.absoluteX - originX.value - s / 2));
        from.value = next;
        dest.value = next;
        x.value = next;
      })
      .onEnd((e, success) => {
        if (!success) return;
        const i = at(e.absoluteX);
        place(i, e.velocityX);
        scheduleOnRN(commit, i);
      });
    return Gesture.Exclusive(pan, tap);
  }, [commit]);

  const pillStyle = useAnimatedStyle(() => {
    const span = dest.value - from.value;
    const s = slotSv.value;
    const t = span === 0 ? 0 : Math.min(1, Math.max(0, (x.value - from.value) / span));
    const stretch =
      s <= 0 ? 1 : 1 + PILL_STRETCH * Math.sin(Math.PI * t) * Math.min(1, Math.abs(span) / s / 2);
    return { transform: [{ translateX: x.value }, { scaleX: stretch }] };
  });

  const lens =
    slot > 0 ? (
      liquid ? (
        <Animated.View pointerEvents="none" style={[styles.pill, { width: slot }, pillStyle]}>
          <liquid.GlassView
            style={styles.pillFill}
            glassEffectStyle="clear"
            isInteractive
            tintColor={colors.canopyPill}
            colorScheme="light"
          />
        </Animated.View>
      ) : (
        <Animated.View
          pointerEvents="none"
          style={[styles.pill, styles.pillWash, { width: slot }, pillStyle]}
        />
      )
    ) : null;

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: barBottom(insets.bottom) }]}>
      <View style={liquid ? styles.barGlass : styles.bar}>
        <Glass liquid={liquid} />
        <GestureDetector gesture={barGesture}>
          <View
            ref={rowRef}
            style={styles.row}
            accessibilityRole="tablist"
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              setRowW(w);
              slotSv.value = routes.length > 0 ? w / routes.length : 0;
              rowRef.current?.measureInWindow((px) => {
                originX.value = px;
              });
            }}
          >
            {lens}
            {routes.map((route, index) => {
              const m = meta[route.name];
              if (!m) return null;
              const focused = route.key === active?.key;
              return (
                <TabItem
                  key={route.key}
                  index={index}
                  slot={slot}
                  x={x}
                  meta={m}
                  focused={focused}
                  onPress={() => commit(index)}
                  onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                />
              );
            })}
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1, backgroundColor: colors.ground },
  wrap: { position: 'absolute', left: layout.tabBarInset, right: layout.tabBarInset },
  bar: {
    height: sizes.tabBar,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    borderRadius: radius.full,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.separator,
    boxShadow: shadows.floating,
    overflow: 'hidden',
  },
  barGlass: {
    height: sizes.tabBar,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    justifyContent: 'center',
    borderRadius: radius.full,
    borderCurve: 'continuous',
    boxShadow: shadows.floating,
  },
  fill: { ...StyleSheet.absoluteFill, borderRadius: radius.full },
  glassFill: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.full,
    borderCurve: 'continuous',
  },
  round: { overflow: 'hidden', borderCurve: 'continuous' },
  tint: { backgroundColor: colors.glassTint },
  solid: { backgroundColor: colors.surface },
  fallback: { backgroundColor: colors.glassFallback },
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
    borderCurve: 'continuous',
  },
  pillWash: { backgroundColor: colors.canopyPill },
  pillFill: { flex: 1, borderRadius: radius.full, borderCurve: 'continuous' },
  hit: { flex: 1, minHeight: touch.min, justifyContent: 'center', zIndex: 1 },
  tab: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 2,
  },
  iconSlot: { width: iconSize.md, height: iconSize.md },
  iconLayer: { position: 'absolute', left: 0, top: 0 },
  label: { ...tabLabel, fontSize: 10, lineHeight: 12 },
});
