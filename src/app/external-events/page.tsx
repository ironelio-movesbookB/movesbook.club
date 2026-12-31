import { Suspense } from 'react';
import ExternalEventsPage from '@/components/events/ExternalEventsPage';

/** Opened by "See All" / "See others" in the EXTERNAL EVENTS sidebar. */
export default function ExternalEventsRoute() {
  return (
    <Suspense fallback={null}>
      <ExternalEventsPage />
    </Suspense>
  );
}
