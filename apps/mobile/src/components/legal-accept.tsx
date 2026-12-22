import { useState } from 'react';
import { StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { LegalText } from '@/components/legal-text';
import { ScrollView } from '@/components/scroll';
import { acceptLegal, PRIVACY, TERMS } from '@/lib/legal';
import { colors, layout, radius, spacing } from '@/theme';

const END_GAP = 32;

/** First open of this build: both writings, and I agree only after the end is reached. */
export function LegalAccept({ onAccepted }: { onAccepted: () => void }) {
  const insets = useSafeAreaInsets();
  const [reached, setReached] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewHeight, setViewHeight] = useState(0);

  function markEnd(contentHeight: number, offsetY: number, viewport: number) {
    if (contentHeight <= 0 || viewport <= 0) return;
    if (contentHeight <= viewport + END_GAP || offsetY + viewport >= contentHeight - END_GAP)
      setReached(true);
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    markEnd(contentSize.height, contentOffset.y, layoutMeasurement.height);
  }

  async function agree() {
    if (!reached || saving) return;
    setSaving(true);
    setError(null);
    try {
      await acceptLegal();
      onAccepted();
    } catch {
      setSaving(false);
      setError('Could not save your agreement. Try again.');
    }
  }

  return (
    <View
      style={[
        styles.backdrop,
        { paddingTop: insets.top + spacing.lg, paddingBottom: insets.bottom + spacing.lg },
      ]}
    >
      <View style={styles.card}>
        <View style={styles.intro}>
          <AppText variant="headline">Read before you continue</AppText>
          <AppText variant="bodyMuted">
            Scroll through the terms and the privacy notice. I agree turns on at the end.
          </AppText>
        </View>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.copy}
          showsVerticalScrollIndicator
          scrollEventThrottle={16}
          onLayout={(e) => setViewHeight(e.nativeEvent.layout.height)}
          onContentSizeChange={(_, height) => markEnd(height, 0, viewHeight)}
          onScroll={onScroll}
          onMomentumScrollEnd={onScroll}
        >
          <LegalText blocks={TERMS} />
          <LegalText blocks={PRIVACY} />
        </ScrollView>
        <View style={styles.footer}>
          {error ? (
            <AppText variant="small" style={styles.error}>
              {error}
            </AppText>
          ) : null}
          <Button
            label="I agree"
            loading={saving}
            loadingLabel="Saving…"
            disabled={!reached}
            onPress={() => void agree()}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.scrim,
  },
  card: {
    flexShrink: 1,
    maxHeight: '100%',
    height: '78%',
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  flex: { flex: 1 },
  intro: {
    paddingHorizontal: layout.gutter,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    gap: spacing.xs,
  },
  copy: {
    paddingHorizontal: layout.gutter,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.xl,
  },
  footer: {
    paddingHorizontal: layout.gutter,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.separator,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  error: { color: colors.danger },
});
