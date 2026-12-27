import { SectionTabs } from '@/components/admin/app-settings/SectionTabs';

const TABS = [
  { href: '/admin/app-settings/generals/home-content', label: 'Home content' },
  { href: '/admin/app-settings/generals/paywall', label: 'Paywall' },
  { href: '/admin/app-settings/generals/discount', label: 'Discount' },
  { href: '/admin/app-settings/generals/train-pro', label: 'TRAIN PRO' },
  { href: '/admin/app-settings/generals/images', label: 'Images' },
  { href: '/admin/app-settings/generals/videos', label: 'Videos' },
];

export default function GeneralsSectionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-5xl">
      <SectionTabs
        title="Generals"
        description="General settings not grouped under Home or Feature."
        tabs={TABS}
      />
      {children}
    </div>
  );
}
