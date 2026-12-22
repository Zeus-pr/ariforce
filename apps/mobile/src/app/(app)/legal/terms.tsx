import { Stack } from 'expo-router';
import { ScrollView } from '@/components/scroll';
import { LegalText } from '@/components/legal-text';
import { useBottomSpace } from '@/components/floating-tab-bar';
import { TERMS } from '@/lib/legal';
import { layout } from '@/theme';

export default function TermsScreen() {
  const bottom = useBottomSpace();
  return (
    <>
      <Stack.Screen options={{ title: 'Terms and conditions' }} />
      <ScrollView contentContainerStyle={{ padding: layout.gutter, paddingBottom: bottom }}>
        <LegalText blocks={TERMS} />
      </ScrollView>
    </>
  );
}
