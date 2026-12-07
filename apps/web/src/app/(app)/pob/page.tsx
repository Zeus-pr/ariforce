import { Suspense } from 'react';
import { PobDesk } from '@/components/pob/pob-desk';

export const metadata = { title: 'POB' };

export default function Page() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 sm:p-6">
      <Suspense>
        <PobDesk />
      </Suspense>
    </div>
  );
}
