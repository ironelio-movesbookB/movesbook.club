import { SectionTabs } from '@/components/admin/app-settings/SectionTabs';

const TABS = [
  { href: '/admin/app-settings/feature/qualities', label: 'Qualities' },
  { href: '/admin/app-settings/feature/details-features', label: 'Details features' },
  { href: '/admin/app-settings/feature/testimonials', label: 'Testimonials' },
  { href: '/admin/app-settings/feature/version-details', label: 'Version details' },
];

export default function FeatureSectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-4xl">
      <SectionTabs
        title="Feature"
        description="Features screen sections: qualities, unlock list, testimonials, and plans."
        tabs={TABS}
      />
      {children}
    </div>
  );
}
