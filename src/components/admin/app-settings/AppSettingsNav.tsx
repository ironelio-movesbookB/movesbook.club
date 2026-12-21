'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Main sections of the App settings CMS (also listed in the System dashboard sidebar). */
export const APP_SETTINGS_SECTIONS = [
  { href: '/admin/app-settings/home', label: 'Home' },
  { href: '/admin/app-settings/feature', label: 'Feature' },
  { href: '/admin/app-settings/features-titles', label: 'Features titles' },
  { href: '/admin/app-settings/overview', label: 'Overview' },
  { href: '/admin/app-settings/colors', label: 'Colors' },
  { href: '/admin/app-settings/languages', label: 'Languages' },
  { href: '/admin/app-settings/generals', label: 'Generals' },
  { href: '/admin/app-settings/marketing', label: 'Marketing' },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppSettingsNav() {
  const pathname = usePathname() || '';
  return (
    <nav className="flex flex-wrap gap-1">
      {APP_SETTINGS_SECTIONS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={`rounded-lg px-3 py-2 text-sm transition ${
            isActive(pathname, link.href)
              ? 'bg-[#FF7800] font-medium text-black'
              : 'text-zinc-300 hover:bg-zinc-900 hover:text-white'
          }`}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
