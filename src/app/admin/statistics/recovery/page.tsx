'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getAdminBearerToken } from '@/lib/admin/clientAdminAuth';
import {
  COST_RECOVERY_CASES,
  COST_RECOVERY_LANGUAGES,
  COST_RECOVERY_TYPES,
  COST_RECOVERY_VERSIONS,
  emptyCostRecoveryPlan,
  type CostRecoveryCaseId,
  type CostRecoveryPayload,
  type CostRecoveryPlan,
  type CostRecoveryType,
  type CostRecoveryVersion,
} from '@/lib/admin/costRecoveryTypes';
import CostRecoveryGrid from '@/components/admin/statistics/costRecovery/CostRecoveryGrid';
import CostRecoveryChartModal, {
  type CostRecoveryChartRow,
} from '@/components/admin/statistics/costRecovery/CostRecoveryChartModal';
import CostRecoveryCopyColumnModal from '@/components/admin/statistics/costRecovery/CostRecoveryCopyColumnModal';

type ChartTarget =
  | { kind: 'type'; type: CostRecoveryType; caseId: CostRecoveryCaseId }
  | { kind: 'language'; language: string; caseId: CostRecoveryCaseId };

type CopyTarget = {
  type: CostRecoveryType;
  sourceCase: CostRecoveryCaseId;
};

type DraftKey = `${CostRecoveryVersion}:${CostRecoveryCaseId}`;

function draftKey(version: CostRecoveryVersion, caseId: CostRecoveryCaseId): DraftKey {
  return `${version}:${caseId}`;
}

export default function CostRecoveryPlanPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CostRecoveryPayload | null>(null);
  /** Unsaved edits per version + case (Apply saves that grid only). */
  const [drafts, setDrafts] = useState<Partial<Record<DraftKey, CostRecoveryPlan>>>({});
  const [version, setVersion] = useState<CostRecoveryVersion>('base');
  const [savingCase, setSavingCase] = useState<CostRecoveryCaseId | null>(null);
  const [chart, setChart] = useState<ChartTarget | null>(null);
  const [copyColumn, setCopyColumn] = useState<CopyTarget | null>(null);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!localStorage.getItem('adminUser')) {
      router.push('/');
      return;
    }
    setAuthChecked(true);
  }, [router]);

  const load = useCallback(async () => {
    const token = getAdminBearerToken();
    if (!token) {
      setError('Not authenticated');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/statistics/cost-recovery', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Failed (${res.status})`);
      setData(body as CostRecoveryPayload);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load the cost recovery plan');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authChecked) void load();
  }, [authChecked, load]);

  const real = data?.real[version] ?? null;

  const planAt = useCallback(
    (v: CostRecoveryVersion, caseId: CostRecoveryCaseId): CostRecoveryPlan =>
      drafts[draftKey(v, caseId)] ?? data?.plans[v]?.[caseId] ?? emptyCostRecoveryPlan(),
    [drafts, data],
  );

  const planFor = (caseId: CostRecoveryCaseId): CostRecoveryPlan => planAt(version, caseId);

  const dirtyFor = (caseId: CostRecoveryCaseId) => Boolean(drafts[draftKey(version, caseId)]);

  const editPlanAt = (
    v: CostRecoveryVersion,
    caseId: CostRecoveryCaseId,
    update: (p: CostRecoveryPlan) => CostRecoveryPlan,
  ) => {
    const current = planAt(v, caseId);
    setDrafts((prev) => ({ ...prev, [draftKey(v, caseId)]: update(current) }));
  };

  const editPlan = (caseId: CostRecoveryCaseId, update: (p: CostRecoveryPlan) => CostRecoveryPlan) => {
    editPlanAt(version, caseId, update);
  };

  /** Copy one typology column (Cost + Plan N° for all languages) to another version/case draft. */
  const confirmCopyColumn = (target: { version: CostRecoveryVersion; caseId: CostRecoveryCaseId }) => {
    if (!copyColumn) return;
    const { type, sourceCase } = copyColumn;
    if (target.version === version && target.caseId === sourceCase) {
      setCopyColumn(null);
      return;
    }
    const source = planAt(version, sourceCase);
    const cost = source.costs[type];
    editPlanAt(target.version, target.caseId, (dest) => {
      const nextPlanN = { ...dest.planN };
      for (const lang of COST_RECOVERY_LANGUAGES) {
        nextPlanN[lang.code] = {
          ...nextPlanN[lang.code]!,
          [type]: source.planN[lang.code]?.[type] ?? 0,
        };
      }
      return {
        ...dest,
        costs: { ...dest.costs, [type]: cost },
        planN: nextPlanN,
      };
    });
    const typeLabel = COST_RECOVERY_TYPES.find((t) => t.id === type)?.label ?? type;
    const toVersion = COST_RECOVERY_VERSIONS.find((v) => v.id === target.version)?.label ?? target.version;
    const toCase = COST_RECOVERY_CASES.find((c) => c.id === target.caseId)?.label ?? target.caseId;
    setCopyNotice(
      `Copied ${typeLabel} → Version ${toVersion} · ${toCase}. Open that version/case and click Apply to save.`,
    );
    setCopyColumn(null);
  };

  const apply = async (caseId: CostRecoveryCaseId) => {
    const key = draftKey(version, caseId);
    const draft = drafts[key];
    const token = getAdminBearerToken();
    if (!draft || !token) return;
    setSavingCase(caseId);
    try {
      const res = await fetch('/api/admin/statistics/cost-recovery', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ version, case: caseId, plan: draft }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Failed (${res.status})`);
      setData((prev) =>
        prev
          ? {
              ...prev,
              plans: {
                ...prev.plans,
                [version]: {
                  ...prev.plans[version],
                  [caseId]: body.plan,
                },
              },
            }
          : prev,
      );
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save');
    } finally {
      setSavingCase(null);
    }
  };

  const chartView = useMemo<{ title: string; rows: CostRecoveryChartRow[] } | null>(() => {
    if (!chart || !real) return null;
    const plan = planFor(chart.caseId);
    const versionLabel = COST_RECOVERY_VERSIONS.find((v) => v.id === version)?.label ?? '';
    const caseLabel = COST_RECOVERY_CASES.find((c) => c.id === chart.caseId)?.label ?? '';
    const cell = (lang: string, type: CostRecoveryType) => {
      const planN = plan.planN[lang]?.[type] ?? 0;
      const r = real[lang]?.[type] ?? { n: 0, eur: 0 };
      return {
        planN,
        planEur: Math.round(plan.costs[type] * planN * 100) / 100,
        realN: r.n,
        realEur: r.eur,
      };
    };
    if (chart.kind === 'type') {
      const t = COST_RECOVERY_TYPES.find((x) => x.id === chart.type)!;
      return {
        title: `${t.label} — all languages · Version ${versionLabel} · ${caseLabel}`,
        rows: COST_RECOVERY_LANGUAGES.map((l) => ({
          key: l.code,
          label: l.label,
          plannedColor: t.color,
          pieColor: l.color,
          ...cell(l.code, t.id),
        })),
      };
    }
    const l = COST_RECOVERY_LANGUAGES.find((x) => x.code === chart.language)!;
    return {
      title: `${l.label} — all types of users · Version ${versionLabel} · ${caseLabel}`,
      rows: COST_RECOVERY_TYPES.map((t) => ({
        key: t.id,
        label: t.label,
        plannedColor: t.color,
        pieColor: t.color,
        ...cell(l.code, t.id),
      })),
    };
    // planFor depends on drafts/data/version — intentionally listed via those deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, real, version, drafts, data]);

  if (!authChecked) return null;

  return (
    <div className="h-full min-h-0 overflow-y-auto bg-white p-3 md:p-4">
      <div className="mb-4 bg-gradient-to-b from-[#0b2f4a] to-[#06192a] px-4 py-2.5 text-center shadow">
        <h1 className="inline text-lg font-semibold text-[#d9e04a]">
          Cost recovery plan &amp; Subscription revenue
        </h1>
        <span className="ml-2 text-xs text-[#d9e04a]">
          – scanning of subscriptions and payments done for each typology of users
        </span>
      </div>

      <div className="mb-4 flex flex-wrap justify-center gap-6 md:gap-10">
        {COST_RECOVERY_VERSIONS.map((v) => {
          const active = v.id === version;
          const hasDraft = COST_RECOVERY_CASES.some((c) => drafts[draftKey(v.id, c.id)]);
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => setVersion(v.id)}
              aria-pressed={active}
              className={`min-w-[10rem] border px-6 py-2 text-sm text-white shadow transition ${
                active
                  ? 'border-[#ffe600] bg-[#3a3a3a] ring-2 ring-[#ffe600]'
                  : 'border-gray-600 bg-[#5a5a5a] hover:bg-[#4a4a4a]'
              }`}
            >
              Version <b style={{ color: v.accent }}>{v.label}</b>
              {hasDraft ? <span className="ml-1 text-[#ff8a80]">*</span> : null}
            </button>
          );
        })}
      </div>

      <p className="mb-4 text-center text-sm text-gray-600">
        Two simulation copies per version — <b>CASE 1</b> and <b>CASE 2</b>. Real N° / € are the same;
        Plan and Cost are independent for each scenario.
      </p>

      {error ? (
        <div className="mb-3 border border-[#e0a0a0] bg-[#fde8e8] px-4 py-2.5 text-sm text-[#8a1f1f]">
          {error}
        </div>
      ) : null}

      {copyNotice ? (
        <div className="mb-3 flex items-start justify-between gap-3 border border-[#a0c4e0] bg-[#e8f4fd] px-4 py-2.5 text-sm text-[#1f4a6e]">
          <span>{copyNotice}</span>
          <button
            type="button"
            className="shrink-0 text-xs font-semibold underline"
            onClick={() => setCopyNotice(null)}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="p-8 text-center text-gray-500">Loading…</div>
      ) : real ? (
        <div className="space-y-8">
          {COST_RECOVERY_CASES.map((c) => {
            const plan = planFor(c.id);
            const dirty = dirtyFor(c.id);
            return (
              <section key={c.id} className="rounded border border-gray-300 bg-[#fafafa] p-3 shadow-sm">
                <div className="mb-3 flex items-center justify-between gap-3 border-b border-gray-300 pb-2">
                  <h2 className="text-base font-bold tracking-wide text-gray-900">{c.label}</h2>
                  <span className="text-xs text-gray-500">
                    Version {COST_RECOVERY_VERSIONS.find((v) => v.id === version)?.label} · simulation
                  </span>
                </div>
                <CostRecoveryGrid
                  key={`${version}:${c.id}`}
                  plan={plan}
                  real={real}
                  dirty={dirty}
                  saving={savingCase === c.id}
                  onCostChange={(type, cost) =>
                    editPlan(c.id, (p) => ({ ...p, costs: { ...p.costs, [type]: cost } }))
                  }
                  onPlanChange={(language, type, n) =>
                    editPlan(c.id, (p) => ({
                      ...p,
                      planN: { ...p.planN, [language]: { ...p.planN[language]!, [type]: n } },
                    }))
                  }
                  onApply={() => void apply(c.id)}
                  onChartTrend={(type) => setChart({ kind: 'type', type, caseId: c.id })}
                  onLanguageOpen={(language) => setChart({ kind: 'language', language, caseId: c.id })}
                  onCopyColumn={(type) => setCopyColumn({ type, sourceCase: c.id })}
                />
              </section>
            );
          })}
        </div>
      ) : null}

      {chartView ? (
        <CostRecoveryChartModal
          title={chartView.title}
          rows={chartView.rows}
          onClose={() => setChart(null)}
        />
      ) : null}

      {copyColumn ? (
        <CostRecoveryCopyColumnModal
          type={copyColumn.type}
          sourceVersion={version}
          sourceCase={copyColumn.sourceCase}
          onClose={() => setCopyColumn(null)}
          onConfirm={confirmCopyColumn}
        />
      ) : null}
    </div>
  );
}
