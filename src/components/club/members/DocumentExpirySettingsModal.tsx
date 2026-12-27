'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import {
  defaultDocumentExpirySettings,
  type DocumentControlSettings,
  type DocumentExpiryChannel,
  type DocumentExpirySettings,
} from '@/lib/club/documentExpiry/types';

const CONTROL_ROWS: { key: keyof DocumentExpirySettings['controls']; label: string }[] = [
  { key: 'medical', label: 'Medical certifications' },
  { key: 'id_card', label: 'Identity card' },
  { key: 'passport', label: 'Passport' },
  { key: 'membership', label: 'Membership to the Club' },
  { key: 'sports_membership', label: 'Sports membership card' },
  { key: 'medical_staff', label: 'Medical certifications of the staff' },
];

const CHANNELS: { key: DocumentExpiryChannel; label: string; note?: string }[] = [
  { key: 'mail', label: 'Mail', note: '*' },
  { key: 'sms', label: 'SMS', note: '*' },
  { key: 'whatsapp', label: 'WhatsApp', note: '*' },
  { key: 'telegram', label: 'Telegram', note: '*' },
  { key: 'facebook', label: 'Facebook', note: '*' },
  { key: 'app_notifies', label: 'Movesbook APP — Notifies', note: '°' },
];

type Props = {
  open: boolean;
  onClose: () => void;
};

export default function DocumentExpirySettingsModal({ open, onClose }: Props) {
  const [settings, setSettings] = useState<DocumentExpirySettings>(defaultDocumentExpirySettings());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError('');
    void clubApiFetch<{ settings: DocumentExpirySettings }>('/api/club/document-expiry/settings')
      .then((data) => setSettings(data.settings || defaultDocumentExpirySettings()))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load settings'))
      .finally(() => setLoading(false));
  }, [open]);

  function patchControl(
    key: keyof DocumentExpirySettings['controls'],
    patch: Partial<DocumentControlSettings>,
  ) {
    setSettings((prev) => ({
      ...prev,
      controls: {
        ...prev.controls,
        [key]: { ...prev.controls[key], ...patch },
      },
    }));
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      const data = await clubApiFetch<{ settings: DocumentExpirySettings }>(
        '/api/club/document-expiry/settings',
        { method: 'PUT', body: JSON.stringify({ settings }) },
      );
      setSettings(data.settings);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="flex max-h-[min(92vh,44rem)] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Document expiration settings</h2>
            <p className="text-xs text-gray-500">
              Alerts 30 and 7 days before expiry. Blocks apply if the document is not renewed in time.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-2 hover:bg-gray-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {loading ? <p className="text-sm text-gray-500">Loading…</p> : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}

          <label className="flex items-center gap-2 text-sm font-medium text-gray-800">
            <input
              type="checkbox"
              checked={settings.alertsEnabled}
              onChange={(e) =>
                setSettings((p) => ({ ...p, alertsEnabled: e.target.checked }))
              }
              className="h-4 w-4 rounded border-gray-300"
            />
            Alert to the users for document in expiration
          </label>

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Documents &amp; blocks
            </p>
            {CONTROL_ROWS.map((row) => {
              const c = settings.controls[row.key];
              return (
                <div
                  key={row.key}
                  className="rounded-lg border border-gray-200 bg-slate-50/80 p-3"
                >
                  <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-900">
                    <input
                      type="checkbox"
                      checked={c.enabled}
                      onChange={(e) => patchControl(row.key, { enabled: e.target.checked })}
                      className="h-4 w-4 rounded border-gray-300"
                    />
                    {row.label}
                  </label>
                  <div className="ml-6 flex flex-wrap items-end gap-4">
                    <div className="flex flex-wrap gap-3 text-sm text-gray-700">
                      {(['access', 'renewal', 'booking'] as const).map((b) => (
                        <label key={b} className="inline-flex items-center gap-1.5 capitalize">
                          <input
                            type="checkbox"
                            checked={c.blocks[b]}
                            disabled={!c.enabled}
                            onChange={(e) =>
                              patchControl(row.key, {
                                blocks: { ...c.blocks, [b]: e.target.checked },
                              })
                            }
                            className="h-3.5 w-3.5 rounded border-gray-300"
                          />
                          {b === 'access' ? 'Access' : b === 'renewal' ? 'Renewal' : 'Booking'}
                        </label>
                      ))}
                    </div>
                    <label className="text-sm text-gray-700">
                      Block after{' '}
                      <input
                        type="number"
                        min={0}
                        max={365}
                        disabled={!c.enabled}
                        value={c.blockAfterDays}
                        onChange={(e) =>
                          patchControl(row.key, {
                            blockAfterDays: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="mx-1 w-16 rounded border border-gray-300 px-2 py-1 text-sm"
                      />{' '}
                      days if not renewed
                    </label>
                  </div>
                </div>
              );
            })}
            <p className="text-xs text-gray-500">
              Birthdays and Namedays have no settings. Block names: Access, Renewal, Booking.
            </p>
          </div>

          <div className="space-y-2 border-t border-gray-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Send renewal URL via
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {CHANNELS.map((ch) => (
                <label
                  key={ch.key}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={settings.channels[ch.key]}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        channels: { ...p.channels, [ch.key]: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  {ch.label}
                  {ch.note ? <span className="text-xs text-gray-400">{ch.note}</span> : null}
                </label>
              ))}
            </div>
            <p className="text-xs text-gray-500">
              * From member profile contacts. ° APP Notifies mirrors the renewal page.
              When alerts are on, members receive messages 30 and 7 days before expiry.
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-200 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => void save()}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </div>
    </div>
  );
}
