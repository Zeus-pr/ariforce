import { Stack } from 'expo-router';
import { Linking, Pressable, StyleSheet } from 'react-native';
import { ScrollView } from '@/components/scroll';
import { AppText } from '@/components/app-text';
import { LegalText } from '@/components/legal-text';
import { useBottomSpace } from '@/components/floating-tab-bar';
import { PRIVACY, PUBLIC_DELETION_URL, PUBLIC_PRIVACY_URL } from '@/lib/legal';
import { colors, layout, spacing, touch } from '@/theme';

export default function PrivacyScreen() {
  const bottom = useBottomSpace();
  return (
    <>
      <Stack.Screen options={{ title: 'Privacy policy' }} />
      <ScrollView
        contentContainerStyle={{ padding: layout.gutter, paddingBottom: bottom, gap: spacing.lg }}
      >
        <LegalText blocks={PRIVACY} />
        <Pressable
          onPress={() => void Linking.openURL(PUBLIC_PRIVACY_URL)}
          accessibilityRole="link"
          accessibilityLabel="Open the public privacy notice"
          style={styles.link}
        >
          <AppText variant="label" style={styles.linkText}>
            Open the public notice
          </AppText>
        </Pressable>
        <Pressable
          onPress={() => void Linking.openURL(PUBLIC_DELETION_URL)}
          accessibilityRole="link"
          accessibilityLabel="Ask to delete an account"
          style={styles.link}
        >
          <AppText variant="label" style={styles.linkText}>
            Ask to delete an account
          </AppText>
        </Pressable>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: touch.min, justifyContent: 'center' },
  linkText: { color: colors.tealDeep },
});
