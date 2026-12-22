/// <reference types="jest" />
import { birthdayLines, birthdayNote, notificationHref, type Notif } from '@/lib/notifications';

describe('notificationHref', () => {
  it('opens one doctor from a date reminder', () => {
    expect(
      notificationHref({
        type: 'doctor.occasion',
        entityType: 'doctor',
        entityId: 'doc-1',
      }),
    ).toEqual({ pathname: '/masters/[kind]/[id]', params: { kind: 'doctors', id: 'doc-1' } });
  });

  it('leaves a company message on the notification list', () => {
    expect(
      notificationHref({
        type: 'company.message',
        entityType: null,
        entityId: null,
      }),
    ).toBeNull();
  });

  it('keeps six names and counts the rest', () => {
    const body = [
      'Dr Rao: anniversary in 4 days',
      'Akash Nayak: birthday today',
      'Dr Sharma: birthday tomorrow',
      'A: birthday in 2 days',
      'B: birthday in 3 days',
      'C: birthday in 5 days',
      'D: birthday in 5 days',
      '+2 more',
    ].join('\n');
    const card = birthdayLines(body);
    expect(card.lines[0]).toEqual({ name: 'Akash Nayak', kind: 'birthday', when: 'today' });
    expect(card.lines).toHaveLength(6);
    expect(card.more).toBe(3);
  });

  it('picks an unread birthday over an older doctor date', () => {
    const note = (type: string, body: string, createdAt: string, readAt: string | null): Notif =>
      ({
        id: createdAt,
        type,
        title: 'Birthdays',
        body,
        entityType: null,
        entityId: null,
        data: null,
        readAt,
        createdAt,
      }) as Notif;
    expect(
      birthdayNote([
        note('doctor.occasion', 'Dr Rao: anniversary in 4 days', '2026-12-01', null),
        note('employee.birthday', 'Akash Nayak: birthday today', '2026-12-02', null),
        note('employee.birthday', 'Old: birthday today', '2026-12-03', '2026-12-03'),
      ])?.id,
    ).toBe('2026-12-02');
  });

  it('opens that day of the DCR when a correction carries the date', () => {
    expect(
      notificationHref({
        type: 'dcr_unlock.approved',
        entityType: 'approval_request',
        entityId: 'req-1',
        data: { date: '2026-11-06' },
      }),
    ).toEqual({ pathname: '/dcr/form', params: { date: '2026-11-06' } });
  });
});
