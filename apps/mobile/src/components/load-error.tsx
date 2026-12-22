import { StyleSheet, View } from 'react-native';
import { AppText } from './app-text';
import { Button } from './button';
import { spacing } from '@/theme';

/** A failed load, centred, with one way to try again. */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.box}>
      <AppText variant="bodyMuted" style={styles.text}>
        {message}
      </AppText>
      <Button label="Try again" compact onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexGrow: 1,
    minHeight: 280,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  text: { textAlign: 'center' },
});
