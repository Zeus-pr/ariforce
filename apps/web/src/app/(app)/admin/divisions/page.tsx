import { DivisionsDesk } from '@/components/admin/divisions-desk';

export const metadata = { title: 'Divisions' };

export default function Page() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Divisions</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A division is a field force. People, products, and filed work stay with the division they
          were in. Doctors, chemists, and stockists stay one record and are assigned to a division.
        </p>
      </div>
      <DivisionsDesk />
    </div>
  );
}
