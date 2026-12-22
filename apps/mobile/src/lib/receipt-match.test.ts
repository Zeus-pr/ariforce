/// <reference types="jest" />
import { receiptsForLines } from '@/lib/expenses';

const row: {
  category: string;
  amount: string;
  note: string;
  lineId?: string;
  receiptIds?: string[];
  receipts?: string[];
} = { category: 'hotel', amount: '500', note: '' };
const line = {
  id: 'line-1',
  date: '2026-12-09',
  category: 'hotel',
  amount: 500,
  origin: 'manual' as const,
  attachments: [{ id: 'att-1', status: 'confirmed' }],
};

describe('draft receipt reload', () => {
  it('puts the saved receipt back on the expense row', () => {
    const [item] = receiptsForLines('2026-12-09', [row], [line]);
    expect(item?.lineId).toBe('line-1');
    expect(item?.receiptIds).toEqual(['att-1']);
    expect(item?.receipts).toEqual(['Receipt 1']);
  });

  it('leaves a row alone when that day has no receipt', () => {
    const [item] = receiptsForLines(
      '2026-12-09',
      [row],
      [{ ...line, attachments: [{ id: 'att-1', status: 'pending' }] }],
    );
    expect(item?.receipts).toBeUndefined();
    expect(item?.lineId).toBeUndefined();
  });

  it('keeps two receipts on two rows of the same amount', () => {
    const items = receiptsForLines(
      '2026-12-09',
      [row, { ...row }],
      [line, { ...line, id: 'line-2', attachments: [{ id: 'att-2', status: 'confirmed' }] }],
    );
    expect(items.map((i) => i.lineId)).toEqual(['line-1', 'line-2']);
    expect(items.map((i) => i.receiptIds)).toEqual([['att-1'], ['att-2']]);
  });
});
