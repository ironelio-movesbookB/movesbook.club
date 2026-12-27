'use client';

import { useCallback, useEffect, useState } from 'react';
import PublicLinkBanner from '@/components/club/sponsors/PublicLinkBanner';
import {
  defaultMemberAutofillSettings,
  memberAutofillPublicPath,
  type MemberAutofillSettings,
} from '@/lib/club/memberAutofill.shared';
import { getAuthHeaders } from '@/lib/club/servicePurchasesClient';

type Props = {
  orgId: string;
  /** When true, show only the share banner (Link to autofill profile). */
  bannerOnly?: boolean;
};

export default function MemberAutofillSettingsPanel({ orgId, bannerOnly = false }: Props) {
  const [settings, setSettings] = useState<MemberAutofillSettings>(defaultMemberAutofillSettings());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/clubs/${encodeURIComponent(orgId)}/member-autofill`, {
        headers: getAuthHeaders(),
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to load');
      if (json.settings) setSettings(json.settings as MemberAutofillSettings);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await fetch(`/api/clubs/${encodeURIComponent(orgId)}/member-autofill`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Failed to save');
      if (json.settings) setSettings(json.settings as MemberAutofillSettings);
      setMessage('Autofill settings saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  if (!orgId) {
    return (
      <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Select a club or team workspace first.
      </p>
    );
  }

  if (loading) {
    return <p className="text-sm text-gray-500">Loading autofill settings…</p>;
  }

  return (
    <div className="space-y-5">
      <PublicLinkBanner
        title="Link to autofill profile"
        description="Share this link so new members can type their personal data on a phone or computer. Reception saves time — the member fills Username, Mail, Name, Surname, Gender, Nationality, Phone, Privacy and Type of payments."
        path={memberAutofillPublicPath(orgId)}
        qrFileName="member-autofill-qr"
        postBodyHtml="<p>Fill your member profile for our club/team with this secure link.</p>"
        postToAllMembers={false}
      />

      {bannerOnly ? null : (
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm md:p-5">
          <h2 className="text-lg font-bold text-gray-900">Autofill profile — Settings</h2>
          <p className="mt-1 text-sm text-gray-600">
            Configure what the member sees and which documents are required before Confirm.
          </p>

          <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-gray-800">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={settings.enabled}
              onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
            />
            <span>Enable autofill profile link for this club/team</span>
          </label>

          <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-gray-800">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={settings.enableDocuments}
              onChange={(e) =>
                setSettings((s) => ({ ...s, enableDocuments: e.target.checked }))
              }
            />
            <span>Enable the member to add documents requested to the profile filled by the member</span>
          </label>

          <div className="mt-4">
            <label className="mb-1 block text-sm font-semibold text-gray-800">
              Text to be displayed ({settings.displayText.length}/256)
            </label>
            <textarea
              rows={3}
              maxLength={256}
              value={settings.displayText}
              onChange={(e) =>
                setSettings((s) => ({ ...s, displayText: e.target.value.slice(0, 256) }))
              }
              placeholder="Shown to the member when they open the autofill link…"
              className="w-full rounded border border-gray-400 bg-[#fffde7] px-2 py-1.5 text-sm"
            />
          </div>

          {settings.enableDocuments ? (
            <div className="mt-5">
              <h3 className="text-sm font-bold text-gray-900">Documents requested</h3>
              <p className="mt-1 text-xs text-gray-500">
                Documents set as mandatory must be sent otherwise Confirm stays disabled.
              </p>
              <ul className="mt-3 space-y-2">
                {settings.documents.map((doc) => (
                  <li
                    key={doc.key}
                    className="flex flex-wrap items-center gap-3 rounded border border-gray-200 bg-gray-50 px-3 py-2 text-sm"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={doc.enabled}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            documents: s.documents.map((d) =>
                              d.key === doc.key
                                ? {
                                    ...d,
                                    enabled: e.target.checked,
                                    mandatory: e.target.checked ? d.mandatory : false,
                                  }
                                : d,
                            ),
                          }))
                        }
                      />
                      <span className="font-medium text-gray-800">{doc.label}</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs text-gray-700">
                      <input
                        type="checkbox"
                        disabled={!doc.enabled}
                        checked={doc.mandatory}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            documents: s.documents.map((d) =>
                              d.key === doc.key ? { ...d, mandatory: e.target.checked } : d,
                            ),
                          }))
                        }
                      />
                      mandatory*
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save autofill settings'}
            </button>
            {message ? <span className="text-sm text-emerald-700">{message}</span> : null}
            {error ? <span className="text-sm text-red-700">{error}</span> : null}
          </div>
        </div>
      )}
    </div>
  );
}
