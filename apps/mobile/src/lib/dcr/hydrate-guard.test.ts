/// <reference types="jest" />
import { ownDraftJustAppeared } from '@/lib/dcr/hydrate-guard';

const base = '2026-12-08|2026-12-08|||false|';

describe('own draft reload', () => {
  it('keeps the form when the first save turns an empty day into a draft', () => {
    expect(ownDraftJustAppeared(`${base}|`, `${base}|draft`)).toBe(true);
  });

  it('reloads when a day is unlocked, submitted, or the date changes', () => {
    expect(ownDraftJustAppeared(null, `${base}|draft`)).toBe(false);
    expect(ownDraftJustAppeared(`${base}|draft`, `${base}|draft`)).toBe(false);
    expect(ownDraftJustAppeared(`${base}|draft`, `${base}|submitted`)).toBe(false);
    expect(ownDraftJustAppeared(`${base}|`, `2026-12-08|2026-12-09|||false||draft`)).toBe(false);
    expect(
      ownDraftJustAppeared('2026-12-08|2026-12-08||false||', '2026-12-08|2026-12-08||true||draft'),
    ).toBe(false);
  });
});
