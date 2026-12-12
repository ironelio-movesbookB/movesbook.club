'use client';

import { useEffect, useState } from 'react';
import HomepageUserBanner from '@/components/showcase/HomepageUserBanner';
import HomepageTestimonials from '@/components/showcase/HomepageTestimonials';

type Sections = {
  showProfiles: boolean;
  showTestimonials: boolean;
};

export default function HomepageShowcaseSections() {
  const [sections, setSections] = useState<Sections>({
    showProfiles: true,
    showTestimonials: true,
  });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/public/homepage-sections');
        const data = await res.json().catch(() => ({}));
        if (!cancelled && data.sections) {
          setSections({
            showProfiles: data.sections.showProfiles !== false,
            showTestimonials: data.sections.showTestimonials !== false,
          });
        }
      } catch {
        /* keep defaults */
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <div className="flex flex-col gap-6">
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  if (!sections.showProfiles && !sections.showTestimonials) return null;

  return (
    <div className="flex flex-col gap-6">
      {sections.showProfiles ? <HomepageUserBanner /> : null}
      {sections.showTestimonials ? <HomepageTestimonials /> : null}
    </div>
  );
}
