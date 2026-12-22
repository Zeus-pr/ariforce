/// <reference types="jest" />
import type { CheckIn, Dcr } from '@ariforce/contracts';
import { monthBounds, outletVisits, visitChips, visitWhen } from '@/lib/outlet-activity';

const call = {
  id: 'c1',
  outletKind: 'doctor' as const,
  outletId: 'doc',
  checkInId: 'pin',
  jointWorkUserIds: ['u2'],
  productsDetailed: [
    { productId: 'p1', order: 2 },
    { productId: 'p2', order: 1 },
  ],
  samples: [{ productId: 'p2', quantity: 2 }],
  pob: [],
  rcpa: [],
  remarks: 'Asked for the new strip',
  presentationOpenedAt: null,
  calledAt: '2026-11-21T05:50:00.000Z',
};

function report(over: Partial<Dcr> & { calls?: Dcr['calls'] }): Dcr {
  return {
    id: 'd1',
    userId: 'u1',
    date: '2026-11-21',
    status: 'approved',
    calls: [call],
    ...over,
  } as Dcr;
}

describe('outlet visits', () => {
  it('keeps who went, the time, the products and the person with them', () => {
    const visits = outletVisits(
      'doctor',
      'doc',
      [report({})],
      [
        {
          id: 'pin',
          userId: 'u1',
          outletKind: 'doctor',
          outletId: 'doc',
          capturedAt: '2026-11-21T05:50:00.000Z',
          inFence: true,
        } as CheckIn,
      ],
    );
    expect(visits).toHaveLength(1);
    expect(visits[0]).toMatchObject({
      userId: 'u1',
      time: '11:20',
      productIds: ['p2', 'p1'],
      withUserIds: ['u2'],
      samples: 2,
      remarks: 'Asked for the new strip',
    });
    expect(visitWhen(visits[0]!, ['Soumyajit Sen'], 1)).toContain('11:20 · with Soumyajit Sen');
    expect(visitChips(visits[0]!, (id) => (id === 'p2' ? 'CALPOL' : 'ARIPIX'))).toEqual([
      { key: 'p-p2', label: 'CALPOL', tone: 'plain' },
      { key: 'p-p1', label: 'ARIPIX', tone: 'plain' },
      { key: 's-p2-0', label: 'Sample CALPOL × 2', tone: 'sample' },
    ]);
  });

  it('keeps a second person’s check-in on the same day, and says worked alone', () => {
    const visits = outletVisits(
      'doctor',
      'doc',
      [report({})],
      [
        {
          id: 'pin',
          userId: 'u1',
          outletKind: 'doctor',
          outletId: 'doc',
          capturedAt: '2026-11-21T05:50:00.000Z',
          inFence: true,
        } as CheckIn,
        {
          id: 'pin2',
          userId: 'u3',
          outletKind: 'doctor',
          outletId: 'doc',
          capturedAt: '2026-11-21T10:35:00.000Z',
          inFence: false,
        } as CheckIn,
      ],
    );
    expect(visits.map((v) => v.userId)).toEqual(['u3', 'u1']);
    expect(visits[0]?.time).toBe('16:05');
    expect(visitWhen(visits[0]!, [], visits[0]!.withUserIds.length)).toContain('worked alone');
    expect(visitWhen(visits[1]!, [], visits[1]!.withUserIds.length)).not.toContain('worked alone');
  });

  it('leaves drafts and rejected reports out', () => {
    const visits = outletVisits(
      'chemist',
      'ch',
      [report({ status: 'draft', calls: [{ ...call, outletKind: 'chemist', outletId: 'ch' }] })],
      [],
    );
    expect(visits).toEqual([]);
  });

  it('bounds a month, including a leap February', () => {
    expect(monthBounds(2026, 10)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(monthBounds(2024, 1)).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  });
});
