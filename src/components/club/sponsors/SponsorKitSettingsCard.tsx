'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { inputClass, labelClass, primaryButton, secondaryButton } from '@/components/club/sponsors/sponsorUi';
import { sponsorApi } from '@/lib/club/sponsors/sponsorClient';
import {
  DEFAULT_SPONSOR_KIT_SETTINGS,
  SPONSOR_REPORT_MAX_INTERVAL_DAYS,
  sponsorHeaderBackground,
  type SponsorKitSettings,
} from '@/lib/club/sponsors/sponsorKitSettings';

const CKEditorComponent = dynamic(() => import('@/components/news/CKEditor'), {
  ssr: false,
  loading: () => (
    <div className="min-h-[140px] rounded-md border border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
      Loading editor…
    </div>
  ),
});

function ContractTermsFields({
  loaded,
  prefix,
  form,
  set,
}: {
  loaded: boolean;
  prefix: 'contract1' | 'contract2';
  form: SponsorKitSettings;
  set: <K extends keyof SponsorKitSettings>(key: K, value: SponsorKitSettings[K]) => void;
}) {
  const durationKey = `${prefix}DurationDays` as keyof SponsorKitSettings;
  const maxKey = `${prefix}MaxDeadlines` as keyof SponsorKitSettings;
  const everyKey = `${prefix}EveryDays` as keyof SponsorKitSettings;
  const costKey = `${prefix}TotalCost` as keyof SponsorKitSettings;
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="block">
        <span className={labelClass}>Duration (days)</span>
        <input
          type="number"
          min={1}
          className={inputClass}
          disabled={!loaded}
          value={form[durationKey] as number}
          onChange={(e) =>
            set(durationKey, Math.max(1, Math.round(Number(e.target.value)) || 365) as SponsorKitSettings[typeof durationKey])
          }
        />
      </label>
      <label className="block">
        <span className={labelClass}>Max deadlines</span>
        <input
          type="number"
          min={1}
          max={12}
          className={inputClass}
          disabled={!loaded}
          value={form[maxKey] as number}
          onChange={(e) =>
            set(
              maxKey,
              Math.min(12, Math.max(1, Math.round(Number(e.target.value)) || 4)) as SponsorKitSettings[typeof maxKey],
            )
          }
        />
      </label>
      <label className="block">
        <span className={labelClass}>Every (days)</span>
        <input
          type="number"
          min={1}
          className={inputClass}
          disabled={!loaded}
          value={form[everyKey] as number}
          onChange={(e) =>
            set(everyKey, Math.max(1, Math.round(Number(e.target.value)) || 90) as SponsorKitSettings[typeof everyKey])
          }
        />
      </label>
      <label className="block">
        <span className={labelClass}>Total cost (€)</span>
        <input
          type="number"
          min={0}
          step="0.01"
          className={inputClass}
          disabled={!loaded}
          value={form[costKey] as number}
          onChange={(e) => set(costKey, Math.max(0, Number(e.target.value) || 0) as SponsorKitSettings[typeof costKey])}
        />
      </label>
    </div>
  );
}

/** Header of the sponsorship kit and of the sponsor report, and how often the report is sent. */
export default function SponsorKitSettingsCard() {
  const [form, setForm] = useState<SponsorKitSettings>(DEFAULT_SPONSOR_KIT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [previewWhich, setPreviewWhich] = useState<1 | 2 | null>(null);

  useEffect(() => {
    sponsorApi<{ settings: SponsorKitSettings }>('/settings')
      .then((d) => {
        setForm(d.settings);
        setLoaded(true);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load the settings'));
  }, []);

  const set = <K extends keyof SponsorKitSettings>(key: K, value: SponsorKitSettings[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const d = await sponsorApi<{ settings: SponsorKitSettings }>('/settings', {
        method: 'PUT',
        body: JSON.stringify({ settings: form }),
      });
      setForm(d.settings);
      setNotice('Settings saved');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="mb-1 text-base font-bold text-gray-900">Kit and report settings</h2>
      <p className="mb-4 text-sm text-gray-600">
        Choose the header of the sponsorship kit and of the sponsor report, and how often the report is sent.
      </p>

      {error ? <div className="mb-3 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}
      {notice ? <div className="mb-3 rounded-md bg-green-50 p-3 text-sm text-green-700">{notice}</div> : null}

      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-gray-800">
            <input
              type="checkbox"
              checked={form.useBanner}
              disabled={!loaded}
              onChange={(e) => set('useBanner', e.target.checked)}
            />
            Use the club / team banner in the header
          </label>
          {!form.useBanner ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className={labelClass}>Gradient from</span>
                <input
                  type="color"
                  className="h-10 w-full cursor-pointer rounded-md border border-gray-300 bg-white p-1"
                  value={form.gradientFrom}
                  onChange={(e) => set('gradientFrom', e.target.value)}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Gradient to</span>
                <input
                  type="color"
                  className="h-10 w-full cursor-pointer rounded-md border border-gray-300 bg-white p-1"
                  value={form.gradientTo}
                  onChange={(e) => set('gradientTo', e.target.value)}
                />
              </label>
            </div>
          ) : (
            <p className="text-xs text-gray-500">
              Without a banner, or when this option is off, a gradient with the colors you choose is used.
            </p>
          )}
          <div
            className="flex h-16 items-center justify-center rounded-lg text-sm font-bold text-white"
            style={sponsorHeaderBackground(form.useBanner ? { ...form, useBanner: false } : form, null)}
          >
            {form.useBanner ? 'Club banner (gradient fallback)' : 'Header preview'}
          </div>
        </div>

        <div>
          <label className="block">
            <span className={labelClass}>How many days after the last submission should the new report be sent?</span>
            <input
              type="number"
              min={0}
              max={SPONSOR_REPORT_MAX_INTERVAL_DAYS}
              className={`${inputClass} max-w-[160px]`}
              value={form.reportIntervalDays}
              disabled={!loaded}
              onChange={(e) =>
                set(
                  'reportIntervalDays',
                  Math.min(SPONSOR_REPORT_MAX_INTERVAL_DAYS, Math.max(0, Math.round(Number(e.target.value)) || 0)),
                )
              }
            />
          </label>
          <p className="mt-1 text-xs text-gray-500">0 = the report is never sent automatically.</p>
        </div>
      </div>

      <div className="mt-5 grid gap-5 border-t border-gray-100 pt-5 md:grid-cols-2">
        <div>
          <span className={labelClass}>User Homepage — sponsors at a time</span>
          <div className="mt-2 flex gap-4 text-sm">
            {([1, 2] as const).map((n) => (
              <label key={n} className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="userHomepageSlots"
                  checked={form.userHomepageSlots === n}
                  disabled={!loaded}
                  onChange={() => set('userHomepageSlots', n)}
                />
                {n}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-gray-500">How many User Homepage sponsors rotate together on MY PAGE.</p>
        </div>
        <div>
          <span className={labelClass}>Members app (MY CLUB) — SPONSORED position</span>
          <div className="mt-2 flex gap-4 text-sm">
            {(
              [
                { v: 'top' as const, label: 'Top of right sidebar' },
                { v: 'bottom' as const, label: 'Bottom of right sidebar' },
              ] as const
            ).map((opt) => (
              <label key={opt.v} className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="radio"
                  name="membersAppPosition"
                  checked={form.membersAppPosition === opt.v}
                  disabled={!loaded}
                  onChange={() => set('membersAppPosition', opt.v)}
                />
                {opt.label}
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 space-y-4 border-t border-gray-100 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-gray-900">Set Contract</h3>
            <p className="text-xs text-gray-600">
              Two HTML contracts for the public “Purchase a sponsorship” wizard (invite / kit).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondaryButton} disabled={!loaded} onClick={() => setPreviewWhich(1)}>
              Preview 1
            </button>
            <button type="button" className={secondaryButton} disabled={!loaded} onClick={() => setPreviewWhich(2)}>
              Preview 2
            </button>
          </div>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <div>
            <span className={labelClass}>Contract 1 (HTML)</span>
            <div className="mt-1 min-h-[160px]">
              {loaded ? (
                <CKEditorComponent value={form.contractHtml1} onChange={(html) => set('contractHtml1', html)} />
              ) : (
                <div className="min-h-[140px] rounded-md border border-gray-200 bg-gray-50" />
              )}
            </div>
            <ContractTermsFields loaded={loaded} prefix="contract1" form={form} set={set} />
          </div>
          <div>
            <span className={labelClass}>Contract 2 (HTML)</span>
            <div className="mt-1 min-h-[160px]">
              {loaded ? (
                <CKEditorComponent value={form.contractHtml2} onChange={(html) => set('contractHtml2', html)} />
              ) : (
                <div className="min-h-[140px] rounded-md border border-gray-200 bg-gray-50" />
              )}
            </div>
            <ContractTermsFields loaded={loaded} prefix="contract2" form={form} set={set} />
          </div>
        </div>
      </div>

      <div className="mt-4 flex justify-end">
        <button type="button" className={primaryButton} disabled={saving || !loaded} onClick={save}>
          {saving ? 'Saving…' : 'Save settings'}
        </button>
      </div>

      {previewWhich ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h4 className="text-base font-bold">Preview — Contract {previewWhich}</h4>
              <button type="button" className={secondaryButton} onClick={() => setPreviewWhich(null)}>
                Close
              </button>
            </div>
            <div
              className="prose prose-sm max-w-none rounded-lg border border-gray-200 bg-gray-50 p-4"
              dangerouslySetInnerHTML={{
                __html:
                  (previewWhich === 1 ? form.contractHtml1 : form.contractHtml2) ||
                  '<p class="text-gray-500">Empty contract.</p>',
              }}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}