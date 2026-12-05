import { DivisionsDesk } from '@/components/admin/divisions-desk';

export const metadata = { title: 'Divisions' };

export default function Page() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 sm:p-6">
      <DivisionsDesk />
    </div>
  );
}
