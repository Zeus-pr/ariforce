/** Same marks as the phone list. A doctor has five pins. A chemist or stockist has one. */
export function LockDots({
  kind,
  count,
}: {
  kind: 'doctors' | 'chemists' | 'stockists';
  count: number;
}) {
  const slots = kind === 'doctors' ? 5 : 1;
  const locked = Math.min(Math.max(count, 0), slots);
  const label =
    kind === 'doctors'
      ? `${locked} of ${slots} locations locked`
      : locked
        ? 'Location locked'
        : 'Location not locked';
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={label} title={label}>
      {Array.from({ length: slots }, (_, i) => (
        <span
          key={i}
          className={`size-2 rounded-full ${i < locked ? 'bg-emerald-600' : 'border border-slate-300 bg-white'}`}
        />
      ))}
    </span>
  );
}

export function lockCount(row: { activeLockCount?: number | null }) {
  return typeof row.activeLockCount === 'number' && row.activeLockCount > 0
    ? row.activeLockCount
    : 0;
}
