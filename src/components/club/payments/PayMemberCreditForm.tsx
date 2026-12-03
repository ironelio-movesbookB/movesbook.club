'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Briefcase, Building2, CalendarDays, ChevronDown, ChevronUp, DollarSign, User, Users } from 'lucide-react';
import { createProcedureClient } from '@/lib/club/procedureClient';
import { getProcedureDefinition } from '@/lib/procedures/registry';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';
import type { MemberCreditFormOptions } from '@/lib/procedures/memberCreditFormOptions';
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

type PayTarget = 'member' | 'employee';

export default function PayMemberCreditForm() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const presetMemberId =
    (typeof params?.memberId === 'string' ? params.memberId : '') ||
    searchParams.get('memberId') ||
    searchParams.get('userId') ||
    '';

  const def = getProcedureDefinition(PROCEDURE_TYPE_CODES.MEMBER_CREDIT)!;
  const client = useMemo(() => createProcedureClient(PROCEDURE_TYPE_CODES.MEMBER_CREDIT), []);

  const [options, setOptions] = useState<MemberCreditFormOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [personLoading, setPersonLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [companyOpen, setCompanyOpen] = useState(false);

  const [payTarget, setPayTarget] = useState<PayTarget>('member');
  const [memberId, setMemberId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [amount, setAmount] = useState('');
  const [creditDate, setCreditDate] = useState(() => {
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${today.getFullYear()}-${month}-${day}`;
  });
  const [causal, setCausal] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [openPaymentAfterSave, setOpenPaymentAfterSave] = useState(false);
  const [companyId, setCompanyId] = useState('');

  useEffect(() => {
    client
      .fetchFormOptions<MemberCreditFormOptions>()
      .then((opts) => {
        setOptions(opts);
        if (opts.currentOperatorId) setOperatorId(opts.currentOperatorId);
        else if (opts.operators[0]?.id) setOperatorId(opts.operators[0].id);
        if (opts.companies[0]?.id) setCompanyId(opts.companies[0].id);
        if (presetMemberId && opts.members.some((m) => m.id === presetMemberId)) {
          setPayTarget('member');
          setMemberId(presetMemberId);
        } else if (presetMemberId && opts.operators.some((o) => o.id === presetMemberId)) {
          setPayTarget('employee');
          setEmployeeId(presetMemberId);
        }
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Load failed'))
      .finally(() => setLoading(false));
  }, [client, presetMemberId]);

  const selectedMember = options?.members.find((m) => m.id === memberId);
  const selectedEmployee = options?.operators.find((o) => o.id === employeeId);
  const selectedCompany = options?.companies.find((c) => c.id === companyId);
  const selectedPerson = payTarget === 'member' ? selectedMember : selectedEmployee;
  const personImageUrl = resolvePublicImageUrl(selectedPerson?.image);
  const total = Number(amount) || 0;
  const typologyOfDeadline = payTarget === 'employee' ? '7' : '6';
  const payForLabel = payTarget === 'employee' ? 'Payment Employee' : 'Member Credit';

  useEffect(() => {
    const id = payTarget === 'member' ? memberId : employeeId;
    if (!id) return;
    setPersonLoading(true);
    const t = window.setTimeout(() => setPersonLoading(false), 250);
    return () => window.clearTimeout(t);
  }, [payTarget, memberId, employeeId]);

  function switchTarget(next: PayTarget) {
    setPayTarget(next);
    setError('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const recipientId = payTarget === 'member' ? memberId : employeeId;
    if (!recipientId) {
      return setError(payTarget === 'member' ? 'Please select a member.' : 'Please select an employee.');
    }
    if (total <= 0) return setError('Please enter amount.');
    if (!creditDate) return setError('Please enter date.');
    if (!causal.trim()) return setError('Please enter causal.');

    setSaving(true);
    try {
      const result = await client.createRecord({
        memberId: recipientId,
        payTarget,
        totalAmount: total,
        recordDate: creditDate,
        dueDate: creditDate,
        causal: causal.trim(),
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
        Loading payment form...
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="procedure-form member-credit-form mx-auto max-w-4xl overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-sm">
      <section className="border-b border-slate-200 bg-[#f7faf8] px-4 py-4 sm:px-6">
        <div className="grid w-full max-w-md grid-cols-2 rounded-lg bg-slate-100 p-1" role="group" aria-label="Credit recipient">
          <button
            type="button"
            onClick={() => switchTarget('member')}
            aria-pressed={payTarget === 'member'}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
              payTarget === 'member' ? 'bg-white text-teal-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users aria-hidden="true" className="h-4 w-4" />
            Member
          </button>
          <button
            type="button"
            onClick={() => switchTarget('employee')}
            aria-pressed={payTarget === 'employee'}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
              payTarget === 'employee' ? 'bg-white text-teal-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Briefcase aria-hidden="true" className="h-4 w-4" />
            Employee
          </button>
        </div>
      </section>

      {error && (
        <div className="mx-4 mt-4 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:mx-6" role="alert">
          {error}
        </div>
      )}

      <section className="border-b border-slate-200 bg-[#fbfcfb] px-4 py-5 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[minmax(0,1fr)_72px]">
          <label className="block min-w-0">
            <span className="mb-1.5 block text-sm font-semibold text-slate-800">
              {payTarget === 'member' ? 'Member' : 'Employee'}
            </span>
            {payTarget === 'member' ? (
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
            ) : (
              <select
                className={fieldInputClass}
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
              >
                <option value="">Select an employee</option>
                {options?.operators.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
          </label>

          <div className="relative flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-400 shadow-sm">
              {personLoading && (
                <span className="absolute inset-0 z-10 flex items-center justify-center bg-white/80" role="status">
                  <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />
                </span>
              )}
              {personImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={personImageUrl}
                  alt={selectedPerson?.name || 'Person'}
                  className="h-full w-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                    const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
                    if (fallback) fallback.classList.remove('hidden');
                  }}
                />
              ) : null}
              <div
                className={`flex h-full w-full items-center justify-center bg-slate-100 ${
                  personImageUrl ? 'hidden' : ''
                }`}
              >
                <User aria-hidden="true" className="h-7 w-7" />
              </div>
          </div>
        </div>
      </section>

      <section className="border-b border-slate-200">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#e6f2ec] text-teal-800">
            <DollarSign aria-hidden="true" className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">{payForLabel}</h2>
            <p className="mt-0.5 text-xs text-slate-500">Enter the amount, date, and reason for this credit.</p>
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

          <FieldRow label="Date" labelExtra={<CalendarDays aria-hidden="true" className="h-4 w-4 text-slate-500" />}>
            <input
              type="date"
              className={fieldInputClass}
              value={creditDate}
              onChange={(e) => setCreditDate(e.target.value)}
            />
          </FieldRow>

          <FieldRow label="Reason">
            <input
              type="text"
              className={fieldInputClass}
              placeholder="e.g. Travel reimbursement"
              value={causal}
              onChange={(e) => setCausal(e.target.value)}
            />
          </FieldRow>

          <div className="flex items-start gap-3 rounded-md bg-slate-50 p-3 sm:col-span-2">
            <input
              id="open-payment-after-save"
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-teal-700"
              checked={openPaymentAfterSave}
              onChange={(e) => setOpenPaymentAfterSave(e.target.checked)}
            />
            <label htmlFor="open-payment-after-save" className="text-sm leading-5 text-slate-700">
              Open the payment form for this credit after saving.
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
          <div className="space-y-5 border-t border-slate-200 bg-[#fbfcfb] px-4 py-5 sm:px-6">
            <p className="text-sm text-slate-600">
              If your club uses multiple companies, choose which company should own this credit.
            </p>
            <div className="max-w-md">
              <label className="mb-1.5 block text-sm font-medium text-slate-700" htmlFor="credit-company">Company</label>
              <select
                id="credit-company"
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
          {saving ? 'Saving...' : payTarget === 'employee' ? 'Save payment' : 'Save credit'}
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
