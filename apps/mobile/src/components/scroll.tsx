/* eslint-disable no-restricted-imports -- the one place the raw scroll views are wrapped */
import { forwardRef, useRef, type ComponentProps, type ElementRef } from 'react';
import { FlatList, ScrollView as RNScrollView, SectionList } from 'react-native';
import { KeyboardAwareScrollView as RNKeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useRegisterTabScroll } from '@/components/floating-tab-bar';

/**
 * App scroll views: no scroll indicators (this is an app, not a web page). Screens import
 * these instead of the react-native ones (ESLint enforces it), so new screens inherit the
 * default. A caller can still opt back in by passing the prop explicitly.
 */
const NO_BARS = {
  showsVerticalScrollIndicator: false,
  showsHorizontalScrollIndicator: false,
  // Fixed screens: no Android overscroll stretch, no iOS bounce. Pull-to-refresh is a
  // gesture-handler Pan (components/refresh.tsx), so it does not need overscroll.
  overScrollMode: 'never',
  bounces: false,
  alwaysBounceVertical: false,
} as const;

export const ScrollView = forwardRef<
  ElementRef<typeof RNScrollView>,
  ComponentProps<typeof RNScrollView>
>(function ScrollView(props, ref) {
  const inner = useRef<ElementRef<typeof RNScrollView>>(null);
  useRegisterTabScroll(() => inner.current?.scrollTo({ y: 0, animated: true }));
  return (
    <RNScrollView
      ref={(node) => {
        inner.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) ref.current = node;
      }}
      {...NO_BARS}
      {...props}
    />
  );
});

/** Room above the keyboard so the focused field, and the button under it, stay visible. */
const KEYBOARD_LIFT = 96;

export function KeyboardAwareScrollView({
  bottomOffset,
  ...props
}: ComponentProps<typeof RNKeyboardAwareScrollView>) {
  return (
    <RNKeyboardAwareScrollView
      {...NO_BARS}
      {...props}
      bottomOffset={Math.max(KEYBOARD_LIFT, bottomOffset ?? 0)}
    />
  );
}

export function List<T>(props: ComponentProps<typeof FlatList<T>>) {
  const inner = useRef<FlatList<T>>(null);
  useRegisterTabScroll(() => inner.current?.scrollToOffset({ offset: 0, animated: true }));
  return <FlatList<T> {...NO_BARS} {...props} ref={inner} />;
}

export function Sections<T, S>(props: ComponentProps<typeof SectionList<T, S>>) {
  return <SectionList<T, S> {...NO_BARS} {...props} />;
}
