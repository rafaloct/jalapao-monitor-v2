import { Suspense } from 'react';
import { TvKioskClient, TvKioskSkeleton } from '@/components/tv/TvKioskClient';

export default function TvKioskPage() {
  return (
    <Suspense fallback={<TvKioskSkeleton />}>
      <TvKioskClient />
    </Suspense>
  );
}
