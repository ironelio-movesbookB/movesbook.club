import { SectionTabs } from '@/components/admin/app-settings/SectionTabs';

const TABS = [
  { href: '/admin/app-settings/marketing', label: 'Overview' },
  { href: '/admin/app-settings/marketing/avatars', label: 'Avatars' },
  { href: '/admin/app-settings/marketing/reels', label: 'Reels' },
  { href: '/admin/app-settings/marketing/checks', label: 'Checks' },
];

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-7xl">
      <SectionTabs
        title="Marketing"
        description="Manage marketing media for Avatars, Reels, and Checks."
        tabs={TABS}
      />
      {children}
    </div>
  );
}
