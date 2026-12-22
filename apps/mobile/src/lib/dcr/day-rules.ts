/** A day holds the open report plus at most one more. */
export const MAX_DAY_SECTIONS = 2;

/** Same doctor, chemist, or stockist already sits on this day, in either report. */
export function outletAlreadyOnDay(
  sections: { calls: { clientId: string; kind: string; outletId: string }[] }[],
  kind: string,
  outletId: string,
  exceptClientId: string,
) {
  if (!outletId) return false;
  return sections.some((section) =>
    section.calls.some(
      (row) => row.clientId !== exceptClientId && row.kind === kind && row.outletId === outletId,
    ),
  );
}
