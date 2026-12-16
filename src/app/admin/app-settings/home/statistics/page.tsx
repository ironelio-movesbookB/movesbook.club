'use client';

import { useEffect, useState } from 'react';
import { Field } from '@/components/admin/app-settings/Field';
import { IconPicker } from '@/components/admin/app-settings/IconPicker';
import { SaveBar } from '@/components/admin/app-settings/SaveBar';
import { fetchSettings, saveSettings } from '@/lib/app-settings/api-client';
import type { TrainProSettings, TrainStat } from '@/lib/app-settings/types';

export default function StatisticsPage() {
  const [trainPro, setTrainPro] = useState<TrainProSettings | null>(null);
  const [stats, setStats] = useState<TrainStat[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    const s = await fetchSettings();
    setTrainPro(s.trainPro);
    setStats(s.trainPro.stats.map((item) => ({ ...item })));
  }

  useEffect(() => {
    load().catch(() => setMessage('Failed to load settings'));
  }, []);

  async function onSave() {
    if (!trainPro) return;
    setSaving(true);
    setMessage('');
    try {
      const next = { ...trainPro, stats };
      await saveSettings({
        trainPro: next,
        i18n: {
          en: Object.fromEntries(
            stats.flatMap((stat, i) => [
              [`train.stat${i + 1}Value`, stat.value],
              [`train.stat${i + 1}Label`, stat.label],
            ])
          ),
        },
      });
      setTrainPro(next);
      setMessage('Statistics saved.');
    } catch {
      setMessage('Save failed.');
    } finally {
      setSaving(false);
    }
  }

  if (!trainPro) return <p className="text-zinc-400">Loading…</p>;

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold">Statistics</h1>
      <p className="mt-2 text-zinc-400">
        Home metric tiles (workouts, calories, hours, satisfaction). Pick an
        icon from the map — no technical names needed.
      </p>

      <div className="mt-6 space-y-4">
        {stats.map((stat, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4"
          >
            <p className="mb-3 text-sm font-medium text-zinc-300">
              Stat {idx + 1}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Value"
                value={stat.value}
                onChange={(v) => {
                  const next = [...stats];
                  next[idx] = { ...stat, value: v };
                  setStats(next);
                }}
              />
              <Field
                label="Label"
                value={stat.label}
                onChange={(v) => {
                  const next = [...stats];
                  next[idx] = { ...stat, label: v };
                  setStats(next);
                }}
              />
            </div>
            <div className="mt-3">
              <IconPicker
                label="Icon"
                value={stat.icon || 'barbell-outline'}
                onChange={(icon) => {
                  const next = [...stats];
                  next[idx] = { ...stat, icon };
                  setStats(next);
                }}
              />
            </div>
          </div>
        ))}
      </div>

      <SaveBar
        saving={saving}
        message={message}
        onSave={onSave}
        onReset={() => load()}
      />
    </div>
  );
}
