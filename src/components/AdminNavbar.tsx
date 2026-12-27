'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { 
  Home, 
  User, 
  Users, 
  Shield, 
  Search,
  Settings,
  Globe,
  FileText,
  LogOut,
  Menu,
  X,
  Building2,
  LayoutDashboard,
  History,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import Image from 'next/image';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  navSearchLabelFromScope,
  navSearchScopeFromLabel,
  type NavSearchScope,
} from '@/lib/adminNavUserSearchScope';
import AdminPageTranslate, {
  AdminPageTranslateButton,
} from '@/components/admin/AdminPageTranslate';

interface AdminUser {
  id: string;
  email: string;
  name: string;
  userType: string;
}

interface AdminNavbarProps {
  onToggleLeft?: () => void;
  onToggleRight?: () => void;
}

export default function AdminNavbar({ onToggleLeft, onToggleRight }: AdminNavbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { t, currentLanguage, setLanguage, availableLanguages } = useLanguage();
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCategory, setSearchCategory] = useState('All Users');
  const [showLanguageDropdown, setShowLanguageDropdown] = useState(false);
  const [lastLogin, setLastLogin] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const languageRef = useRef<HTMLDivElement>(null);
  const navScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Get admin user from localStorage
    const adminData = localStorage.getItem('adminUser');
    if (adminData) {
      const user = JSON.parse(adminData);
      setAdminUser(user);
      
      // Set last login time
      const now = new Date();
      const loginTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')} ${now.toLocaleDateString('en-US', { month: 'long' })}`;
      const timeAgo = '1 minute ago';
      setLastLogin(`${loginTime}\n${timeAgo}`);
    }

    // Track current admin page
    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname;
      if (currentPath.startsWith('/admin/')) {
        localStorage.setItem('lastAdminPage', currentPath);
      }
    }
  }, []);

  // Close language dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (languageRef.current && !languageRef.current.contains(event.target as Node)) {
        setShowLanguageDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    const token = localStorage.getItem('adminToken');
    if (token) {
      try {
        await fetch('/api/auth/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        /* continue clearing local session */
      }
    }
    localStorage.removeItem('adminUser');
    localStorage.removeItem('adminToken');
    router.push('/');
  };

  const isStaff = Boolean(
    adminUser &&
      ((adminUser as { isStaff?: boolean }).isStaff ||
        (adminUser as { staffKind?: string }).staffKind ||
        (adminUser as { userType?: string }).userType?.startsWith('STAFF_')),
  );
  const staffAccountId = isStaff ? adminUser?.id : null;
  /** Operator / co-admin use the same main nav as super admin (Home, Single User, Coaches, …). */
  const useStaffStripNav = false;

  const handleOpenDashboard = async () => {
    const adminToken = localStorage.getItem('adminToken');
    if (!adminToken) {
      alert('Admin session not found. Please log in again.');
      return;
    }
    try {
      const res = await fetch('/api/admin/staff-token', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      const data = await res.json();
      if (!res.ok || !data.token) {
        alert(data.error || 'Could not open dashboard. Please try again.');
        return;
      }
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      window.open('/athlete/dashboard', '_blank');
    } catch {
      alert('Network error. Could not open dashboard.');
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const scope: NavSearchScope = navSearchScopeFromLabel(searchCategory);
    const params = new URLSearchParams();
    params.set('scope', scope);
    const q = searchQuery.trim();
    if (q) params.set('q', q);
    router.push(`/admin/user-search?${params.toString()}`);
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    if (pathname !== '/admin/user-search') return;
    const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
    const scopeParam = params.get('scope');
    if (scopeParam) {
      setSearchCategory(navSearchLabelFromScope(scopeParam));
    }
    const q = params.get('q');
    if (q != null) setSearchQuery(q);
  }, [pathname]);

  const currentLangCode = (currentLanguage || 'en').slice(0, 2).toUpperCase();
  const closeMobile = () => setMobileMenuOpen(false);

  const updateNavScrollState = () => {
    const el = navScrollRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScroll > 2 && el.scrollLeft < maxScroll - 2);
  };

  const scrollNavBy = (direction: -1 | 1) => {
    const el = navScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(220, Math.floor(el.clientWidth * 0.55)), behavior: 'smooth' });
  };

  useEffect(() => {
    const el = navScrollRef.current;
    if (!el) return;
    updateNavScrollState();
    const onScroll = () => updateNavScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updateNavScrollState()) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateNavScrollState);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      window.removeEventListener('resize', updateNavScrollState);
    };
  }, [useStaffStripNav, pathname, mobileMenuOpen]);

  const navItemClass =
    'flex shrink-0 items-center gap-2 border-r border-gray-600 px-3 py-2.5 text-sm transition hover:bg-gray-600 whitespace-nowrap';

  const mobileNavLinkClass =
    'flex items-center gap-3 px-4 py-3 text-sm transition border-b border-gray-600 hover:bg-gray-600';
  const mobileSectionTitleClass =
    'px-4 py-2 bg-gray-800 text-[11px] font-bold uppercase tracking-wide text-gray-300';

  return (
    <div className="w-full">
      {/* Top Red Bar */}
      <div className="bg-gradient-to-r from-red-800 to-red-700 text-white">
        <div className="mx-auto max-w-[1800px] px-3 py-2 sm:px-6 sm:py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <Link
                href={
                  isStaff && staffAccountId
                    ? `/operators/profile/${staffAccountId}`
                    : '/settings/admin-management'
                }
                className="shrink-0 overflow-hidden rounded bg-white p-1 sm:p-1.5"
              >
                <span className="relative block h-7 w-7 sm:h-9 sm:w-9">
                  <Image
                    src="/assets/admin.png"
                    alt="Admin Logo"
                    fill
                    sizes="36px"
                    className="object-contain"
                  />
                </span>
              </Link>
              <div className="min-w-0">
                <h1 className="text-lg font-bold leading-tight sm:text-2xl">
                  <span className="text-yellow-400">Moves</span>
                  <span className="text-white">book</span>
                </h1>
                <p className="hidden text-[11px] italic leading-tight text-yellow-200 xl:block">
                  The Global Sport Network, Your Sport Network
                </p>
              </div>
            </div>

            <div className="hidden shrink-0 lg:block">
              <h2 className="text-xl font-bold leading-tight text-yellow-400 xl:text-2xl">
                Movesbook Admin
              </h2>
            </div>

            {adminUser ? (
              <div className="hidden items-center gap-2 md:flex lg:gap-3">
                <AdminPageTranslateButton />
                <div className="hidden text-right text-xs leading-tight lg:block lg:text-sm">
                  <p className="font-semibold text-yellow-200">Current Operator</p>
                  <p className="text-sm font-bold lg:text-base">
                    {adminUser.name}{' '}
                    <span className="text-yellow-400">
                      {isStaff
                        ? (adminUser as { staffKind?: string }).staffKind === 'CO_ADMIN'
                          ? '▼ Co-Admin'
                          : '▼ Operator'
                        : '▼ Admin'}
                    </span>
                  </p>
                  <p className="hidden whitespace-pre-line text-xs text-yellow-200 xl:block">
                    {lastLogin}
                  </p>
                </div>
                <div className="h-9 w-9 overflow-hidden rounded border-2 border-white bg-gray-300 lg:h-12 lg:w-12">
                  {adminUser.name ? (
                    <div className="flex h-full w-full items-center justify-center bg-blue-600 text-base font-bold text-white lg:text-xl">
                      {adminUser.name.charAt(0).toUpperCase()}
                    </div>
                  ) : null}
                </div>
                {isStaff && staffAccountId ? (
                  <Link
                    href={`/operators/password-settings/${staffAccountId}`}
                    className="rounded-lg p-2 transition hover:bg-red-600"
                    title="Account settings"
                  >
                    <Settings className="h-5 w-5" />
                  </Link>
                ) : (
                  <Link
                    href="/settings"
                    className="rounded-lg p-2 transition hover:bg-red-600"
                    title="Sport settings"
                  >
                    <Settings className="h-5 w-5" />
                  </Link>
                )}
                <button
                  onClick={handleLogout}
                  className="rounded-lg p-2 transition hover:bg-red-600"
                  title="Logout"
                >
                  <LogOut className="h-5 w-5" />
                </button>
              </div>
            ) : null}

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="rounded-lg p-2 transition hover:bg-red-600 md:hidden"
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            >
              {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Desktop gray bar — always on md+; overflow uses arrow scroll */}
      <div className="hidden bg-gray-700 text-white shadow-lg md:block">
        <div className="mx-auto max-w-[1800px] px-2 sm:px-4">
          <div className="flex min-h-[2.75rem] min-w-0 items-stretch overflow-hidden">
            {useStaffStripNav ? (
              <nav className="flex min-w-0 flex-1 flex-nowrap items-center overflow-x-auto">
                <Link
                  href={`/operators/profile/${staffAccountId}`}
                  className={navItemClass}
                >
                  <User className="h-4 w-4" />
                  <span className="font-medium">Profile</span>
                </Link>
                <Link
                  href={`/operators/password-settings/${staffAccountId}`}
                  className={navItemClass}
                >
                  <Settings className="h-4 w-4" />
                  <span className="font-medium">Settings</span>
                </Link>
                <Link
                  href={`/operators/myCustomers/${staffAccountId}`}
                  className={navItemClass}
                >
                  <Users className="h-4 w-4" />
                  <span className="font-medium">My Customers</span>
                </Link>
                <Link
                  href={`/operators/logins/${staffAccountId}`}
                  className="flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm transition hover:bg-gray-600"
                >
                  <History className="h-4 w-4" />
                  <span className="font-medium">Logins</span>
                </Link>
              </nav>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => scrollNavBy(-1)}
                  disabled={!canScrollLeft}
                  className={`z-[1] flex shrink-0 items-center justify-center border-r border-gray-600 bg-gray-700 px-1.5 transition ${
                    canScrollLeft
                      ? 'hover:bg-gray-500'
                      : 'cursor-default opacity-30'
                  }`}
                  aria-label="Scroll navigation left"
                  title="Previous"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>

                {/* Scrollable section links only — Dashboard/Languages stay fixed so they never collide with Search */}
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div
                    ref={navScrollRef}
                    className="flex h-full items-center overflow-x-auto scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    <button
                      onClick={onToggleLeft}
                      className="flex shrink-0 items-center justify-center border-r border-gray-600 px-3 py-2.5 transition hover:bg-gray-600"
                      title="Toggle Left Sidebar"
                    >
                      <Menu className="h-4 w-4" />
                    </button>
                    <Link href="/admin/dashboard" className={navItemClass}>
                      <Home className="h-4 w-4" />
                      <span className="font-medium">Home</span>
                    </Link>
                    <Link
                      href="/admin/chat"
                      className={`${navItemClass} ${
                        pathname?.startsWith('/admin/chat')
                          ? 'border-yellow-600 bg-yellow-500 font-semibold text-white hover:bg-yellow-600'
                          : ''
                      }`}
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span className="font-medium">Chat</span>
                    </Link>
                    <Link href="/admin/all" className={navItemClass}>
                      <span className="flex items-center gap-0.5">
                        <User className="h-3.5 w-3.5" />
                        <Shield className="h-3.5 w-3.5" />
                        <Building2 className="h-3.5 w-3.5" />
                      </span>
                      <span className="font-medium">All</span>
                    </Link>
                    <Link href="/admin/single-user" className={navItemClass}>
                      <User className="h-4 w-4" />
                      <span className="font-medium">Single User</span>
                    </Link>
                    <Link href="/admin/coaches" className={navItemClass}>
                      <Shield className="h-4 w-4" />
                      <span className="font-medium">Coaches</span>
                    </Link>
                    <Link href="/admin/teams" className={navItemClass}>
                      <Users className="h-4 w-4" />
                      <span className="font-medium">Teams</span>
                    </Link>
                    <Link href="/admin/groups" className={navItemClass}>
                      <Users className="h-4 w-4" />
                      <span className="font-medium">Groups</span>
                    </Link>
                    <Link href="/admin/clubs" className={navItemClass}>
                      <Building2 className="h-4 w-4" />
                      <span className="font-medium">Clubs</span>
                    </Link>
                    <Link href="/admin/global-settings" className={navItemClass}>
                      <Globe className="h-4 w-4" />
                      <span className="font-medium">Global settings</span>
                    </Link>
                    <Link href="/settings" className={navItemClass}>
                      <Settings className="h-4 w-4" />
                      <span className="font-medium">Sport settings</span>
                    </Link>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => scrollNavBy(1)}
                  disabled={!canScrollRight}
                  className={`z-[1] flex shrink-0 items-center justify-center border-l border-gray-600 bg-gray-700 px-1.5 transition ${
                    canScrollRight
                      ? 'hover:bg-gray-500'
                      : 'cursor-default opacity-30'
                  }`}
                  aria-label="Scroll navigation right"
                  title="Next"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>

                {/* Fixed trailing actions — never share the scroll clip with Search */}
                <div className="relative z-[2] flex shrink-0 items-stretch bg-gray-700">
                  <button
                    type="button"
                    onClick={handleOpenDashboard}
                    className="flex shrink-0 items-center gap-2 whitespace-nowrap border-l border-yellow-600 bg-yellow-500 px-3 text-sm font-semibold text-white transition hover:bg-yellow-600"
                    title="Open user dashboard as Movesbook Staff"
                  >
                    <LayoutDashboard className="h-4 w-4 shrink-0" />
                    <span className="font-medium">Dashboard</span>
                  </button>
                  <div className="relative flex shrink-0 items-stretch" ref={languageRef}>
                    <button
                      type="button"
                      onClick={() => setShowLanguageDropdown(!showLanguageDropdown)}
                      className="flex items-center gap-1.5 whitespace-nowrap border-l border-gray-600 px-3 text-sm transition hover:bg-gray-600"
                      title="Language"
                    >
                      <Globe className="h-4 w-4 shrink-0" />
                      <span className="font-medium">{currentLangCode}</span>
                    </button>
                    {showLanguageDropdown ? (
                      <div className="absolute right-0 top-full z-50 min-w-[220px] rounded-b-lg bg-white text-gray-900 shadow-2xl dark:bg-gray-800 dark:text-white">
                        {availableLanguages.map((lang) => (
                          <button
                            key={lang.code}
                            type="button"
                            onClick={() => {
                              setLanguage(lang.code);
                              setShowLanguageDropdown(false);
                            }}
                            className={`w-full px-5 py-2 text-left text-sm transition hover:bg-gray-100 ${
                              currentLanguage === lang.code
                                ? 'bg-blue-50 font-semibold text-blue-700'
                                : ''
                            }`}
                          >
                            {lang.name}
                          </button>
                        ))}
                        <Link
                          href="/settings/language"
                          onClick={() => setShowLanguageDropdown(false)}
                          className="flex items-center gap-2 border-t border-gray-200 px-5 py-2 text-sm hover:bg-gray-100"
                        >
                          <FileText className="h-4 w-4" />
                          Language settings
                        </Link>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="relative z-[2] flex shrink-0 items-center gap-1.5 self-stretch border-l border-gray-500 bg-gray-700 py-1.5 pl-2 pr-1">
                  <form
                    onSubmit={handleSearch}
                    className="flex h-8 items-center gap-1.5"
                    aria-label="Search users"
                  >
                    <span className="hidden whitespace-nowrap text-xs font-bold leading-none text-gray-300 xl:inline">
                      Search in
                    </span>
                    <select
                      value={searchCategory}
                      onChange={(e) => setSearchCategory(e.target.value)}
                      className="m-0 box-border h-8 max-w-[6.75rem] shrink-0 appearance-auto rounded border border-gray-300 bg-white px-1.5 py-0 text-sm leading-8 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                    >
                      <option>All Users</option>
                      <option>Athletes</option>
                      <option>Coaches</option>
                      <option>Teams</option>
                      <option>Clubs</option>
                      <option>Groups</option>
                    </select>
                    <div className="relative h-8 w-28 shrink-0 lg:w-36 xl:w-44">
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search…"
                        className="m-0 box-border h-8 w-full rounded border border-gray-300 bg-white py-0 pl-2 pr-8 text-sm leading-8 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                      />
                      <button
                        type="submit"
                        className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded bg-gray-700 transition hover:bg-gray-600"
                        aria-label="Search"
                      >
                        <Search className="h-3.5 w-3.5 text-white" />
                      </button>
                    </div>
                  </form>
                  <button
                    onClick={onToggleRight}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded transition hover:bg-gray-600"
                    title="Toggle Right Sidebar"
                  >
                    <Menu className="h-5 w-5 text-white" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Phone drawer only */}
      {mobileMenuOpen ? (
        <div className="max-h-[min(80vh,40rem)] overflow-y-auto bg-gray-700 text-white shadow-lg md:hidden">
          <nav className="flex flex-col pb-4">
            <div className={mobileSectionTitleClass}>Search</div>
            <form onSubmit={handleSearch} className="space-y-2 border-b border-gray-600 p-4">
              <label className="block text-xs font-bold text-gray-300">Search in</label>
              <select
                value={searchCategory}
                onChange={(e) => setSearchCategory(e.target.value)}
                className="w-full rounded border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-white"
              >
                <option>All Users</option>
                <option>Athletes</option>
                <option>Coaches</option>
                <option>Teams</option>
                <option>Clubs</option>
                <option>Groups</option>
              </select>
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search…"
                  className="w-full rounded border border-gray-300 bg-white py-2.5 pl-3 pr-12 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:text-white"
                />
                <button
                  type="submit"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded bg-gray-800 px-2.5 py-1.5 transition hover:bg-gray-600"
                  aria-label="Search"
                >
                  <Search className="h-4 w-4 text-white" />
                </button>
              </div>
            </form>

            <div className={mobileSectionTitleClass}>Users</div>
            <Link href="/admin/dashboard" onClick={closeMobile} className={mobileNavLinkClass}>
              <Home className="h-5 w-5 shrink-0" />
              <span className="font-medium">Home</span>
            </Link>
            <Link
              href="/admin/chat"
              onClick={closeMobile}
              className={`${mobileNavLinkClass} ${
                pathname?.startsWith('/admin/chat')
                  ? 'bg-yellow-500 font-semibold hover:bg-yellow-600'
                  : ''
              }`}
            >
              <MessageSquare className="h-5 w-5 shrink-0" />
              <span className="font-medium">Chat</span>
            </Link>
            <Link href="/admin/all" onClick={closeMobile} className={mobileNavLinkClass}>
              <Users className="h-5 w-5 shrink-0" />
              <span className="font-medium">All</span>
            </Link>
            <Link href="/admin/single-user" onClick={closeMobile} className={mobileNavLinkClass}>
              <User className="h-5 w-5 shrink-0" />
              <span className="font-medium">Single User</span>
            </Link>
            <Link href="/admin/coaches" onClick={closeMobile} className={mobileNavLinkClass}>
              <Shield className="h-5 w-5 shrink-0" />
              <span className="font-medium">Coaches</span>
            </Link>
            <Link href="/admin/teams" onClick={closeMobile} className={mobileNavLinkClass}>
              <Users className="h-5 w-5 shrink-0" />
              <span className="font-medium">Teams</span>
            </Link>
            <Link href="/admin/groups" onClick={closeMobile} className={mobileNavLinkClass}>
              <Users className="h-5 w-5 shrink-0" />
              <span className="font-medium">Groups</span>
            </Link>
            <Link href="/admin/clubs" onClick={closeMobile} className={mobileNavLinkClass}>
              <Building2 className="h-5 w-5 shrink-0" />
              <span className="font-medium">Clubs</span>
            </Link>

            <div className={mobileSectionTitleClass}>Settings</div>
            <Link
              href="/admin/global-settings"
              onClick={closeMobile}
              className={mobileNavLinkClass}
            >
              <Globe className="h-5 w-5 shrink-0" />
              <span className="font-medium">Global settings</span>
            </Link>
            <Link href="/settings" onClick={closeMobile} className={mobileNavLinkClass}>
              <Settings className="h-5 w-5 shrink-0" />
              <span className="font-medium">Sport settings</span>
            </Link>
            <button
              onClick={() => {
                void handleOpenDashboard();
                closeMobile();
              }}
              className="flex w-full items-center gap-3 border-b border-yellow-600 bg-yellow-500 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-yellow-600"
            >
              <LayoutDashboard className="h-5 w-5 shrink-0" />
              <span className="font-medium">Dashboard</span>
            </button>
            <Link href="/settings/language" onClick={closeMobile} className={mobileNavLinkClass}>
              <FileText className="h-5 w-5 shrink-0" />
              <span className="font-medium">Language settings</span>
            </Link>

            <div className={mobileSectionTitleClass}>Language</div>
            {availableLanguages.map((lang) => (
              <button
                key={lang.code}
                onClick={() => {
                  setLanguage(lang.code);
                  closeMobile();
                }}
                className={`flex w-full items-center gap-3 border-b border-gray-600 px-4 py-3 text-left text-sm transition hover:bg-gray-600 ${
                  currentLanguage === lang.code ? 'bg-gray-600 font-semibold text-yellow-400' : ''
                }`}
              >
                <Globe className="h-5 w-5 shrink-0" />
                <span>{lang.name}</span>
              </button>
            ))}

            {adminUser ? (
              <>
                <div className={mobileSectionTitleClass}>Account</div>
                <div className="border-b border-gray-600 px-4 py-3 text-sm text-gray-200">
                  <p className="font-semibold text-white">{adminUser.name}</p>
                  <p className="text-xs text-gray-300">
                    {isStaff
                      ? (adminUser as { staffKind?: string }).staffKind === 'CO_ADMIN'
                        ? 'Co-Admin'
                        : 'Operator'
                      : 'Admin'}
                  </p>
                </div>
                <div className="border-b border-gray-600 px-4 py-3" onClick={closeMobile}>
                  <AdminPageTranslateButton className="w-full justify-center bg-gray-600 border-gray-500" />
                </div>
                <button
                  onClick={() => {
                    handleLogout();
                    closeMobile();
                  }}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-red-300 transition hover:bg-gray-600"
                >
                  <LogOut className="h-5 w-5 shrink-0" />
                  <span className="font-medium">Logout</span>
                </button>
              </>
            ) : null}
          </nav>
        </div>
      ) : null}

      <AdminPageTranslate />
    </div>
  );
}

