'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, Loader2, Mail, X } from 'lucide-react';
import AdminPasswordConfirmModal from '@/components/club/AdminPasswordConfirmModal';
import CreateEntityModal from '@/components/entity/CreateEntityModal';
import MyPageTopicsEntryRow from '@/components/club/MyPageTopicsEntryRow';
import type { CreateEntityFormPayload } from '@/components/entity/CreateEntityModal';
import type { ClubProfileSavePayload } from '@/components/club/ClubProfileEditor';
import { formatMyClubsSidebarLabel } from '@/lib/club/clubSidebarLabel';
import { clubProfilePayloadForApi } from '@/lib/club/clubProfilePayload';
import {
  applyEntityBannerOnSave,
  applyEntityLogoOnSave,
} from '@/lib/entity/applyEntityLogoOnSave';
import {
  managedEntityKindFromUserType,
  type ManagedEntityKind,
} from '@/lib/entity/entityProfileLabels';
import { getEntityWorkspaceDashboardPath } from '@/lib/entity/entityWorkspaceDashboard';
import { writeClubWorkspaceTab } from '@/lib/club/clubWorkspaceTab';

export type MyCompanyRow = {
  id: string;
  name: string;
  description: string | null;
  kind: ManagedEntityKind;
  /** Public logo URL from entity description (club/team/group). */
  logo?: string | null;
};

/** Owned-company type words — light tones on the dark sidebar. */
const OWNED_KIND_BADGE: Record<ManagedEntityKind, { label: string; color: string }> = {
  club: { label: 'Club', color: '#ff8a95' }, // light red
  team: { label: 'Team', color: '#8ec8ff' }, // light blue
  group: { label: 'Group', color: '#e8d4a8' },
  'coaching-group': { label: 'Coach', color: '#ffe566' }, // light yellow
};

/** Membership rows always show Athlete (light green). */
const ATHLETE_BADGE = { label: 'Athlete', color: '#8be88b' };

const CREATE_TARGET: Record<
  ManagedEntityKind,
  { api: string; responseKey: string; storageKey: string }
> = {
  club: { api: '/api/clubs', responseKey: 'club', storageKey: 'selectedClub' },
  team: { api: '/api/teams', responseKey: 'team', storageKey: 'selectedTeam' },
  group: { api: '/api/groups', responseKey: 'group', storageKey: 'selectedGroup' },
  'coaching-group': {
    api: '/api/coaching-groups',
    responseKey: 'coachingGroup',
    storageKey: 'selectedCoachingGroup',
  },
};

type MyCompaniesPanelProps = {
  userType: string;
  adminUsername: string;
  companyLimitReached: boolean;
  selectedEntityId?: string | null;
  onOpenTopics: () => void;
  onBecomeMemberClick?: () => void;
  /** Same dashboard already open — select the company without a full navigation. */
  onOpenOwnedHere?: (row: MyCompanyRow) => void;
};

function memberSectionHref(row: MyCompanyRow): string {
  const name = encodeURIComponent(row.name || '');
  return `/athlete/dashboard?asMember=1&kind=${encodeURIComponent(row.kind)}&id=${encodeURIComponent(row.id)}&name=${name}`;
}

export default function MyCompaniesPanel({
  userType,
  adminUsername,
  companyLimitReached,
  selectedEntityId,
  onOpenTopics,
  onBecomeMemberClick,
  onOpenOwnedHere,
}: MyCompaniesPanelProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isCoach = userType === 'COACH';
  const [memberOpen, setMemberOpen] = useState(true);
  const [owned, setOwned] = useState<MyCompanyRow[]>([]);
  const [memberships, setMemberships] = useState<MyCompanyRow[]>([]);
  const [showPassword, setShowPassword] = useState(false);
  const [showKindPicker, setShowKindPicker] = useState(false);
  const [createKind, setCreateKind] = useState<ManagedEntityKind | null>(null);
  const [createKey, setCreateKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [menuRow, setMenuRow] = useState<{
    row: MyCompanyRow;
    mode: 'owned' | 'member';
    anchor: { top: number; left: number };
  } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MyCompanyRow | null>(null);

  const load = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const response = await fetch('/api/my-companies', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!response.ok) return;
      const data = (await response.json()) as {
        owned?: MyCompanyRow[];
        memberships?: MyCompanyRow[];
      };
      setOwned(Array.isArray(data.owned) ? data.owned : []);
      setMemberships(Array.isArray(data.memberships) ? data.memberships : []);
    } catch {
      /* sidebar list is optional until the next open */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!menuRow) return;
    const close = () => setMenuRow(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [menuRow]);

  const openOwned = (row: MyCompanyRow) => {
    const target = CREATE_TARGET[row.kind];
    localStorage.setItem(target.storageKey, row.id);
    if (row.kind === 'team') localStorage.setItem('selectedClub', row.id);
    writeClubWorkspaceTab('my-entity');
    const onThisDashboard =
      (row.kind === 'club' && pathname?.startsWith('/club')) ||
      (row.kind === 'team' && pathname?.startsWith('/team')) ||
      (row.kind === 'group' && pathname?.startsWith('/group')) ||
      (row.kind === 'coaching-group' && pathname?.startsWith('/coach'));
    if (onThisDashboard && onOpenOwnedHere) {
      onOpenOwnedHere(row);
      return;
    }
    router.push(getEntityWorkspaceDashboardPath(row.kind, row.id));
  };

  const openMembership = (row: MyCompanyRow) => {
    const target = CREATE_TARGET[row.kind];
    localStorage.setItem(target.storageKey, row.id);
    if (row.kind === 'club') localStorage.setItem('selectedClub', row.id);
    writeClubWorkspaceTab('my-entity');
    router.push(memberSectionHref(row));
  };

  const handleCreateSave = async (payload: CreateEntityFormPayload) => {
    if (!createKind) return;
    const token = localStorage.getItem('token');
    if (!token) throw new Error('Not signed in');
    const target = CREATE_TARGET[createKind];
    setSaving(true);
    try {
      const response = await fetch(target.api, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          create: true,
          ...clubProfilePayloadForApi(payload as ClubProfileSavePayload),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create');
      }
      const entity = data[target.responseKey] as { id?: string; name?: string } | undefined;
      if (entity?.id && (payload.logoFile || payload.removeLogo)) {
        await applyEntityLogoOnSave(createKind, entity.id, payload);
      }
      if (entity?.id && (payload.bannerFile || payload.removeBanner)) {
        await applyEntityBannerOnSave(createKind, entity.id, payload);
      }
      setCreateKind(null);
      if (entity?.id) {
        localStorage.setItem(target.storageKey, entity.id);
        if (createKind === 'team') localStorage.setItem('selectedClub', entity.id);
        writeClubWorkspaceTab('my-entity');
        window.location.assign(getEntityWorkspaceDashboardPath(createKind, entity.id));
      }
      void load();
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveCompany = async (password: string) => {
    if (!removeTarget) return;
    const token = localStorage.getItem('token');
    if (!token) throw new Error('Not signed in');
    const response = await fetch('/api/my-companies/remove', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        kind: removeTarget.kind,
        id: removeTarget.id,
        password,
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) {
      throw new Error(data.error || 'Could not remove company');
    }
    setRemoveTarget(null);
    void load();
  };

  // Coaches cannot create clubs — only Group trained / Team / Group.
  const kindChoices: { kind: ManagedEntityKind; label: string }[] = [
    ...(!isCoach ? [{ kind: 'club' as const, label: 'A Club' }] : []),
    ...(isCoach ? [{ kind: 'coaching-group' as const, label: 'A Group trained' }] : []),
    { kind: 'team', label: 'A Team' },
    { kind: 'group', label: 'A Group' },
  ];

  return (
    <>
      <div className="border-t border-teal-900/40 bg-[#2d2d2d] px-4 py-4">
        <p className="mb-3 text-center text-sm font-semibold text-yellow-300">
          Companies in which I am owner
        </p>
        <button
          type="button"
          disabled={companyLimitReached}
          onClick={() => setShowPassword(true)}
          className="mx-auto block w-full max-w-[220px] rounded-md border border-red-900 bg-gradient-to-b from-red-500 to-red-700 px-4 py-2.5 text-center text-sm text-white shadow hover:from-red-600 hover:to-red-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Create a <span className="font-bold">new one</span>
        </button>
        {owned.length > 0 && (
          <>
            <div className="mx-auto mt-4 max-w-[220px] border-t border-white/15" />
            <ul className="mt-3 space-y-1">
              {owned.map((row) => (
                <CompanyRowButton
                  key={`${row.kind}-${row.id}`}
                  row={row}
                  badge={OWNED_KIND_BADGE[row.kind]}
                  selected={selectedEntityId === row.id}
                  onOpen={() => openOwned(row)}
                  onTypeClick={(anchor) =>
                    setMenuRow({ row, mode: 'owned', anchor })
                  }
                />
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="border-b border-teal-700">
        <div className="flex w-full items-stretch bg-teal-800 text-white">
          <button
            type="button"
            onClick={() => setMemberOpen((open) => !open)}
            className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-2 text-left transition-colors hover:bg-teal-700"
          >
            <Mail className="h-5 w-5 shrink-0" />
            <span>Member of…</span>
          </button>
          <button
            type="button"
            onClick={() => setMemberOpen((open) => !open)}
            aria-label={memberOpen ? 'Collapse' : 'Expand'}
            className="flex shrink-0 items-center border-l border-teal-700/40 px-4 transition-colors hover:bg-teal-700"
          >
            <ChevronDown
              className={`h-4 w-4 opacity-80 transition-transform duration-200 ${memberOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
        {memberOpen && (
          <div className="border-t border-teal-900/40 bg-[#2d2d2d] px-4 py-4">
            <p className="mb-3 text-center text-sm font-semibold text-yellow-300">
              Structures in which I am member
            </p>
            <button
              type="button"
              onClick={() => onBecomeMemberClick?.()}
              className="mx-auto block w-full max-w-[220px] rounded-md border border-red-900 bg-gradient-to-b from-red-500 to-red-700 px-4 py-2.5 text-center text-sm font-semibold text-white shadow hover:from-red-600 hover:to-red-800"
            >
              Become member
            </button>
            {memberships.length > 0 && (
              <>
                <div className="mx-auto mt-4 max-w-[220px] border-t border-white/15" />
                <ul className="mt-3 space-y-1">
                  {memberships.map((row) => (
                    <CompanyRowButton
                      key={`member-${row.kind}-${row.id}`}
                      row={row}
                      badge={ATHLETE_BADGE}
                      selected={false}
                      onOpen={() => openMembership(row)}
                      onTypeClick={(anchor) =>
                        setMenuRow({ row, mode: 'member', anchor })
                      }
                    />
                  ))}
                </ul>
              </>
            )}
            <div className="mx-auto mt-4 max-w-[220px] border-t border-white/15 pt-3">
              <MyPageTopicsEntryRow onOpenClubPicker={onOpenTopics} />
            </div>
          </div>
        )}
      </div>

      {menuRow ? (
        <TypeWordMenu
          anchor={menuRow.anchor}
          showRemove={menuRow.mode === 'owned'}
          onClose={() => setMenuRow(null)}
          onOpen={() => {
            const { row, mode } = menuRow;
            setMenuRow(null);
            if (mode === 'owned') openOwned(row);
            else openMembership(row);
          }}
          onRemove={() => {
            const { row } = menuRow;
            setMenuRow(null);
            setRemoveTarget(row);
          }}
        />
      ) : null}

      <ClubPasswordRemoveModal
        isOpen={removeTarget !== null}
        companyName={removeTarget ? formatMyClubsSidebarLabel(removeTarget) : ''}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleRemoveCompany}
      />

      <AdminPasswordConfirmModal
        isOpen={showPassword}
        onClose={() => setShowPassword(false)}
        onVerified={() => {
          setShowPassword(false);
          setShowKindPicker(true);
        }}
        adminUsername={adminUsername}
        entityKind={managedEntityKindFromUserType(userType)}
      />

      {showKindPicker && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-company-kind-title"
        >
          <div className="w-full max-w-sm border border-gray-400 bg-[#f3f3f3] shadow-2xl">
            <div
              id="create-company-kind-title"
              className="bg-[#6b1020] px-4 py-2.5 text-sm font-semibold text-white"
            >
              What do you want to create?
            </div>
            <div className="space-y-2 p-5">
              {kindChoices.map((choice) => (
                <button
                  key={choice.kind}
                  type="button"
                  onClick={() => {
                    setShowKindPicker(false);
                    setCreateKind(choice.kind);
                    setCreateKey((key) => key + 1);
                  }}
                  className="block w-full rounded-md border border-red-900 bg-gradient-to-b from-red-500 to-red-700 px-4 py-2.5 text-sm font-semibold text-white shadow hover:from-red-600 hover:to-red-800"
                >
                  {choice.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowKindPicker(false)}
                className="mt-2 block w-full rounded-md border border-gray-900 bg-gradient-to-b from-gray-700 to-black px-4 py-2.5 text-sm font-semibold text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {createKind && (
        <CreateEntityModal
          key={createKey}
          entityKind={createKind}
          isOpen
          onClose={() => setCreateKind(null)}
          adminUsername={adminUsername}
          saving={saving}
          onSave={handleCreateSave}
        />
      )}
    </>
  );
}

function CompanyRowButton({
  row,
  badge,
  selected,
  onOpen,
  onTypeClick,
}: {
  row: MyCompanyRow;
  badge: { label: string; color: string };
  selected: boolean;
  onOpen: () => void;
  onTypeClick: (anchor: { top: number; left: number }) => void;
}) {
  const label = formatMyClubsSidebarLabel(row);
  const logo = String(row.logo ?? '').trim();
  return (
    <li>
      <div
        className={`flex w-full items-center gap-2 rounded px-1 py-1.5 text-sm text-white ${
          selected ? 'bg-zinc-700/60' : ''
        }`}
      >
        <button
          type="button"
          onClick={onOpen}
          className="flex min-w-0 flex-1 items-center gap-2 rounded text-left transition-colors hover:bg-zinc-700/80"
        >
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logo}
              alt=""
              className="h-6 w-6 shrink-0 rounded-full object-cover bg-zinc-800 ring-1 ring-white/20"
            />
          ) : (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full bg-lime-400 shadow-[0_0_6px_rgba(163,230,53,0.8)]"
              aria-hidden
            />
          )}
          <span className="min-w-0 flex-1 truncate leading-snug">{label}</span>
        </button>
        <button
          type="button"
          title={`${badge.label} options`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            onTypeClick({ top: rect.bottom + 4, left: Math.max(8, rect.right - 180) });
          }}
          style={{ color: badge.color }}
          className="shrink-0 cursor-pointer rounded px-1 text-xs font-bold underline-offset-2 hover:underline"
        >
          {badge.label}
        </button>
      </div>
    </li>
  );
}

function TypeWordMenu({
  anchor,
  showRemove,
  onClose,
  onOpen,
  onRemove,
}: {
  anchor: { top: number; left: number };
  showRemove: boolean;
  onClose: () => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [onClose]);

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[99990]" role="presentation">
      <div
        ref={ref}
        style={{ top: anchor.top, left: anchor.left }}
        className="absolute w-[200px] overflow-hidden rounded border border-gray-500 bg-[#f3f3f3] shadow-xl"
        role="menu"
      >
        <button
          type="button"
          role="menuitem"
          onClick={onOpen}
          className="block w-full px-3 py-2.5 text-left text-sm text-gray-900 hover:bg-gray-200"
        >
          Open my company page
        </button>
        {showRemove ? (
          <button
            type="button"
            role="menuitem"
            onClick={onRemove}
            className="block w-full border-t border-gray-300 px-3 py-2.5 text-left text-sm text-red-700 hover:bg-gray-200"
          >
            Remove company
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Asks for “club password” in the UI; caller verifies the admin password instead.
 */
function ClubPasswordRemoveModal({
  isOpen,
  companyName,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  companyName: string;
  onClose: () => void;
  onConfirm: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setPassword('');
    setError(null);
    setBusy(false);
  }, [isOpen]);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!isOpen || !mounted) return null;

  const submit = async () => {
    const trimmed = password.trim();
    if (!trimmed) {
      setError('Enter the club password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // UI says “club password”; API verifies the signed-in admin password.
      await onConfirm(trimmed);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove company');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[99991] flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="remove-company-title"
    >
      <div className="relative w-full max-w-md border border-gray-400 bg-[#f3f3f3] shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="absolute right-3 top-3 z-10 rounded p-1 text-white/90 hover:bg-white/10 disabled:opacity-50"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>
        <div
          id="remove-company-title"
          className="bg-[#6b1020] px-4 py-2.5 pr-10 text-sm font-semibold text-white"
        >
          Remove company
        </div>
        <div className="space-y-4 p-5">
          <p className="text-sm text-gray-700">
            Type the club password to remove{' '}
            <strong translate="no">{companyName || 'this company'}</strong>.
          </p>
          <div>
            <label htmlFor="remove-company-club-password" className="mb-1 block text-sm text-gray-800">
              Club password
            </label>
            <input
              id="remove-company-club-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !busy) void submit();
              }}
              autoFocus
              autoComplete="off"
              data-1p-ignore="true"
              data-lpignore="true"
              disabled={busy}
              className="w-full rounded border border-gray-400 bg-white px-3 py-2 text-sm disabled:opacity-60"
              placeholder="Type the club password"
            />
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <div className="flex justify-center gap-4 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit()}
              className="flex items-center justify-center gap-2 rounded-lg border border-red-900 bg-gradient-to-b from-red-500 to-red-700 px-8 py-2.5 text-sm font-semibold text-white shadow disabled:opacity-60"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Removing…
                </>
              ) : (
                'Remove'
              )}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-lg border border-gray-900 bg-gradient-to-b from-gray-700 to-black px-8 py-2.5 text-sm font-semibold text-white shadow disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
