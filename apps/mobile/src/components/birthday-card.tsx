/**
 * Birthday and doctor-date notes as one card when the app opens.
 * OK marks that note read. The tour-plan reminder waits until this card is gone.
 */
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { TpReminder } from '@/components/tp-reminder';
import { apiFetch } from '@/lib/api';
import { birthdayLines, birthdayNote, useMarkRead, type Notif } from '@/lib/notifications';
import { colors, fonts, radius, spacing } from '@/theme';

export function OpeningReminders() {
  const notes = useQuery({
    queryKey: ['notifications', 'occasions'],
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      apiFetch<{ items: Notif[] }>('/v1/notifications', {
        signal,
        query: { limit: 30, unreadOnly: 'true' },
      }),
  });
  const mark = useMarkRead();
  const [hidden, setHidden] = useState<string | null>(null);
  const { refetch } = notes;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => sub.remove();
  }, [refetch]);

  if (notes.isPending) return null;
  const note = birthdayNote(notes.data?.items ?? []);
  if (note && note.id !== hidden && birthdayLines(note.body).lines.length) {
    return (
      <BirthdayCard
        title={note.title}
        body={note.body}
        onOk={() => {
          setHidden(note.id);
          mark.mutate(note.id);
        }}
      />
    );
  }
  return <TpReminder />;
}

function BirthdayCard({ title, body, onOk }: { title: string; body: string; onOk: () => void }) {
  const card = birthdayLines(body);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onOk} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onOk}>
        <Pressable style={styles.card} onPress={() => {}}>
          <AppText variant="headline">{title}</AppText>
          <View style={styles.lines}>
            {card.lines.map((line) => (
              <View key={`${line.name}:${line.when}`} style={styles.line}>
                <AppText variant="label" style={styles.name} numberOfLines={1}>
                  {line.name}
                </AppText>
                <AppText variant="small">
                  {line.kind} {line.when}
                </AppText>
              </View>
            ))}
            {card.more > 0 ? (
              <AppText variant="small">{card.more} more in notifications</AppText>
            ) : null}
          </View>
          <Button label="OK" variant="teal" onPress={onOk} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.md,
  },
  lines: { gap: spacing.sm },
  line: { gap: 2 },
  name: { color: colors.tealDeep, fontFamily: fonts.semibold },
});
