'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Building2, CalendarDays, ChevronDown, ChevronUp, User } from 'lucide-react';
import { createProcedureClient } from '@/lib/club/procedureClient';
import { getProcedureDefinition } from '@/lib/procedures/registry';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';
import type { MemberDebtFormOptions } from '@/lib/procedures/memberDebtFormOptions';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';

const fieldInputClass =
  'h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15';

function FieldRow({
  label,
  children,
  labelExtra,
}: {
  label: string;
  children: ReactNode;
  labelExtra?: ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-700">
        {labelExtra}
        <span>{label}</span>
      </span>
      {children}
    </label>
  );
}

export default function DebtMemberForm() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const presetMemberId =
    (typeof params?.memberId === 'string' ? params.memberId : '') ||
    searchParams?.get('memberId') ||
    searchParams?.get('userId') ||
    '';
  const def = getProcedureDefinition(PROCEDURE_TYPE_CODES.MEMBER_DEBT)!;
  const client = useMemo(
    () => createProcedureClient(PROCEDURE_TYPE_CODES.MEMBER_DEBT),
    [],
  );

  const [options, setOptions] = useState<MemberDebtFormOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [memberLoading, setMemberLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [companyOpen, setCompanyOpen] = useState(false);

  const [memberId, setMemberId] = useState('');
  const [amount, setAmount] = useState('');
  // PHP starts empty; user picks a date via the datepicker.
  const [debtDate, setDebtDate] = useState('');
  const [causal, setCausal] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [typologyOfDeadline, setTypologyOfDeadline] = useState('5');
  const [openPaymentAfterSave, setOpenPaymentAfterSave] = useState(false);
  const [companyId, setCompanyId] = useState('');

  useEffect(() => {
    client
      .fetchFormOptions<MemberDebtFormOptions>()
      .then((opts) => {
        setOptions(opts);
        if (
          presetMemberId &&
          opts.members.some((m) => m.id === presetMemberId)
        ) {
          setMemberId(presetMemberId);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Load failed'))
      .finally(() => setLoading(false));
  }, [client, presetMemberId]);

  const selectedMember = options?.members.find((m) => m.id === memberId);
  const selectedCompany = options?.companies.find((c) => c.id === companyId);
  const memberImageUrl = resolvePublicImageUrl(selectedMember?.image);
  const total = Number(amount) || 0;

  useEffect(() => {
    if (!memberId) return;
    setMemberLoading(true);
    const t = window.setTimeout(() => setMemberLoading(false), 250);
    return () => window.clearTimeout(t);
  }, [memberId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!memberId) return setError('Please select a member.');
    if (total <= 0) return setError('Please enter amount.');
    if (!debtDate) return setError('Please enter date.');
    if (!causal.trim()) return setError('Please enter causal.');

    setSaving(true);
    try {
      const result = await client.createRecord({
        memberId,
        totalAmount: total,
        recordDate: debtDate,
        dueDate: debtDate,
        causal: causal.trim(),
        notes: causal.trim(),
        operatorId: operatorId || null,
        typologyOfDeadline,
        companyId: companyId || null,
        companyName: selectedCompany?.name ?? null,
        openPaymentAfterSave,
      });

      if (openPaymentAfterSave && result.recordId) {
        router.push(def.routes.paymentDetail(result.recordId));
      } else {
        router.push(def.routes.deadlines);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto flex min-h-56 max-w-4xl items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-600 shadow-sm" role="status">
        <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />
        Loading debt form...
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="procedure-form debt-member-form mx-auto max-w-4xl overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-sm">
      {error && (
        <div className="mx-4 mt-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:mx-6" role="alert">
          {error}
        </div>
      )}

      {/* Member + profile image */}
      <section className="border-b border-slate-200 bg-[#f7faf8] px-4 py-5 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[minmax(0,1fr)_72px]">
          <label className="block min-w-0">
            <span className="mb-1.5 block text-sm font-semibold text-slate-800">Member</span>
            <select
              className={fieldInputClass}
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
            >
              <option value="">Select a member</option>
              {options?.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-400 shadow-sm">
              {memberImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={memberImageUrl}
                  alt={selectedMember?.name || 'Member'}
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display =
                      'none';
                    const fallback = e.currentTarget
                      .nextElementSibling as HTMLElement | null;
                    if (fallback) fallback.classList.remove('hidden');
                  }}
                />
              ) : null}
              <div
                className={`flex h-full w-full items-center justify-center bg-slate-100 ${
                  memberImageUrl ? 'hidden' : ''
                }`}
              >
                <User aria-hidden="true" className="h-7 w-7" />
              </div>
          </div>
        </div>

        {memberLoading && (
          <div className="flex items-center gap-2 pt-3 text-xs text-slate-500" role="status">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />
            Updating member details...
          </div>
        )}
      </section>

      {/* Pay a member section */}
      <section className="border-b border-slate-200">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#e6f2ec] text-teal-800">
            <CalendarDays aria-hidden="true" className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Debt details</h2>
            <p className="mt-0.5 text-xs text-slate-500">Enter the amount, date, and reason for this debt.</p>
          </div>
        </div>

        <div className="px-4 py-5 sm:px-6 sm:py-6">
          <div className="mx-auto grid max-w-3xl grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
            <FieldRow label="Amount">
              <input
                type="number"
                min="0.01"
                step="0.01"
                className={fieldInputClass}
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </FieldRow>

            <FieldRow
              label="Date"
              labelExtra={
                <CalendarDays
                  aria-hidden="true"
                  className="h-4 w-4 text-gray-600"
                />
              }
            >
              <input
                type="date"
                className={fieldInputClass}
                value={debtDate}
                onChange={(e) => setDebtDate(e.target.value)}
              />
            </FieldRow>

            <FieldRow label="Reason">
              <select
                className={fieldInputClass}
                value={causal}
                onChange={(e) => setCausal(e.target.value)}
              >
                <option value="">Select a reason</option>
                <option value="Subscription">Subscription</option>
                <option value="Supplementary contribution">Supplementary contribution</option>
                <option value="Materials">Materials</option>
                <option value="Sponsors">Sponsors</option>
                <option value="Costs for fields and/or gyms">Costs for fields and/or gyms</option>
                <option value="Routine">Routine</option>
                <option value="Extraordinary">Extraordinary</option>
                <option value="Other">Other</option>
              </select>
            </FieldRow>

            <FieldRow label="Operator">
              <select
                className={fieldInputClass}
                value={operatorId}
                onChange={(e) => setOperatorId(e.target.value)}
              >
                <option value="">Select</option>
                {options?.operators.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </FieldRow>

            <FieldRow label="Typology of Deadline">
              <select
                className={fieldInputClass}
                value={typologyOfDeadline}
                onChange={(e) => setTypologyOfDeadline(e.target.value)}
              >
                {options?.typologies.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </FieldRow>

            <div className="flex items-start gap-3 rounded-md bg-slate-50 p-3 sm:col-span-2">
              <input
                id="open-payment-after-save"
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-teal-700"
                checked={openPaymentAfterSave}
                onChange={(e) => setOpenPaymentAfterSave(e.target.checked)}
              />
              <label
                htmlFor="open-payment-after-save"
                className="text-sm leading-5 text-slate-700"
              >
                Open form of &quot;payment of deadlines&quot; after saving this
                debt.
              </label>
            </div>
          </div>
        </div>

      </section>

      <section>
        <button
          type="button"
          onClick={() => setCompanyOpen((v) => !v)}
          aria-expanded={companyOpen}
          aria-controls="debt-company-options"
          className="flex min-h-14 w-full items-center justify-between px-4 py-3 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700 sm:px-6"
        >
          <span className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-100 text-slate-600"><Building2 aria-hidden="true" className="h-5 w-5" /></span>
            <span>
              <span className="block text-sm font-semibold text-slate-800">Company allocation</span>
              <span className="mt-0.5 block text-xs font-normal text-slate-500">Optional company and revenue settings</span>
            </span>
          </span>
          {companyOpen ? <ChevronUp aria-hidden="true" className="h-5 w-5 text-slate-500" /> : <ChevronDown aria-hidden="true" className="h-5 w-5 text-slate-500" />}
        </button>
        {companyOpen && (
          <div id="debt-company-options" className="space-y-5 border-t border-slate-200 bg-[#fbfcfb] px-4 py-5 sm:px-6">
            <p className="text-sm text-slate-600">
              If your club uses multiple companies, choose which company should own this debt.
            </p>
            <div className="max-w-md">
              <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="debt-company">Company</label>
              <select
                id="debt-company"
                className={fieldInputClass}
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
              >
                <option value="">Default = main company</option>
                {options?.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="border-t border-slate-200 pt-4">
              <h3 className="text-sm font-semibold text-slate-800">Revenue allocation</h3>
              <p className="mt-1 text-xs text-slate-500">Configure these options in the default company settings.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FieldRow label="Center revenue type">
                <select className={fieldInputClass} disabled>
                  <option>See the setting company Default= main company</option>
                </select>
              </FieldRow>
              <FieldRow label="Additional revenue type">
                <select className={fieldInputClass} disabled>
                  <option>See the setting company Default= main company</option>
                </select>
              </FieldRow>
            </div>
          </div>
        )}
      </section>

      <div className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-[#f7faf8] px-4 py-4 sm:flex-row sm:justify-end sm:px-6">
        <button
          type="submit"
          disabled={saving}
          className="min-h-11 rounded-md bg-teal-800 px-6 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-36"
        >
          {saving ? 'Saving...' : 'Save debt'}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="min-h-11 rounded-md border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 sm:min-w-28"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
