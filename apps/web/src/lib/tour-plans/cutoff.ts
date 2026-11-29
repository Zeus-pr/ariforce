/**
 * Tour-plan window: next calendar month only.
 * A missed deadline locks punch-in on the phone. It does not close this month.
 */
import { thisMonthIST } from '@/components/tour-plans/month';

const MONTH_NAMES =
  'January February March April May June July August September October November December'.split(
    ' ',
  );

/** YYYY-MM of the calendar month after `ym`. */
export function nextYmOf(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  let ny = y!;
  let nm = m! + 1;
  if (nm > 12) {
    nm = 1;
    ny += 1;
  }
  return `${ny}-${String(nm).padStart(2, '0')}`;
}

export function monthNameOf(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTH_NAMES[m! - 1]} ${y}`;
}

/** Returns an error string when `planYm` is not open for planning; null when OK. */
export function tpFutureMonthCutoffError(planYm: string): string | null {
  const currentYm = thisMonthIST();
  const nextYm = nextYmOf(currentYm);
  const planLabel = monthNameOf(planYm);
  const currLabel = monthNameOf(currentYm);

  if (planYm <= currentYm)
    return `Tour plans are for the next month only — ${planLabel} is not open (current month is ${currLabel}).`;
  if (planYm !== nextYm) return `Only ${monthNameOf(nextYm)} can be planned now.`;
  return null;
}

/** The next calendar month, which is the one that can be planned. */
export function tpOpenMonth(): string | null {
  const next = nextYmOf(thisMonthIST());
  return tpFutureMonthCutoffError(next) ? null : next;
}

/** True when empty days in this month should be greyed (not the open planning month). */
export function tpMonthNotPlannable(month: string): boolean {
  return !!tpFutureMonthCutoffError(month);
}
