import { TP_REMINDER_GAP_MS } from '@/lib/tp/month';

/** Last month's expenses are due by the 6th of this month, 11:59 pm IST. */
export const EXPENSE_DUE_DAY = 6;

const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );

export function prevYm(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  if (m === 1) return `${y! - 1}-12`;
  return `${y}-${String(m! - 1).padStart(2, '0')}`;
}

const monthTitle = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

export type ExpenseReminderStatus =
  'missing' | 'draft' | 'submitted' | 'approved' | 'rejected' | 'paid';

/** Reminder from the 1st through 11:59 pm on the 6th, while last month is still unsent. */
export function expenseReminder(args: {
  today: string;
  now: Date;
  status: ExpenseReminderStatus | null;
  lastDismissedAt: number | null;
}): { title: string; body: string } | null {
  if (
    args.status == null ||
    args.status === 'submitted' ||
    args.status === 'approved' ||
    args.status === 'paid'
  )
    return null;
  const day = Number(args.today.slice(8, 10));
  if (day > EXPENSE_DUE_DAY) return null;
  const end = new Date(
    `${args.today.slice(0, 7)}-${String(EXPENSE_DUE_DAY).padStart(2, '0')}T23:59:59.999+05:30`,
  );
  if (args.now.getTime() > end.getTime()) return null;
  if (
    args.lastDismissedAt != null &&
    args.now.getTime() - args.lastDismissedAt < TP_REMINDER_GAP_MS
  )
    return null;
  const owed = monthTitle(prevYm(args.today.slice(0, 7)));
  const due = `${EXPENSE_DUE_DAY} ${MONTHS[Number(args.today.slice(5, 7)) - 1]} ${args.today.slice(0, 4)}, 11:59 pm`;
  return {
    title: 'Expenses due',
    body: `Submit ${owed}’s expenses by ${due}.`,
  };
}
