/**
 * The DCR form fills itself once. The fill key includes the day's report status, so the first
 * save (empty → draft) changes the key. Reloading then drops the id, and the next save creates
 * a second draft. This is that one transition: same day, same lock, status just became draft.
 */
export function ownDraftJustAppeared(prevKey: string | null, nextKey: string): boolean {
  if (!prevKey) return false;
  const prevCut = prevKey.lastIndexOf('|');
  const nextCut = nextKey.lastIndexOf('|');
  if (prevCut < 0 || nextCut < 0) return false;
  return (
    prevKey.slice(0, prevCut) === nextKey.slice(0, nextCut) &&
    prevKey.slice(prevCut + 1) === '' &&
    nextKey.slice(nextCut + 1) === 'draft'
  );
}
