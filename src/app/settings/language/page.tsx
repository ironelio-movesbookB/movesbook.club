'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AdminNavbar from '@/components/AdminNavbar';
import ModernNavbar from '@/components/ModernNavbar';
import ModernFooter from '@/components/ModernFooter';
import LanguageSettings from '@/components/settings/LanguageSettings';
import { useAuth } from '@/hooks/useAuth';
import {
  isFullAdminPanelSession,
  isStaffPanelSession,
  readPanelSession,
  staffHomePath,
} from '@/lib/panelSession';

function LanguageSettingsPageInner() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const adminData = localStorage.getItem('adminUser');
    const adminToken = localStorage.getItem('adminToken');
    const session = readPanelSession();
    if (isStaffPanelSession(session) && session?.id) {
      router.replace(staffHomePath(session.id));
      return;
    }
    if (adminData && adminToken && isFullAdminPanelSession(session)) {
      try {
        JSON.parse(adminData);
        setIsAdmin(true);
      } catch {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('adminUser');
        localStorage.removeItem('adminToken');
        router.push('/');
      }
    }
  }, [router]);

  useEffect(() => {
    if (loading) return;
    const isAuthed = !!user || isAdmin;
    const isActuallyAdmin = isAdmin || user?.userType === 'ADMIN';
    if (!isAuthed || !isActuallyAdmin) router.push('/');
  }, [loading, user, isAdmin, router]);

  if (loading || (!user && !isAdmin)) return null;

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800 transition-colors">
      {isAdmin ? <AdminNavbar /> : <ModernNavbar />}
      <div className="w-full px-4 sm:px-6 lg:px-8 py-4 sm:py-8">
        <div className="bg-white dark:bg-gray-800 rounded-2xl sm:rounded-3xl shadow-2xl border border-gray-200 dark:border-gray-700 p-4 sm:p-6 lg:p-8 transition-colors">
          <LanguageSettings />
        </div>
      </div>
      <ModernFooter />
    </div>
  );
}

export default function LanguageSettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-gray-50">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        </div>
      }
    >
      <LanguageSettingsPageInner />
    </Suspense>
  );
}

