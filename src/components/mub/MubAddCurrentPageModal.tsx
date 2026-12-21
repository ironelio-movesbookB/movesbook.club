'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import MubButtonEditorForm, { emptyMubButtonForm, type MubButtonFormState } from '@/components/mub/MubButtonEditorForm';
import { useLanguage } from '@/contexts/LanguageContext';
import { MUB_CATEGORIES } from '@/lib/mub/constants';
import { readMubUnlock, writeMubUnlock } from '@/lib/mub/mubUnlockClient';
import { mubPageUrl } from '@/lib/mub/routes';
import type { MubCategory } from '@/lib/mub/types';

/**
 * "Put in MUB" (HELP toolbar): saves the current page as a new button on the
 * user's own MUB page. Same editor as /users/mub_page; the URL is pre-filled.
 */
type Props = {
  open: boolean;
  onClose: () => void;
  /** Current URL (path + query) to put in the button. */
  url: string;
  /** Suggested button text (page heading or title). */
  suggestedName: string;
};

/** Start on the MUB section that matches where the user is. */
function defaultCategory(url: string): MubCategory {
  const path = url.toLowerCase();
  if (/workout|myworkout|moveframe|calendar/.test(path)) return 'WORKOUT';
  if (/social|friend|message|chat|post/.test(path)) return 'SOCIAL';
  return 'CLUB_MANAGEMENT';
}

function loginToken(): string | null {
  try {
    return localStorage.getItem('token');
  } catch {
    return null;
  }
}

export default function MubAddCurrentPageModal({ open, onClose, url, suggestedName }: Props) {
  const { currentLanguage: language } = useLanguage();
  const [category, setCategory] = useState<MubCategory>('CLUB_MANAGEMENT');
  const [form, setForm] = useState<MubButtonFormState>(() => emptyMubButtonForm(language));
  const [unlockToken, setUnlockToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCategory, setSavedCategory] = useState<MubCategory | null>(null);

  // Fresh form every time the popup opens.
  useEffect(() => {
    if (!open) return;
    const base = emptyMubButtonForm(language);
    setForm({
      ...base,
      urlToOpen: url,
      translations: { [language]: { shortText: suggestedName.slice(0, 60), extendedText: '' } },
    });
    setCategory(defaultCategory(url));
    setUnlockToken(readMubUnlock('edit'));
    setPassword('');
    setError(null);
    setSavedCategory(null);
  }, [open, url, suggestedName, language]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const headers = (json = false): Record<string, string> => {
    const token = loginToken();
    return {
      ...(json ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(unlockToken ? { 'X-Mub-Unlock': unlockToken } : {}),
    };
  };

  /** Server said the unlock expired: ask for the password again. */
  const relock = () => {
    setUnlockToken(null);
    setError('Your MUB password session expired. Enter the password again.');
  };

  const verify = async () => {
    if (!password.trim() || verifying) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch('/api/mub/verify-access', {
        method: 'POST',
        headers: headers(true),
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { error?: string; unlockToken?: string; expiresAt?: number };
      if (!res.ok || !data.unlockToken || !data.expiresAt) throw new Error(data.error || 'Invalid password.');
      // Every unlock level may write the user's own MUB page.
      writeMubUnlock('edit', data.unlockToken, data.expiresAt);
      setUnlockToken(data.unlockToken);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid password.');
    } finally {
      setVerifying(false);
    }
  };

  const save = async () => {
    if (saving) return;
    const hasText = Object.values(form.translations).some((t) => t.shortText.trim() || t.extendedText.trim());
    if (!hasText) {
      setError('Enter a Short text (the button name).');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const params = new URLSearchParams({ category, scope: 'USER', lang: language });
      const res = await fetch(`/api/mub/buttons?${params.toString()}`, {
        method: 'POST',
        headers: headers(true),
        body: JSON.stringify({
          button: {
            buttonColor: form.buttonColor,
            textFont: form.textFont,
            textColor: form.textColor,
            iconPath: form.iconPath || null,
            iconSource: form.iconSource,
            urlToOpen: form.urlToOpen || null,
            pageToOpen: form.pageToOpen,
            translations: form.translations,
          },
        }),
      });
      const data = (await res.json()) as { error?: string; code?: string };
      if (data.code === 'mub_unlock_required') {
        relock();
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not save the button.');
      setSavedCategory(category);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the button.');
    } finally {
      setSaving(false);
    }
  };

  const uploadIcon = async (file: File) => {
    setUploadingIcon(true);
    setError(null);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/mub/icon-upload', { method: 'POST', headers: headers(), body });
      const data = (await res.json()) as { error?: string; code?: string; path?: string; fileName?: string };
      if (data.code === 'mub_unlock_required') {
        relock();
        return;
      }
      if (!res.ok || !data.path) throw new Error(data.error || 'Could not upload the icon.');
      setForm((f) => ({ ...f, iconPath: data.path ?? '', iconFileName: data.fileName ?? file.name }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload the icon.');
    } finally {
      setUploadingIcon(false);
    }
  };

  const categoryLabel = (id: MubCategory) => MUB_CATEGORIES.find((c) => c.id === id)?.legacyLabel ?? id;

  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-black/40 p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Put this page in MUB"
        className="mt-10 w-full max-w-4xl overflow-hidden rounded-lg bg-white shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-gray-900 px-4 py-2 text-white">
          <h2 className="text-sm font-semibold">Put this page in MUB</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-gray-700">
            <X className="h-4 w-4" />
          </button>
        </div>

        {savedCategory ? (
          <div className="space-y-4 p-6 text-sm">
            <p className="text-green-700">
              The button was added to <strong>{categoryLabel(savedCategory)}</strong> of your MUB page.
            </p>
            <div className="flex gap-2">
              <a
                href={mubPageUrl({ category: savedCategory })}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded bg-red-700 px-4 py-1.5 font-semibold text-white hover:bg-red-800"
              >
                Open my MUB page
              </a>
              <button type="button" onClick={onClose} className="rounded bg-gray-900 px-4 py-1.5 font-semibold text-white">
                Close
              </button>
            </div>
          </div>
        ) : !unlockToken ? (
          <form
            className="space-y-3 p-6 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
          >
            <p className="text-gray-700">Enter your MUB settings password to add a button to your MUB page.</p>
            <input
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full max-w-sm rounded border border-gray-300 px-2 py-1.5"
              placeholder="Password"
              autoComplete="current-password"
            />
            {error ? <p className="text-red-600">{error}</p> : null}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={verifying || !password.trim()}
                className="rounded bg-red-700 px-6 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                {verifying ? 'Checking…' : 'OK'}
              </button>
              <button type="button" onClick={onClose} className="rounded bg-gray-900 px-6 py-1.5 font-semibold text-white">
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 bg-[#fdf3c4] px-3 py-2">
              {MUB_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`rounded px-4 py-1.5 text-sm font-semibold text-white ${
                    category === cat.id ? 'bg-red-700' : 'bg-gray-900 hover:bg-gray-800'
                  }`}
                >
                  {cat.legacyLabel}
                </button>
              ))}
            </div>
            {error ? <p className="bg-red-50 px-4 py-2 text-sm text-red-600">{error}</p> : null}
            <MubButtonEditorForm
              form={form}
              setForm={setForm}
              saving={saving}
              uploadingIcon={uploadingIcon}
              onSave={() => void save()}
              onCancel={onClose}
              onIconUpload={(file) => void uploadIcon(file)}
            />
          </>
        )}
      </div>
    </div>
  );
}
