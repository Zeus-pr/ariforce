import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';

export type CompanyHoliday = { date: string; name: string };

export function useCompanyHolidays(year: number) {
  return useQuery({
    queryKey: ['holidays', year],
    queryFn: ({ signal }) =>
      apiFetch<{ items: CompanyHoliday[] }>('/v1/holidays', { signal, query: { year } }),
  });
}

export function companyHolidayDates(holidays: readonly CompanyHoliday[] | undefined) {
  return new Set((holidays ?? []).map((holiday) => holiday.date.slice(0, 10)));
}
