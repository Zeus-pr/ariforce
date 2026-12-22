import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import type { LegalBlock } from '@/lib/legal';
import { spacing } from '@/theme';

export function LegalText({ blocks }: { blocks: LegalBlock[] }) {
  return (
    <View style={styles.wrap}>
      {blocks.map((block) => (
        <View key={block.heading} style={styles.block}>
          <AppText variant="label">{block.heading}</AppText>
          {block.paragraphs.map((paragraph) => (
            <AppText key={paragraph} variant="body">
              {paragraph}
            </AppText>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.lg },
  block: { gap: spacing.sm },
});
