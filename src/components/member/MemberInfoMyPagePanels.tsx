'use client';

import { useCallback, useEffect, useState } from 'react';
import MemberRegistrationInfoPanel from '@/components/member/MemberRegistrationInfoPanel';
import MemberContactActivitiesPanel from '@/components/member/MemberContactActivitiesPanel';
import MemberSelfProfilePanel from '@/components/profile/MemberSelfProfilePanel';
import { getAuthToken } from '@/utils/auth.utils';

export type MemberInfoPanelId =
  | 'registration-info'
  | 'contact-activities'
  | 'alert-posted'
  | 'coach-notes';

export type MembershipClubOption = {
  id: string;
  name: string;
  description?: string | null;
  kind?: string;
};

/** Clubs/teams the signed-in user belongs to as a member (not as owner). */
export function useMembershipClubOptions(enabled = true): {
  clubs: MembershipClubOption[];
  loaded: boolean;
} {
  const [clubs, setClubs] = useState<MembershipClubOption[]>([]);
  const [loaded, setLoaded] = useState(!enabled);

  useEffect(() => {
    if (!enabled) {
      setLoaded(true);
      return;
    }
    let cancelled = false;
    const token = getAuthToken();
    if (!token) {
      setLoaded(true);
      return;
    }

    setLoaded(false);
    void (async () => {
      try {
        const res = await fetch('/api/my-companies', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          memberships?: Array<{
            id: string;
            name: string;
            description?: string | null;
            kind?: string;
          }>;
        };
        if (cancelled) return;
        setClubs(
          (data.memberships || []).map((m) => ({
            id: m.id,
            name: String(m.name || '').trim() || 'Club',
            description: m.description ?? null,
            kind: m.kind,
          })),
        );
      } catch {
        /* keep empty */
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { clubs, loaded };
}

export function useMembershipClubs(enabled = true): MembershipClubOption[] {
  return useMembershipClubOptions(enabled).clubs;
}

type CenterProps = {
  panel: MemberInfoPanelId | null;
  userId: string;
  clubs: MembershipClubOption[];
  onClose: () => void;
};

/** Center content for My Page → Member info shortcuts (Registration / Contacts / Alerts / Coach). */
export function MemberInfoMyPageCenter({ panel, userId, clubs, onClose }: CenterProps) {
  if (!panel || !userId) return null;

  if (panel === 'registration-info') {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <MemberRegistrationInfoPanel embedded onClose={onClose} />
      </div>
    );
  }

  if (panel === 'contact-activities') {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <MemberContactActivitiesPanel userId={userId} clubs={clubs} onClose={onClose} />
      </div>
    );
  }

  if (panel === 'alert-posted') {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-gray-200 bg-white p-4 shadow-sm md:p-5">
        <MemberSelfProfilePanel
          userId={userId}
          clubs={clubs}
          initialTab="messages-staff"
          onlyTabs={['messages-staff']}
          title="Alert posted"
          description="Alerts posted by club/team staff about your membership. Pick a structure you belong to as a member."
          onClose={onClose}
        />
      </div>
    );
  }

  if (panel === 'coach-notes') {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-gray-200 bg-white p-4 shadow-sm md:p-5">
        <MemberSelfProfilePanel
          userId={userId}
          clubs={clubs}
          initialTab="notes-coach"
          onlyTabs={['notes-coach']}
          title="Coach Info"
          description="Coach notes and reflections for you as a member. Pick a structure you belong to as a member."
          onClose={onClose}
        />
      </div>
    );
  }

  return null;
}

export function useMemberInfoMyPagePanel(opts?: {
  searchParams?: URLSearchParams | null;
}) {
  const [panel, setPanel] = useState<MemberInfoPanelId | null>(null);

  useEffect(() => {
    const open = opts?.searchParams?.get('open');
    if (open === 'registration-info') setPanel('registration-info');
    else if (open === 'contact-activities') setPanel('contact-activities');
    else if (open === 'alert-posted' || open === 'alerts') setPanel('alert-posted');
    else if (open === 'coach-notes' || open === 'coach-info') setPanel('coach-notes');
  }, [opts?.searchParams]);

  const openPanel = useCallback((id: MemberInfoPanelId) => {
    setPanel(id);
  }, []);

  const closePanel = useCallback(() => {
    setPanel(null);
  }, []);

  return { panel, setPanel, openPanel, closePanel };
}
