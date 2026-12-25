'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { clubApiFetch, getAuthHeaders, withSelectedClubId } from '@/lib/club/servicePurchasesClient';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import ClubCoachArchive from '@/components/club/coaches/ClubCoachArchive';
import AddCoachModal from '@/components/club/coaches/AddCoachModal';
import PromocodeConfirmModal from '@/components/promocodes/PromocodeConfirmModal';
import { canAccessClubWorkspace, isTeamAccountUserType } from '@/utils/dashboardRouting';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatSportText, translateSportLabel } from '@/lib/sport/sportI18n';
import {
  CLUB_STAFF_TABS,
  CLUB_STAFF_TYPES,
  CLUB_STAFF_USER_LEVELS,
  MAX_STAFF_EMPLOYMENT_AREAS,
  notifyClubStaffChanged,
  resolveClubStaffTab,
  parseEmploymentAreas,
  staffHasEmploymentArea,
  staffRowTextClass,
  type ClubOwnedWorkspace,
  type ClubStaffListItem,
  type ClubStaffTabId,
  type ClubStaffType,
  type ClubStaffUserLevel,
} from '@/lib/club/clubStaff.constants';
import type { ClubCoach } from '@/lib/club/clubCoach.constants';

const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;
const AREA_COLS = Array.from({ length: MAX_STAFF_EMPLOYMENT_AREAS }, (_, i) => i);

function employmentAreasOf(item: ClubStaffListItem): string[] {
  if (Array.isArray(item.employmentAreas) && item.employmentAreas.length) {
    return item.employmentAreas.slice(0, MAX_STAFF_EMPLOYMENT_AREAS);
  }
  return parseEmploymentAreas(item.role);
}

function isSpecializedTab(tab: ClubStaffTabId): boolean {
  return tab !== 'all';
}

function clubLocalityLine(row: ClubStaffListItem): string {
  const club = String(row.workspaceName || '').trim();
  const locality = String(row.workspaceLocation || row.locality || '').trim();
  if (club && locality) return `${club} · ${locality}`;
  return club || locality || '';
}

function StaffTabsBar({
  tab,
  onTabChange,
}: {
  tab: ClubStaffTabId;
  onTabChange: (id: ClubStaffTabId) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = () => {
    const el = scrollRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(max > 2 && el.scrollLeft < max - 2);
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollState();
    const onScroll = () => updateScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollState) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateScrollState);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, []);

  const scrollByDir = (dir: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir === 'left' ? -220 : 220, behavior: 'smooth' });
  };

  const selectTab = (id: ClubStaffTabId) => {
    onTabChange(id);
    requestAnimationFrame(() => {
      const btn = scrollRef.current?.querySelector<HTMLButtonElement>(`[data-staff-tab="${id}"]`);
      btn?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      requestAnimationFrame(updateScrollState);
    });
  };

  return (
    <div className="relative mb-0 flex w-full min-w-0 items-stretch gap-1">
      <button
        type="button"
        aria-label="Scroll tabs left"
        disabled={!canScrollLeft}
        onClick={() => scrollByDir('left')}
        className={`my-0.5 flex h-9 w-8 shrink-0 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 transition-opacity ${
          canScrollLeft ? 'hover:bg-gray-50 opacity-100' : 'pointer-events-none opacity-30'
        }`}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <div
        ref={scrollRef}
        className="flex min-w-0 flex-1 items-stretch overflow-x-auto overscroll-x-contain scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
        aria-label="Staff archive sections"
      >
        {CLUB_STAFF_TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            data-staff-tab={entry.id}
            aria-selected={tab === entry.id}
            onClick={() => selectTab(entry.id)}
            className={`shrink-0 whitespace-nowrap px-4 py-2.5 text-sm font-medium transition ${
              tab === entry.id
                ? 'bg-[#4f4f4f] text-white'
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
          >
            {entry.label}
          </button>
        ))}
        <span className="w-4 shrink-0" aria-hidden />
      </div>
      <button
        type="button"
        aria-label="Scroll tabs right"
        disabled={!canScrollRight}
        onClick={() => scrollByDir('right')}
        className={`my-0.5 flex h-9 w-8 shrink-0 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 transition-opacity ${
          canScrollRight ? 'hover:bg-gray-50 opacity-100' : 'pointer-events-none opacity-30'
        }`}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function matchesSpecializedTab(item: ClubStaffListItem, tab: ClubStaffTabId): boolean {
  if (tab === 'all') return true;
  if (tab === 'board-members') return Boolean(item.boardMember) && !item.isCoach;
  if (tab === 'company-roles') return Boolean(item.companyRole?.trim()) && !item.isCoach;
  if (tab === 'groups-roles') {
    return !item.isCoach && (item.groupNames?.length ?? 0) > 0;
  }
  if (tab === 'contracts') {
    if (item.isCoach) return false;
    return Boolean(
      item.hireDate ||
        item.contractExpiry ||
        (item.remunerationCount != null && item.remunerationCount > 0),
    );
  }
  if (tab === 'personal-trainers') {
    return Boolean(item.isCoach) || staffHasEmploymentArea(item.role, 'Personal trainer');
  }
  if (item.isCoach) return false;
  const tabMeta = CLUB_STAFF_TABS.find((entry) => entry.id === tab);
  const role = tabMeta && 'role' in tabMeta ? tabMeta.role : null;
  return Boolean(role && staffHasEmploymentArea(item.role, role));
}

function matchesListOfStaff(item: ClubStaffListItem): boolean {
  if (item.isClubAdmin || item.isCoach) return true;
  if (item.boardMember && !item.putInStaffList) return false;
  return true;
}

function coachToMembership(coach: ClubCoach, ws: ClubOwnedWorkspace | null): ClubStaffListItem {
  const name =
    [coach.firstName, coach.surname].filter(Boolean).join(' ').trim() || coach.email || 'Coach';
  const area = coach.role?.trim() || 'Coach';
  return {
    id: `coach:${coach.id}`,
    userId: coach.userId || '',
    username: coach.email || coach.taxCode || coach.id,
    email: coach.email,
    name,
    image: coach.image,
    staffType: 'collaborator',
    staffTypeLabel: 'Coach',
    role: area,
    employmentAreas: [area],
    workspaceId: ws?.id,
    workspaceName: ws?.name || '—',
    workspaceKind: ws?.kind || 'club',
    workspaces: ws
      ? [{ staffId: `coach:${coach.id}`, workspaceId: ws.id, workspaceName: ws.name, workspaceKind: ws.kind }]
      : [],
    operativeLevel: 'Staff user',
    userLevels: [],
    isClubAdmin: false,
    companyRole: coach.role || '',
    boardMember: false,
    putInStaffList: false,
    volunteer: false,
    memberNumber: coach.membershipNumber || '',
    isCoach: true,
  };
}

export default function ClubStaffList() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useLanguage();
  const preset = searchParams?.get('preset') ?? '';
  const [tab, setTab] = useState<ClubStaffTabId>(() => resolveClubStaffTab(searchParams?.get('tab')));
  const [people, setPeople] = useState<ClubStaffListItem[]>([]);
  const [memberships, setMemberships] = useState<ClubStaffListItem[]>([]);
  const [ownedWorkspaces, setOwnedWorkspaces] = useState<ClubOwnedWorkspace[]>([]);
  const [workspaceFilter, setWorkspaceFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [staffTypeFilter, setStaffTypeFilter] = useState('all');
  const [ordering, setOrdering] = useState<'username-asc' | 'username-desc' | 'name-asc'>('name-asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZE_OPTIONS)[number]>(10);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[] | null>(null);
  const [canManageCoaches, setCanManageCoaches] = useState(false);
  const [addCoachOpen, setAddCoachOpen] = useState(false);
  const [userLevelsPopup, setUserLevelsPopup] = useState<{
    name: string;
    levels: ClubStaffUserLevel[];
  } | null>(null);
  const showCoachesSection = tab === 'personal-trainers' && canManageCoaches;
  const showClubTeamColumn = isSpecializedTab(tab);

  useEffect(() => {
    try {
      const userType = String(JSON.parse(localStorage.getItem('user') || '{}')?.userType ?? '');
      setCanManageCoaches(canAccessClubWorkspace(userType) || isTeamAccountUserType(userType));
    } catch {
      setCanManageCoaches(false);
    }
  }, []);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await clubApiFetch<{
        items: ClubStaffListItem[];
        memberships?: ClubStaffListItem[];
        ownedWorkspaces?: ClubOwnedWorkspace[];
      }>('/api/club/staff');
      const staffPeople = Array.isArray(data.items) ? data.items : [];
      const staffMemberships = Array.isArray(data.memberships) ? data.memberships : [];
      const owned = Array.isArray(data.ownedWorkspaces) ? data.ownedWorkspaces : [];
      setOwnedWorkspaces(owned);

      let coachMemberships: ClubStaffListItem[] = [];
      let coachPeople: ClubStaffListItem[] = [];
      try {
        const coachByKey = new Map<string, ClubStaffListItem>();
        const workspacesToLoad = owned.length > 0 ? owned : [null];
        for (const ws of workspacesToLoad) {
          const url = ws
            ? `/api/club/coaches?clubId=${encodeURIComponent(ws.id)}`
            : '/api/club/coaches';
          try {
            const coaches = await clubApiFetch<{ items: ClubCoach[] }>(url);
            const active = (Array.isArray(coaches.items) ? coaches.items : []).filter(
              (c) => c.status === 'active',
            );
            for (const c of active) {
              const row = coachToMembership(c, ws);
              const key = `${c.id}:${ws?.id || ''}`;
              coachByKey.set(key, row);
            }
          } catch {
            /* per-workspace coaches optional */
          }
        }
        coachMemberships = [...coachByKey.values()];
        // Person-level: one coach row per coach id for List of the Staff.
        const peopleByCoach = new Map<string, ClubStaffListItem>();
        for (const row of coachMemberships) {
          const coachId = row.id;
          const existing = peopleByCoach.get(coachId);
          if (!existing) {
            peopleByCoach.set(coachId, {
              ...row,
              workspaces: row.workspaces ? [...row.workspaces] : [],
              workspaceId: undefined,
              workspaceName: undefined,
              workspaceKind: undefined,
            });
          } else if (row.workspaceId) {
            const list = existing.workspaces ?? [];
            if (!list.some((w) => w.workspaceId === row.workspaceId)) {
              list.push({
                staffId: row.id,
                workspaceId: row.workspaceId,
                workspaceName: row.workspaceName || '',
                workspaceKind: row.workspaceKind || 'club',
              });
              existing.workspaces = list;
            }
          }
        }
        coachPeople = [...peopleByCoach.values()];
      } catch {
        /* coaches optional */
      }

      setPeople([...staffPeople, ...coachPeople]);
      setMemberships([...staffMemberships, ...coachMemberships]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load club staff');
      setPeople([]);
      setMemberships([]);
      setOwnedWorkspaces([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [tab, search, staffTypeFilter, ordering, pageSize, workspaceFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const source = tab === 'all' ? people : memberships;
    let rows =
      tab === 'all'
        ? source.filter(matchesListOfStaff)
        : source.filter((item) => matchesSpecializedTab(item, tab));

    if (tab === 'personal-trainers') {
      const trainerUserIds = new Set(
        rows.filter((item) => !item.isCoach && item.userId).map((item) => item.userId),
      );
      rows = rows.filter((item) => !item.isCoach || !item.userId || !trainerUserIds.has(item.userId));
    }

    if (workspaceFilter !== 'all') {
      rows = rows.filter((item) => {
        if (tab === 'all') {
          return (item.workspaces ?? []).some((w) => w.workspaceId === workspaceFilter);
        }
        return item.workspaceId === workspaceFilter;
      });
    }

    if (staffTypeFilter !== 'all') {
      rows = rows.filter((item) => !item.isCoach && item.staffType === staffTypeFilter);
    }

    if (q) {
      rows = rows.filter((item) => {
        const areas = employmentAreasOf(item).join(' ');
        const clubs =
          tab === 'all'
            ? (item.workspaces ?? []).map((w) => w.workspaceName).join(' ')
            : item.workspaceName || '';
        const groups = (item.groupNames ?? []).join(' ');
        const hay =
          `${item.username} ${item.name} ${item.staffTypeLabel} ${areas} ${clubs} ${item.companyRole} ${groups} ${item.email}`.toLowerCase();
        return hay.includes(q);
      });
    }

    if (tab === 'all') {
    const admin = rows.filter((item) => item.isClubAdmin);
    const rest = rows.filter((item) => !item.isClubAdmin);
    rest.sort((a, b) => {
      if (ordering === 'name-asc') {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      const cmp = a.username.localeCompare(b.username, undefined, { sensitivity: 'base' });
      return ordering === 'username-desc' ? -cmp : cmp;
    });
    return [...admin, ...rest];
    }

    rows.sort((a, b) => {
      if (ordering === 'name-asc') {
        const byName = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        if (byName !== 0) return byName;
        return (a.workspaceName || '').localeCompare(b.workspaceName || '', undefined, {
          sensitivity: 'base',
        });
      }
      const cmp = a.username.localeCompare(b.username, undefined, { sensitivity: 'base' });
      const primary = ordering === 'username-desc' ? -cmp : cmp;
      if (primary !== 0) return primary;
      return (a.workspaceName || '').localeCompare(b.workspaceName || '', undefined, {
        sensitivity: 'base',
      });
    });
    return rows;
  }, [people, memberships, ordering, search, staffTypeFilter, tab, workspaceFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selectableIds = pageRows.filter((row) => !row.isClubAdmin).map((row) => row.id);
  const allPageSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));

  // Specialized: Employment Area + Company role + User level (+ Groups or contract cols).
  const middleCols =
    tab === 'all'
      ? AREA_COLS.length
      : tab === 'contracts'
        ? 3 /* hire, expiry, remun */ + 2 /* company role, user level */
        : tab === 'groups-roles'
          ? 3 /* employment, groups, company role */ + 1 /* user level */
          : 3; /* employment, company role, user level */
  const colSpan = 5 + (showClubTeamColumn ? 1 : 0) + middleCols;

  const goAddNew = () => {
    const type = isPresetType(preset) ? preset : '';
    router.push(type ? `/club/staff/new?type=${encodeURIComponent(type)}` : '/club/staff/new');
  };

  const openStaffProfile = async (row: ClubStaffListItem) => {
    if (!row.isCoach) {
      let staffId = row.id;
      if (row.workspaceId) {
        try {
          localStorage.setItem('selectedClubId', row.workspaceId);
          localStorage.setItem('selectedClub', row.workspaceId);
          if (row.workspaceName) localStorage.setItem('selectedClubName', row.workspaceName);
        } catch {
          /* ignore */
        }
        staffId = row.id;
      } else {
        try {
          const selected = String(localStorage.getItem('selectedClubId') || '').trim();
          const match = row.workspaces?.find((w) => w.workspaceId === selected);
          if (match?.staffId) staffId = match.staffId;
        } catch {
          /* ignore */
        }
      }
      router.push(`/club/staff/${staffId}`);
      return;
    }
    const coachId = row.id.startsWith('coach:') ? row.id.slice('coach:'.length) : row.id;
    setBusy(true);
    setError('');
    try {
      const { staff } = await clubApiFetch<{ staff: { id: string } }>('/api/club/staff/from-coach', {
        method: 'POST',
        body: JSON.stringify({ coachId }),
      });
      notifyClubStaffChanged();
      router.push(`/club/staff/${staff.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to open staff profile');
    } finally {
      setBusy(false);
    }
  };

  const deleteIds = (ids: string[]) => {
    const valid = ids.filter((id) => !id.startsWith('admin:'));
    if (valid.length > 0) setPendingDeleteIds(valid);
  };

  const confirmDelete = async () => {
    const valid = pendingDeleteIds;
    if (!valid) return;
    setBusy(true);
    setError('');
    try {
      const staffIds = valid.filter((id) => !id.startsWith('coach:') && !id.startsWith('admin:'));
      const coachIds = valid
        .filter((id) => id.startsWith('coach:'))
        .map((id) => id.slice('coach:'.length));
      if (staffIds.length > 0) {
      const res = await fetch(withSelectedClubId('/api/club/staff'), {
        method: 'DELETE',
        headers: getAuthHeaders(),
          body: JSON.stringify({ ids: staffIds }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Failed to delete');
        }
      }
      if (coachIds.length > 0) {
        await clubApiFetch('/api/club/coaches', {
          method: 'DELETE',
          body: JSON.stringify({ ids: coachIds }),
        });
      }
      setSelectedIds(new Set());
      notifyClubStaffChanged();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to delete');
    } finally {
      setPendingDeleteIds(null);
      setBusy(false);
    }
  };

  const listTitle =
    CLUB_STAFF_TABS.find((entry) => entry.id === tab)?.label || 'Operator List';

  return (
    <div className="flex h-full w-full flex-col p-4">
      <StaffTabsBar tab={tab} onTabChange={setTab} />

      {tab === 'personal-trainers' ? (
        <div className="border border-gray-200 border-b-0 bg-[#efe7b3] px-4 py-2 text-sm font-semibold text-gray-900">
          Personal Trainers & Coaches
        </div>
      ) : null}

      <div className="bg-[#c4b5e0] px-4 py-2.5 text-base font-semibold text-gray-900">
        {listTitle}
      </div>

      <div className="flex flex-wrap items-end gap-3 border border-gray-200 border-t-0 bg-white px-4 py-3">
        <label className="flex flex-col text-xs text-gray-600">
          Club\Team
          <select
            value={workspaceFilter}
            onChange={(e) => setWorkspaceFilter(e.target.value)}
            className="mt-1 min-w-[180px] rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800"
          >
            <option value="all">All clubs\teams</option>
            {ownedWorkspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-xs text-gray-600">
          Filter
          <select
            value={staffTypeFilter}
            onChange={(e) => setStaffTypeFilter(e.target.value)}
            className="mt-1 min-w-[140px] rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800"
          >
            <option value="all">All types</option>
            {CLUB_STAFF_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-xs text-gray-600">
          Ordering
          <select
            value={ordering}
            onChange={(e) => setOrdering(e.target.value as typeof ordering)}
            className="mt-1 min-w-[160px] rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800"
          >
            <option value="username-asc">Username A-Z</option>
            <option value="username-desc">Username Z-A</option>
            <option value="name-asc">Name A-Z</option>
          </select>
        </label>
        <label className="flex flex-col text-xs text-gray-600">
          Search
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nickname, name, role"
            className="mt-1 w-56 rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800"
          />
        </label>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            disabled={busy || selectedIds.size === 0}
            onClick={() => deleteIds([...selectedIds])}
            className="rounded bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            Delete
          </button>
          <button
            type="button"
            onClick={goAddNew}
            className="rounded bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Add new
          </button>
          {showCoachesSection ? (
            <button
              type="button"
              onClick={() => setAddCoachOpen(true)}
              className="rounded bg-violet-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-violet-800"
            >
              Add a coach
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border border-gray-200 border-t-0 bg-white px-4 py-2 text-sm">
        <select
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value) as (typeof PAGE_SIZE_OPTIONS)[number])}
          className="rounded border border-gray-300 px-2 py-1"
        >
          {PAGE_SIZE_OPTIONS.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded border border-gray-300 px-2 py-1 disabled:opacity-40"
          >
            Prev
          </button>
          <span className="px-2 py-1 font-medium">{currentPage}</span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded border border-gray-300 px-2 py-1 disabled:opacity-40"
          >
            Next
          </button>
        </div>
        <span className="text-gray-500">
          {formatSportText(t, '{0} staff', String(filtered.length))}
        </span>
      </div>

      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}

      <div className="overflow-x-auto border border-gray-300 border-t-0 bg-white">
        <table className="min-w-full border-collapse text-sm [&_td]:border [&_td]:border-gray-300 [&_th]:border [&_th]:border-gray-300">
          <thead>
            <tr className="bg-[#efe7b3] text-left text-gray-900">
              <th className="w-10 px-3 py-2">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={(e) => {
                    const next = new Set(selectedIds);
                    if (e.target.checked) selectableIds.forEach((id) => next.add(id));
                    else selectableIds.forEach((id) => next.delete(id));
                    setSelectedIds(next);
                  }}
                  aria-label="Select all staff on this page"
                />
              </th>
              <th className="px-3 py-2 font-semibold">Operator Nickname</th>
              <th className="px-3 py-2 font-semibold">Operator Name</th>
              <th className="px-3 py-2 font-semibold">Staff Type</th>
              {showClubTeamColumn ? (
                <th className="px-3 py-2 font-semibold whitespace-nowrap">Club\Team</th>
              ) : null}
              {tab === 'all' ? (
                AREA_COLS.map((i) => (
                  <th key={i} className="px-3 py-2 font-semibold whitespace-nowrap">
                    Employment area {i + 1}
                  </th>
                ))
              ) : tab === 'contracts' ? (
                <>
                  <th className="px-3 py-2 font-semibold">Hire date</th>
                  <th className="px-3 py-2 font-semibold">Contract expiry</th>
                  <th className="px-3 py-2 font-semibold">Remunerations</th>
                  <th className="px-3 py-2 font-semibold">Company role</th>
                  <th className="px-3 py-2 font-semibold">User level</th>
                </>
              ) : tab === 'groups-roles' ? (
                <>
                  <th className="px-3 py-2 font-semibold">Employment Area</th>
                  <th className="px-3 py-2 font-semibold">Groups</th>
                  <th className="px-3 py-2 font-semibold">Company role</th>
                  <th className="px-3 py-2 font-semibold">User level</th>
                </>
              ) : (
                <>
              <th className="px-3 py-2 font-semibold">Employment Area</th>
                  <th className="px-3 py-2 font-semibold">Company role</th>
                  <th className="px-3 py-2 font-semibold">User level</th>
                </>
              )}
              <th className="px-3 py-2 font-semibold">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={colSpan} className="px-3 py-8 text-center text-gray-500">
                  Loading...
                </td>
              </tr>
            ) : pageRows.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="px-3 py-8 text-center text-gray-500">
                  No club staff found.
                </td>
              </tr>
            ) : (
              pageRows.map((row) => {
                const textClass = staffRowTextClass(row);
                const imageSrc = resolvePublicImageUrl(row.image);
                const areas = employmentAreasOf(row);
                const areasJoined = areas.length ? areas.join(', ') : '—';
                const clubLine = showClubTeamColumn ? clubLocalityLine(row) : '';
                const rowKey =
                  tab === 'all'
                    ? `${row.userId || row.id}`
                    : `${row.id}:${row.workspaceId || ''}`;

                const companyRoleCell = (
                  <td className={`px-3 py-2 ${textClass}`}>
                    <span translate="no">{row.companyRole || '—'}</span>
                    {row.boardMember ? (
                      <span className="ml-2 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                        Board
                      </span>
                    ) : null}
                    {row.volunteer ? (
                      <span className="ml-1 rounded bg-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                        Volunteer
                      </span>
                    ) : null}
                  </td>
                );

                const userLevelCell = (
                  <td className={`px-3 py-2 ${textClass}`}>
                    <button
                      type="button"
                      onClick={() =>
                        setUserLevelsPopup({
                          name: row.name || row.username,
                          levels: Array.isArray(row.userLevels) ? row.userLevels : [],
                        })
                      }
                      className="font-semibold text-sky-700 underline underline-offset-2 hover:text-sky-900"
                    >
                      Click here
                    </button>
                  </td>
                );

                return (
                  <tr
                    key={rowKey}
                    className={row.isClubAdmin ? 'bg-[#efe7b3]' : 'bg-[#e8f4fc]'}
                  >
                    <td className="px-3 py-2">
                      {row.isClubAdmin ? null : (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(row.id)}
                          onChange={(e) => {
                            const next = new Set(selectedIds);
                            if (e.target.checked) next.add(row.id);
                            else next.delete(row.id);
                            setSelectedIds(next);
                          }}
                          aria-label={formatSportText(t, 'Select {0}', row.username)}
                        />
                      )}
                    </td>
                    <td className={`px-3 py-2 ${textClass}`} translate="no">
                      {row.username}
                    </td>
                    <td className={`px-3 py-2 ${textClass}`}>
                      <div className="flex items-center gap-2">
                        {imageSrc ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={imageSrc}
                            alt=""
                            className="h-8 w-8 rounded-full object-cover"
                          />
                        ) : (
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-200 text-[9px] leading-tight text-gray-500">
                            NO IMAGE
                          </span>
                        )}
                        <div className="min-w-0">
                          <div translate="no">{row.name}</div>
                          {clubLine ? (
                            <div className="text-[11px] font-normal text-gray-500" translate="no">
                              {clubLine}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className={`px-3 py-2 ${textClass}`}>{row.staffTypeLabel}</td>
                    {showClubTeamColumn ? (
                      <td className={`px-3 py-2 ${textClass}`} translate="no">
                        {row.workspaceName || '—'}
                      </td>
                    ) : null}
                    {tab === 'all' ? (
                      AREA_COLS.map((i) => (
                        <td key={i} className={`px-3 py-2 ${textClass}`} translate="no">
                          {areas[i] || '—'}
                        </td>
                      ))
                    ) : tab === 'contracts' ? (
                      <>
                        <td className={`px-3 py-2 ${textClass}`}>{row.hireDate || '—'}</td>
                        <td className={`px-3 py-2 ${textClass}`}>{row.contractExpiry || '—'}</td>
                        <td className={`px-3 py-2 ${textClass}`}>{row.remunerationCount ?? 0}</td>
                        {companyRoleCell}
                        {userLevelCell}
                      </>
                    ) : tab === 'groups-roles' ? (
                      <>
                        <td className={`px-3 py-2 ${textClass}`} translate="no">
                          {areasJoined}
                        </td>
                        <td className={`px-3 py-2 ${textClass}`} translate="no">
                          {(row.groupNames ?? []).join(', ') || '—'}
                        </td>
                        {companyRoleCell}
                        {userLevelCell}
                      </>
                    ) : (
                      <>
                        <td className={`px-3 py-2 ${textClass}`} translate="no">
                          {areasJoined}
                        </td>
                        {companyRoleCell}
                        {userLevelCell}
                      </>
                    )}
                    <td className="px-3 py-2">
                      {row.isClubAdmin ? null : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void openStaffProfile(row)}
                            className="rounded p-1 text-gray-700 hover:bg-white/70 disabled:opacity-50"
                            aria-label={formatSportText(t, 'Edit {0}', row.username)}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => deleteIds([row.id])}
                            className="rounded p-1 text-red-700 hover:bg-white/70"
                            aria-label={formatSportText(t, 'Delete {0}', row.username)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showCoachesSection ? (
        <div className="mt-4 overflow-hidden rounded-md border border-gray-200 bg-white">
          <div className="border-b border-gray-200 bg-[#efe7b3] px-4 py-2 text-sm font-semibold text-gray-900">
            Personal Trainers & Coaches
          </div>
          <div className="p-3">
            <ClubCoachArchive embedded hideActiveList />
          </div>
        </div>
      ) : null}

      {userLevelsPopup ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-user-levels-title"
          onClick={() => setUserLevelsPopup(null)}
        >
          <div
            className="w-full max-w-sm rounded-lg bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="staff-user-levels-title" className="text-lg font-bold text-gray-900">
              User level
            </h3>
            <p className="mt-1 text-sm text-gray-600" translate="no">
              {userLevelsPopup.name}
            </p>
            <ul className="mt-4 space-y-2">
              {CLUB_STAFF_USER_LEVELS.map((level) => {
                const checked = userLevelsPopup.levels.includes(level.value);
                return (
                  <li key={level.value} className="flex items-center gap-2 text-sm text-gray-800">
                    <input type="checkbox" checked={checked} readOnly className="rounded border-gray-400" />
                    <span>{level.label}</span>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setUserLevelsPopup(null)}
                className="rounded bg-gray-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-gray-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <PromocodeConfirmModal
        open={pendingDeleteIds !== null}
        title={translateSportLabel(t, 'Delete staff member')}
        message={
          pendingDeleteIds && pendingDeleteIds.length > 1
            ? formatSportText(t, 'Delete {0} club staff members?', String(pendingDeleteIds.length))
            : translateSportLabel(t, 'Delete this club staff member?')
        }
        confirmLabel={translateSportLabel(t, 'Delete')}
        cancelLabel={translateSportLabel(t, 'Cancel')}
        destructive
        loading={busy}
        onClose={() => setPendingDeleteIds(null)}
        onConfirm={() => void confirmDelete()}
      />

      <AddCoachModal
        isOpen={addCoachOpen}
        onClose={() => setAddCoachOpen(false)}
        onCreateNew={() => router.push('/club/coaches/new')}
        onAdded={() => void load()}
      />
    </div>
  );
}

function isPresetType(value: string): value is ClubStaffType {
  return CLUB_STAFF_TYPES.some((t) => t.value === value);
}
