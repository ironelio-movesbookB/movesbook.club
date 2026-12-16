import { SectionTabs } from '@/components/admin/app-settings/SectionTabs';

const TABS = [
  { href: '/admin/app-settings/home/why-choose-me', label: 'Why choose me' },
  { href: '/admin/app-settings/home/statistics', label: 'Statistics' },
  { href: '/admin/app-settings/home/characteristics', label: 'Characteristics' },
  { href: '/admin/app-settings/home/faq', label: 'FAQ' },
];

export default function HomeSectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-4xl">
      <SectionTabs
        title="Home"
        description="Home screen content blocks shown on the mobile app."
        tabs={TABS}
      />
      {children}
    </div>
  );
}
