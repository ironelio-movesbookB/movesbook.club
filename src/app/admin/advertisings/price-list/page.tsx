'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import { getAuthHeaders } from '@/utils/auth.utils';
import {
  ADV_SPACE_MAX_DEADLINES_CAP,
  ADV_SPACE_PACKAGE_SIZES,
  packageLabel,
  type AdvSpacePackageSetting,
  type AdvSpaceSettings,
} from '@/lib/club/advSpaces/advSpaceConstants';

const CKEditorComponent = dynamic(() => import('@/components/news/CKEditor'), {
  ssr: false,
  loading: () => <div className="rounded border border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">Loading editor…</div>,
});

export default function AdvSpacePriceListPage() {
  const [packages, setPackages] = useState<AdvSpacePackageSetting[]>([]);
  const [purchaseHtml, setPurchaseHtml] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState<number>(ADV_SPACE_PACKAGE_SIZES[0]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/adv-space-settings', { headers: getAuthHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load settings');
      const settings = data.settings as AdvSpaceSettings;
      setPackages(settings.packages);
      setPurchaseHtml(settings.purchaseHtml || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updatePkg = (spaces: number, patch: Partial<AdvSpacePackageSetting>) => {
    setPackages((prev) => prev.map((p) => (p.spaces === spaces ? { ...p, ...patch } : p)));
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/adv-space-settings', {
        method: 'PUT',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: { packages, purchaseHtml } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save');
      setPackages(data.settings.packages);
      setPurchaseHtml(data.settings.purchaseHtml || '');
      setNotice('Settings saved');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  const active = packages.find((p) => p.spaces === tab) ?? packages[0];

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">ADV spaces — price list</h1>
        <p className="text-sm text-gray-600">
          Movesbook Team sets the costs of ADV packages that Club Admins can purchase to display sponsors.
        </p>
      </div>

      {error ? <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
      {notice ? <div className="rounded-md bg-green-50 p-3 text-sm text-green-700">{notice}</div> : null}

      <section className="rounded-xl border border-gray-200 bg-[#f5efcf] p-4">
        <div className="mb-3 rounded bg-[#7092be] px-3 py-2 text-sm font-semibold text-white">
          Settings about the advertising of sponsors of third parts
        </div>
        <div className="mb-3 flex flex-wrap gap-1 border-b-2 border-gray-500">
          {ADV_SPACE_PACKAGE_SIZES.map((n) => (
            <button
              key={n}
              type="button"
              className={`rounded-t-lg px-4 py-2 text-sm font-semibold ${
                tab === n ? 'bg-gray-800 text-white' : 'bg-gray-300 text-gray-800 hover:bg-gray-200'
              }`}
              onClick={() => setTab(n)}
            >
              {packageLabel(n)}
            </button>
          ))}
        </div>

        {loading || !active ? (
          <p className="text-sm text-gray-600">Loading…</p>
        ) : (
          <div className="space-y-3 text-sm">
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={active.enabled}
                onChange={(e) => updatePkg(active.spaces, { enabled: e.target.checked })}
              />
              Enabled
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-56">Duration of the advertising</span>
              <input
                type="number"
                min={1}
                max={9999}
                className="w-20 rounded border border-gray-300 px-2 py-1"
                value={active.days}
                onChange={(e) =>
                  updatePkg(active.spaces, {
                    days: Math.min(9999, Math.max(1, Math.round(Number(e.target.value)) || 1)),
                  })
                }
              />
              <span>days</span>
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-56">Cost €</span>
              <input
                type="number"
                min={0}
                step={0.01}
                className="w-28 rounded border border-gray-300 px-2 py-1"
                value={active.cost}
                onChange={(e) => updatePkg(active.spaces, { cost: Number(e.target.value) || 0 })}
              />
            </label>
            <label className="flex flex-wrap items-center gap-3">
              <span className="w-56">Number of deadlines (1–{ADV_SPACE_MAX_DEADLINES_CAP})</span>
              <input
                type="number"
                min={1}
                max={ADV_SPACE_MAX_DEADLINES_CAP}
                className="w-20 rounded border border-gray-300 px-2 py-1"
                value={active.maxDeadlines ?? 3}
                onChange={(e) =>
                  updatePkg(active.spaces, {
                    maxDeadlines: Math.min(
                      ADV_SPACE_MAX_DEADLINES_CAP,
                      Math.max(1, Math.round(Number(e.target.value)) || 1),
                    ),
                  })
                }
              />
              <span className="text-xs text-gray-600">Club may choose this or fewer installments</span>
            </label>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-4">
        <h2 className="mb-2 text-base font-bold text-gray-900">HTML document for Club Admins</h2>
        <p className="mb-3 text-sm text-gray-600">
          Explain which ADV packages clubs can purchase. Shown on the Club purchase page. Same editor as Alert msg.
        </p>
        {!loading ? (
          <CKEditorComponent
            instanceId="adv-space-purchase-html"
            value={purchaseHtml}
            onChange={(html: string) => setPurchaseHtml(html)}
          />
        ) : (
          <p className="text-sm text-gray-500">Loading editor…</p>
        )}
      </section>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving || loading}
          onClick={() => void save()}
          className="rounded bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Update Terms'}
        </button>
      </div>
    </div>
  );
}
