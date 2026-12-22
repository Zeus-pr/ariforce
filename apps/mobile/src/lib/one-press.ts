let until = 0;

/** Ignore a second tap that would open the same screen twice. */
export function onePress(fn?: () => void) {
  return () => {
    const now = Date.now();
    if (now < until) return;
    until = now + 700;
    fn?.();
  };
}
