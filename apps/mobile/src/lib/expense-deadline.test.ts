/// <reference types="jest" />
import { expenseReminder, prevYm } from '@/lib/expense-deadline';

describe('expense reminder', () => {
  const now = new Date('2026-12-03T10:00:00+05:30');

  it('names last month while the 6th is still ahead', () => {
    expect(prevYm('2026-12')).toBe('2026-11');
    expect(prevYm('2026-01')).toBe('2025-12');
    const note = expenseReminder({
      today: '2026-12-03',
      now,
      status: 'draft',
      lastDismissedAt: null,
    });
    expect(note?.body).toContain('November 2026');
    expect(note?.body).toContain('6 December 2026, 11:59 pm');
  });

  it('stays quiet once the claim is sent, and after the 6th', () => {
    expect(
      expenseReminder({ today: '2026-12-03', now, status: 'submitted', lastDismissedAt: null }),
    ).toBeNull();
    expect(
      expenseReminder({ today: '2026-12-03', now, status: 'paid', lastDismissedAt: null }),
    ).toBeNull();
    expect(
      expenseReminder({
        today: '2026-12-07',
        now: new Date('2026-12-07T09:00:00+05:30'),
        status: 'missing',
        lastDismissedAt: null,
      }),
    ).toBeNull();
  });
});
