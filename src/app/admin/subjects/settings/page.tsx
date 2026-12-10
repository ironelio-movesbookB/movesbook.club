'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSubjectAdminGate } from '@/components/subjects/admin/useSubjectAdminGate';
import { subjectAdminFetch } from '@/lib/subjects/subjectClient';
import {
  SUBJECT_CURRENT_PAGE_SETTING_KEY,
  SUBJECT_SECTION_PAIRS,
  SUBJECT_VIEW_MODES,
  subjectPairKey,
  subjectPairLabel,
  type SubjectViewMode,
} from '@/lib/subjects/subjectConstants';

const ROWS = [
  ...SUBJECT_SECTION_PAIRS.map((p) => ({ key: subjectPairKey(p.section, p.subsection), label: subjectPairLabel(p.section, p.subsection) })),
  { key: SUBJECT_CURRENT_PAGE_SETTING_KEY, label: 'Subject of the current page' },
];

/** Settings → "Modality Of View" (PHP admins/subject_settings). */
export default function AdminSubjectSettingsPage() {
  const router = useRouter();
  const ready = useSubjectAdminGate();
  const [settings, setSettings] = useState<Record<string, SubjectViewMode> | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!ready) return;
    subjectAdminFetch<{ settings: Record<string, SubjectViewMode> }>('/api/admin/subjects/settings')
      .then((d) => setSettings(d.settings))
      .catch((e) => setMessage({ ok: false, text: e.message }));
  }, [ready]);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    setMessage(null);
    try {
      const d = await subjectAdminFetch<{ settings: Record<string, SubjectViewMode> }>('/api/admin/subjects/settings', {
        method: 'PUT',
        json: { settings },
      });
      setSettings(d.settings);
      setMessage({ ok: true, text: 'Settings saved.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  if (!ready) return null;

  return (
    <div className="p-4">
      <div className="border border-gray-300 bg-white">
        <h1 className="border-b border-gray-300 bg-[#e3e3e3] px-3 py-1.5 text-base font-bold text-gray-900">
          Modality Of View
        </h1>
        <div className="p-4">
          {!settings ? (
            <p className="text-sm text-gray-500">{message?.text ?? 'Loading…'}</p>
          ) : (
            <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,220px)_minmax(0,1fr)] items-center gap-x-6 gap-y-2">
              {ROWS.map((row) => (
                <label key={row.key} className="contents">
                  <span className="text-right text-[15px] text-gray-700">{row.label}</span>
                  <select
                    value={settings[row.key]}
                    onChange={(e) => setSettings((s) => ({ ...s!, [row.key]: e.target.value as SubjectViewMode }))}
                    className="w-full rounded-sm border border-gray-300 px-2 py-1.5 text-sm text-gray-900"
                  >
                    {SUBJECT_VIEW_MODES.map((m) => (
                      <option key={m.key} value={m.key}>-{m.label}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
          {message && settings ? (
            <p className={`mt-3 text-center text-sm ${message.ok ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>
          ) : null}
          <div className="mt-6 flex justify-center gap-5">
            <button
              type="button"
              onClick={save}
              disabled={!settings || saving}
              className="rounded border border-red-800 bg-[#e53935] px-4 py-1.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => router.push('/admin/subjects')}
              className="rounded border border-red-800 bg-[#e53935] px-4 py-1.5 text-sm font-bold text-white hover:bg-red-700"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
