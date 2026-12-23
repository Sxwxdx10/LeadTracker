'use client';

import { lazy, Suspense } from 'react';
import { useSimpleToast } from '@/components/ui/simple-toast-state';

const SimpleToastContainer = lazy(() =>
  import('@/components/ui/simple-toast').then((mod) => ({ default: mod.SimpleToastContainer }))
);

export function LazySimpleToastContainer() {
  const { toasts } = useSimpleToast();

  if (toasts.length === 0) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <SimpleToastContainer />
    </Suspense>
  );
}
