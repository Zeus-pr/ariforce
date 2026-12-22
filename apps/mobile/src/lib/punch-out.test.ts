/// <reference types="jest" />
import { PUNCH_IN_BUTTONS, PUNCH_IN_MESSAGE, PUNCH_IN_TITLE, punchOutAsk } from '@/lib/punch-out';

describe('punch out prompt', () => {
  it('asks to submit when there is no report or it is still a draft', () => {
    expect(punchOutAsk(true, null)).toBe('submit_dcr');
    expect(punchOutAsk(true, 'draft')).toBe('submit_dcr');
    expect(punchOutAsk(true, 'rejected')).toBe('submit_dcr');
  });

  it('asks for confirmation when today’s report is already submitted or approved', () => {
    expect(punchOutAsk(true, 'submitted')).toBe('confirm');
    expect(punchOutAsk(true, 'approved')).toBe('confirm');
  });

  it('asks for confirmation when today’s report has not loaded yet', () => {
    expect(punchOutAsk(false, undefined)).toBe('confirm');
  });

  it('asks for confirmation on a weekly off, when a DCR cannot be filed', () => {
    expect(punchOutAsk(true, null, true)).toBe('confirm');
    expect(punchOutAsk(true, 'draft', true)).toBe('confirm');
  });
});

describe('punch in greeting', () => {
  it('is a single OK button', () => {
    expect(PUNCH_IN_TITLE).toBe('You are punched in!');
    expect(PUNCH_IN_MESSAGE).toBe('Have a great day!');
    expect(PUNCH_IN_BUTTONS).toEqual([{ text: 'OK' }]);
  });
});
