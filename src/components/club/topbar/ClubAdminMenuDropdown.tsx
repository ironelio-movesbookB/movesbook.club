'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Bell, ChevronDown, Radio, Shield, Star, User } from 'lucide-react';
import {
  CLUB_ADMIN_ARCHIVE_GROUPS,
  CLUB_ADMIN_INSERT_NEW_ITEM_GROUPS,
  MEMBER_OVERVIEW_OMIT_INSERT_LABELS,
  memberOverviewInsertLabel,
  appendMemberIdToPath,
  type ClubAdminInsertItem,
} from '@/lib/club/clubAdminMenus';
import ClubAdminArchiveGroupsNav, {
  CLUB_SUBMENU_BG,
} from '@/components/club/ClubAdminArchiveGroupsNav';
import { writeClubWorkspaceTab } from '@/lib/club/clubWorkspaceTab';

function InsertLeading({ item }: { item: ClubAdminInsertItem }) {
  if (item.kind === 'affiliate') {
    return (
      <span className="relative inline-flex h-4 w-4 shrink-0 items-center justify-center text-white">
        <Shield className="h-4 w-4 opacity-95" strokeWidth={1.5} />
        <Star className="pointer-events-none absolute h-2 w-2 fill-white text-white" strokeWidth={0} />
      </span>
    );
  }
  if (item.kind === 'assignAlert') {
    return (
      <span className="flex shrink-0 items-center gap-0.5 text-white opacity-95">
        <User className="h-3 w-3" strokeWidth={2} />
        <Radio className="h-3 w-3" strokeWidth={2} />
      </span>
    );
  }
  if (item.kind === 'recordAlert') {
    return (
      <span className="flex shrink-0 items-center gap-0.5 text-white opacity-95">
        <User className="h-3 w-3" strokeWidth={2} />
        <Bell className="h-3 w-3" strokeWidth={2} />
      </span>
    );
  }
  const Icon = item.Icon;
  return <Icon className="h-3.5 w-3.5 shrink-0 opacity-95" strokeWidth={2} />;
}

type Variant = 'insert' | 'archive';

type Props = {
  variant: Variant;
  /** Dark filled button (Insert) vs outlined (Archive). */
  tone?: 'dark' | 'light';
  /** Member Overview uses a shorter insert menu and keeps the current member selected. */
  memberOverview?: boolean;
  memberId?: string | null;
};

type MenuPos = { top: number; left: number };

export default function ClubAdminMenuDropdown({
  variant,
  tone = 'dark',
  memberOverview = false,
  memberId = null,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPos | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  const updatePos = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const width = 320;
    const left = Math.min(rect.left, Math.max(8, window.innerWidth - width - 8));
    setPos({ top: rect.bottom + 4, left });
  };

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    updatePos();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onReposition = () => updatePos();
    document.addEventListener('mousedown', onDoc);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

  const label = variant === 'insert' ? 'Insert data' : 'Archive data';
  const insertGroups =
    CLUB_ADMIN_INSERT_NEW_ITEM_GROUPS.map((group) =>
      group.filter((item) => !memberOverview || !MEMBER_OVERVIEW_OMIT_INSERT_LABELS.has(item.label)),
    ).filter((group) => group.length > 0);

  const go = (path: string) => {
    writeClubWorkspaceTab('my-entity');
    setOpen(false);
    const next = memberOverview && memberId ? appendMemberIdToPath(path, memberId) : path;
    router.push(next);
  };

  const btnClass =
    tone === 'dark'
      ? 'h-[28px] shrink-0 whitespace-nowrap px-3 bg-[#333333] text-white rounded-sm text-[13px] flex items-center gap-1 hover:bg-[#444]'
      : 'h-[28px] shrink-0 whitespace-nowrap px-3 bg-white border border-gray-300 rounded-sm text-[13px] flex items-center gap-1 hover:bg-gray-50';

  const menu =
    open && pos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            className={`fixed z-[9999] max-h-[70vh] w-[320px] overflow-y-auto rounded-sm border border-gray-600 shadow-xl ${
              variant === 'archive' ? 'bg-[#2a2a2a]' : ''
            }`}
            style={{
              top: pos.top,
              left: pos.left,
              ...(variant === 'insert' ? { background: CLUB_SUBMENU_BG } : {}),
            }}
          >
            {variant === 'archive' ? (
              <ClubAdminArchiveGroupsNav groups={CLUB_ADMIN_ARCHIVE_GROUPS} onNavigate={go} />
            ) : (
              insertGroups.map((group, gi) => (
                <div key={gi} className={gi > 0 ? 'border-t border-gray-600/70' : ''}>
                  {group.map((item, ii) => {
                    const path = 'path' in item && item.path ? item.path : undefined;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        disabled={!path}
                        onClick={() => {
                          if (path) go(path);
                        }}
                        className={`flex w-full items-center gap-2 py-2 pl-3 pr-2 text-left text-[13px] font-medium text-white transition-colors hover:bg-[#333] disabled:cursor-default disabled:opacity-80 ${
                          ii < group.length - 1 ? 'border-b border-gray-600/50' : ''
                        }`}
                      >
                        <InsertLeading item={item as ClubAdminInsertItem} />
                        <span className="min-w-0 leading-snug">
                          {memberOverview ? memberOverviewInsertLabel(item.label) : item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative shrink-0" ref={rootRef}>
      <button
        ref={btnRef}
        type="button"
        className={btnClass}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        <ChevronDown
          size={14}
          className={`shrink-0 ${open ? 'rotate-180 transition-transform' : 'transition-transform'}`}
        />
      </button>
      {menu}
    </div>
  );
}
