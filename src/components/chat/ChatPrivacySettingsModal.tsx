'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import {
  CHAT_PRIVACY_OPTIONS,
  DEFAULT_CHAT_PRIVACY_SETTINGS,
  type ChatPrivacySettings,
} from '@/lib/chat/chatPrivacySettings';

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** "Chat settings": what other people see about me in the chat. */
export default function ChatPrivacySettingsModal({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<ChatPrivacySettings>(DEFAULT_CHAT_PRIVACY_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/chat/privacy-settings', { headers: getAuthHeaders(), cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok) {
          setSettings(data.settings);
          setLoaded(true);
        } else {
          setError(data.error || 'Failed to load the settings');
        }
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load the settings');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/chat/privacy-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(settings),
      });
      if (res.ok) {
        onClose();
        return;
      }
      setError((await res.json().catch(() => null))?.error || 'Failed to save the settings');
    } catch {
      setError('Failed to save the settings');
    }
    setSaving(false);
  };

  // Portal: the toolbar has its own stacking context, which would trap the overlay.
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
      <div
        className="w-full max-w-md rounded-lg bg-white text-left shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="chat-settings-title"
      >
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 id="chat-settings-title" className="text-lg font-bold text-gray-900">
            Chat settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2 px-5 py-4">
          {loaded
            ? CHAT_PRIVACY_OPTIONS.map((option) => (
                <label
                  key={option.key}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-3 py-2.5 hover:bg-gray-50"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={settings[option.key]}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, [option.key]: e.target.checked }))
                    }
                  />
                  <span className="text-sm text-gray-800">{option.label}</span>
                </label>
              ))
            : !error && <p className="text-sm text-gray-500">Loading…</p>}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </div>

        <div className="flex gap-2 border-t border-gray-200 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={!loaded || saving}
            className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
