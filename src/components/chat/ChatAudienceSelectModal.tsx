'use client';

import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { MessageSquare, Settings, X } from 'lucide-react';
import {
  CHAT_AUDIENCE_OPTIONS,
  canChatWithClubStaff,
  type ChatAudience,
} from '@/lib/chat/chatAudience';
import { fetchChatClubs } from '@/lib/chat/chatClubs';
import {
  CLUB_MEMBER_NAME_VISIBILITY_OPTIONS,
  DEFAULT_CLUB_MEMBER_NAME_VISIBILITY,
  type ClubMemberNameVisibility,
} from '@/lib/chat/clubMemberNameVisibility';
import ChatPrivacySettingsModal from '@/components/chat/ChatPrivacySettingsModal';

type ChatAudienceSelectModalProps = {
  onSelect: (audience: ChatAudience) => void;
  onCancel: () => void;
  /** Decides which chat types are greyed out. */
  userType?: string | null;
};

function getAuthHeaders(): HeadersInit {
  const token =
    typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * Lets the user choose who they want to 1:1 chat with before opening the Chat panel.
 */
export default function ChatAudienceSelectModal({
  onSelect,
  onCancel,
  userType = null,
}: ChatAudienceSelectModalProps) {
  /** Null while loading. */
  const [hasClub, setHasClub] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchChatClubs(getAuthHeaders())
      .then((clubs) => {
        if (!cancelled) setHasClub(clubs.length > 0);
      })
      .catch((error) => {
        console.error('Load chat clubs:', error);
        // Unknown: let the user in, the club picker shows what is available.
        if (!cancelled) setHasClub(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Why an option is greyed out, or null when it can be used. */
  const unavailableReason = (audience: ChatAudience): string | null => {
    if (audience === 'club-staff' && !canChatWithClubStaff(userType)) {
      return 'Available only for Coaches, Teams and Clubs';
    }
    if (audience === 'club-member' && !hasClub) {
      return hasClub === null
        ? 'Checking your clubs…'
        : 'Available only if you own or are a member of a club';
    }
    return null;
  };

  const audienceOptions = CHAT_AUDIENCE_OPTIONS.filter((o) => o.enabled).map((o) => ({
    ...o,
    unavailable: unavailableReason(o.value),
  }));
  const [nameVisibilityOpen, setNameVisibilityOpen] = useState(false);
  const [visibility, setVisibility] = useState<ClubMemberNameVisibility>(
    DEFAULT_CLUB_MEMBER_NAME_VISIBILITY
  );
  const [draftVisibility, setDraftVisibility] = useState<ClubMemberNameVisibility>(
    DEFAULT_CLUB_MEMBER_NAME_VISIBILITY
  );
  const [loadingVisibility, setLoadingVisibility] = useState(false);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [visibilityError, setVisibilityError] = useState<string | null>(null);

  const [chatSettingsOpen, setChatSettingsOpen] = useState(false);

  const loadVisibility = useCallback(async () => {
    setLoadingVisibility(true);
    setVisibilityError(null);
    try {
      const res = await fetch('/api/chat/club-member-name-visibility', {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        const v =
          (data.visibility as ClubMemberNameVisibility) ||
          DEFAULT_CLUB_MEMBER_NAME_VISIBILITY;
        setVisibility(v);
        setDraftVisibility(v);
      }
    } catch {
      setVisibilityError('Could not load name visibility setting.');
    } finally {
      setLoadingVisibility(false);
    }
  }, []);

  useEffect(() => {
    if (!nameVisibilityOpen) return;
    void loadVisibility();
  }, [nameVisibilityOpen, loadVisibility]);

  const openNameVisibility = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDraftVisibility(visibility);
    setNameVisibilityOpen(true);
  };

  const saveNameVisibility = async () => {
    setSavingVisibility(true);
    setVisibilityError(null);
    try {
      const res = await fetch('/api/chat/club-member-name-visibility', {
        method: 'PUT',
        headers: {
          ...getAuthHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ visibility: draftVisibility }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setVisibilityError(data?.error || 'Could not save setting.');
        return;
      }
      setVisibility(draftVisibility);
      setNameVisibilityOpen(false);
    } catch {
      setVisibilityError('Could not save setting.');
    } finally {
      setSavingVisibility(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div
        className="mx-4 w-full max-w-md rounded-lg bg-white shadow-xl"
        role="dialog"
        aria-labelledby="chat-audience-title"
      >
        <div className="flex items-start justify-between border-b border-gray-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h2 id="chat-audience-title" className="text-lg font-bold text-gray-900">
                Who do you want to chat with?
              </h2>
              <p className="mt-0.5 text-sm text-gray-500">
                Choose a chat type before opening the panel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2 p-4">
          {audienceOptions.map((option) => (
            <div
              key={option.value}
              className={`flex items-stretch gap-1 rounded-lg border border-gray-200 transition-colors ${
                option.unavailable
                  ? 'bg-gray-100'
                  : 'hover:border-blue-400 hover:bg-blue-50'
              }`}
            >
              <button
                type="button"
                disabled={option.unavailable !== null}
                onClick={() => onSelect(option.value)}
                className="flex min-w-0 flex-1 flex-col items-start px-4 py-3 text-left disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="text-sm font-semibold text-gray-900">{option.label}</span>
                <span className="mt-0.5 text-xs text-gray-500">
                  {option.unavailable ?? option.description}
                </span>
              </button>
              {option.value === 'club-member' && !option.unavailable && (
                <button
                  type="button"
                  onClick={openNameVisibility}
                  className="flex shrink-0 items-center justify-center rounded-r-lg px-3 text-gray-500 transition-colors hover:bg-blue-100 hover:text-gray-800"
                  title="Name visibility settings"
                  aria-label="Club member name visibility settings"
                >
                  <Settings className="h-5 w-5" />
                </button>
              )}
              {option.value === 'movesbook-user' && (
                <button
                  type="button"
                  onClick={() => setChatSettingsOpen(true)}
                  className="flex shrink-0 items-center justify-center rounded-r-lg px-3 text-gray-500 transition-colors hover:bg-blue-100 hover:text-gray-800"
                  title="Chat settings"
                  aria-label="Chat settings"
                >
                  <Settings className="h-5 w-5" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="border-t border-gray-200 px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            className="w-full rounded-lg border border-gray-300 px-4 py-2 text-gray-700 transition-colors hover:bg-gray-50"
          >
            Cancel
          </button>
        </div>
      </div>

      {nameVisibilityOpen && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 p-4">
          <div
            className="w-full max-w-sm rounded-lg bg-white shadow-xl"
            role="dialog"
            aria-labelledby="club-member-name-visibility-title"
          >
            <div className="flex items-start justify-between border-b border-gray-200 px-5 py-4">
              <div>
                <h3
                  id="club-member-name-visibility-title"
                  className="text-base font-semibold text-gray-900"
                >
                  Club member name visibility
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  Others can still find you by username or Telegram ID in Search.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNameVisibilityOpen(false)}
                className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 px-5 py-4">
              {loadingVisibility ? (
                <p className="text-sm text-gray-500">Loading…</p>
              ) : (
                CLUB_MEMBER_NAME_VISIBILITY_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 px-3 py-2.5 hover:bg-gray-50"
                  >
                    <input
                      type="radio"
                      name="club-member-name-visibility"
                      className="mt-1"
                      checked={draftVisibility === opt.value}
                      onChange={() => setDraftVisibility(opt.value)}
                    />
                    <span className="text-sm text-gray-800">
                      {opt.label}
                      {opt.value === DEFAULT_CLUB_MEMBER_NAME_VISIBILITY && (
                        <span className="ml-1 text-xs text-gray-400">(default)</span>
                      )}
                    </span>
                  </label>
                ))
              )}
              {visibilityError && (
                <p className="text-sm text-red-600">{visibilityError}</p>
              )}
            </div>

            <div className="flex gap-2 border-t border-gray-200 px-5 py-4">
              <button
                type="button"
                onClick={() => setNameVisibilityOpen(false)}
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveNameVisibility()}
                disabled={savingVisibility || loadingVisibility}
                className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {savingVisibility ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {chatSettingsOpen && <ChatPrivacySettingsModal onClose={() => setChatSettingsOpen(false)} />}
    </div>
  );
}
