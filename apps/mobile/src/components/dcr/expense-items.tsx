import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { SelectSheet } from '@/components/masters/select-sheet';
import { TextField } from '@/components/text-field';
import {
  DCR_EXPENSE_CATEGORIES,
  expenseAmount,
  expenseOutcome,
  sendableExpenses,
  type DcrExpenseItem,
} from '@/lib/dcr/v2-adapter';
import {
  CATEGORY_LABEL,
  ensureClaim,
  expenseMessage,
  monthOf,
  receiptUrl,
  uploadExpenseReceipt,
} from '@/lib/expenses';
import { apiFetch } from '@/lib/api';
import { pickDocument, pickPhoto } from '@/lib/file-pickers';
import { colors, radius, spacing, touch } from '@/theme';
import { dcrStyles, Field } from './field';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

async function openReceipt(attId: string) {
  try {
    const url = await receiptUrl(attId);
    await Linking.openURL(url);
  } catch (e) {
    Alert.alert('Receipt', expenseMessage(e));
  }
}
let seq = 0;
const newItem = (): DcrExpenseItem => ({
  id: `x${Date.now()}${seq++}`,
  category: '',
  amount: '',
  note: '',
});

/** One full-width expense: category, amount, then note. Same boxes as the rest of the day form. */
export function ExpenseItems({
  value,
  date,
  readOnly,
  onChange,
}: {
  value: DcrExpenseItem[];
  date: string;
  readOnly: boolean;
  onChange: (v: DcrExpenseItem[]) => void;
}) {
  const [pickFor, setPickFor] = useState<string | null>(null);
  const ok = sendableExpenses(value);
  const total = ok.reduce((a, i) => a + expenseAmount(i.amount)!, 0);
  const set = (id: string, patch: Partial<DcrExpenseItem>) =>
    onChange(value.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  async function addFile(item: DcrExpenseItem, camera: boolean | 'doc') {
    const amount = expenseAmount(item.amount);
    if (!item.category || !amount) {
      Alert.alert('Expense', 'Choose a category and an amount before adding a receipt.');
      return;
    }
    try {
      const file = camera === 'doc' ? await pickDocument() : await pickPhoto(camera);
      if (!file) return;
      const lineId = await uploadExpenseReceipt(
        date,
        { category: item.category, amount, note: item.note, lineId: item.lineId },
        file,
      );
      set(item.id, {
        lineId,
        receipts: [...(item.receipts ?? []), file.name],
      });
    } catch (e) {
      Alert.alert('Receipt', e instanceof Error ? e.message : 'Could not upload.');
    }
  }
  return (
    <View style={dcrStyles.section}>
      <AppText variant="label">Expenses{ok.length ? ` · ${inr(total)}` : ''}</AppText>
      {value.map((i, index) => (
        <View key={i.id} style={styles.item}>
          <View style={styles.itemHead}>
            <AppText variant="label" style={styles.itemTitle}>
              {value.length > 1 ? `Expense ${index + 1}` : 'Expense'}
            </AppText>
            {readOnly ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove expense"
                hitSlop={8}
                onPress={() => {
                  if (i.lineId) {
                    void ensureClaim(monthOf(date))
                      .then((claim) =>
                        apiFetch<void>(`/v1/expense-claims/${claim.id}/lines/${i.lineId}`, {
                          method: 'DELETE',
                        }),
                      )
                      .catch(() => undefined);
                  }
                  onChange(value.filter((x) => x.id !== i.id));
                }}
                style={styles.remove}
              >
                <Icon name="trash-can-outline" size={18} color={colors.danger} />
              </Pressable>
            )}
          </View>
          <Field
            label={value.length > 1 ? `Category ${index + 1}` : 'Category'}
            value={i.category ? CATEGORY_LABEL[i.category] : undefined}
            placeholder="Choose"
            onPress={readOnly ? undefined : () => setPickFor(i.id)}
          />
          <TextField
            label="Amount (₹)"
            value={i.amount}
            onChangeText={(amount) => set(i.id, { amount: amount.replace(/[^\d.]/g, '') })}
            keyboardType="decimal-pad"
            editable={!readOnly}
            error={i.amount && !expenseAmount(i.amount) ? 'Enter an amount.' : undefined}
            maxLength={10}
          />
          <TextField
            label="Note (optional)"
            value={i.note}
            onChangeText={(note) => set(i.id, { note })}
            editable={!readOnly}
            maxLength={300}
          />
          {readOnly ? null : (
            <View style={styles.files}>
              <ReceiptButton icon="camera" label="Camera" onPress={() => void addFile(i, true)} />
              <ReceiptButton
                icon="image-outline"
                label="Library"
                onPress={() => void addFile(i, false)}
              />
              <ReceiptButton
                icon="file-document-outline"
                label="File"
                onPress={() => void addFile(i, 'doc')}
              />
            </View>
          )}
          {i.receipts?.map((name, n) => {
            const attId = i.receiptIds?.[n];
            const label = (
              <AppText variant="small" numberOfLines={1} style={attId ? styles.receipt : undefined}>
                {name}
              </AppText>
            );
            if (!attId) return <View key={`${i.id}-${n}`}>{label}</View>;
            return (
              <Pressable
                key={attId}
                accessibilityRole="link"
                onPress={() => void openReceipt(attId)}
              >
                {label}
              </Pressable>
            );
          })}
        </View>
      ))}
      {readOnly ? null : (
        <Pressable
          accessibilityRole="button"
          onPress={() => onChange([...value, newItem()])}
          style={styles.add}
        >
          <Icon name="plus" size={18} color={colors.navy} />
          <AppText variant="action">Add expense</AppText>
        </Pressable>
      )}
      <SelectSheet
        visible={!!pickFor}
        title="Category"
        options={DCR_EXPENSE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
        value={value.find((i) => i.id === pickFor)?.category || null}
        onPick={(v) => pickFor && v && set(pickFor, { category: v as DcrExpenseItem['category'] })}
        onClose={() => setPickFor(null)}
      />
    </View>
  );
}

/** Read-only "Added to expenses: ₹X (n items)" from the server's outcome only; opens the claim. */
export function DcrExpenseChip({ dcr }: { dcr: object }) {
  const router = useRouter();
  const out = expenseOutcome(dcr);
  if (out?.kind !== 'linked') return null;
  const { claimId: id, total, count } = out;
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/expenses/[id]', params: { id } })}
      style={styles.chip}
    >
      <AppText variant="small" style={styles.chipText}>
        {`Added to expenses: ${inr(total)} (${count} item${count === 1 ? '' : 's'})`}
      </AppText>
      <Icon name="chevron-right" size={16} color={colors.teal} />
    </Pressable>
  );
}

function ReceiptButton({
  icon,
  label,
  onPress,
}: {
  icon: 'camera' | 'image-outline' | 'file-document-outline';
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.file}
    >
      <Icon name={icon} size={20} color={colors.navy} />
      <AppText variant="small">{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1.5,
    borderColor: colors.teal,
    backgroundColor: colors.surface,
  },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  itemTitle: { flex: 1 },
  files: { flexDirection: 'row', gap: spacing.sm },
  file: {
    flex: 1,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.separator,
    backgroundColor: colors.ground,
  },
  remove: {
    width: touch.min,
    height: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: touch.min,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.separator,
    backgroundColor: colors.surface,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.teal,
  },
  chipText: { color: colors.navy },
  receipt: { color: colors.tealDeep },
});
