'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import ModernNavbar from '@/components/ModernNavbar';
import SimpleFooter from '@/components/SimpleFooter';
import ChatPanel from '@/components/chat/ChatPanel';

function ChatPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user) {
      router.push('/');
    }
  }, [user, loading, router]);

  if (loading || !user) {
    return null;
  }

  return (
    <div className="bg-gray-50 flex flex-col h-screen">
      <div className="print:hidden flex-shrink-0">
        <ModernNavbar />
      </div>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <ChatPanel
          clubId={searchParams?.get('clubId') || null}
          openChannel={searchParams?.get('channel') === '1'}
        />
      </div>

      <div className="print:hidden flex-shrink-0">
        <SimpleFooter />
      </div>
    </div>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={null}>
      <ChatPageContent />
    </Suspense>
  );
}
