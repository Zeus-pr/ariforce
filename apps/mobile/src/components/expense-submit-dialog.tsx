import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from './app-text';
import { Button } from './button';
import { colors, radius, spacing } from '@/theme';

/** Month claim submit: the confirm stays grey for 3 seconds. */
export function ExpenseSubmitDialog({
  visible,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [left, setLeft] = useState(3);
  useEffect(() => {
    if (!visible) return;
    setLeft(3);
    const t = setInterval(() => setLeft((n) => (n > 0 ? n - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable style={styles.card} onPress={() => {}}>
          <AppText variant="headline">Submit this month?</AppText>
          <AppText variant="body">
            You are about to submit the whole month’s expenses. It cannot be edited after this.
          </AppText>
          <View style={styles.row}>
            <Button label="Cancel" variant="secondary" onPress={onCancel} style={styles.flex} />
            <Button
              label={left > 0 ? `OK I understand (${left})` : 'OK I understand'}
              disabled={left > 0}
              onPress={onConfirm}
              style={styles.flex}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 42, 74, 0.4)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
