'use client';

import { Suspense } from 'react';
import AnalyticsReport from './components/AnalyticsReport';

export default function AnalyticsPage() {
  return (
    <Suspense fallback={null}>
      <AnalyticsReport />
    </Suspense>
  );
}
