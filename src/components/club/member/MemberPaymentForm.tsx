"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, X } from "lucide-react";
import ProcedureFormSection, {
  procedureInputClass,
  procedureReadonlyInputClass,
} from "@/components/procedures/ProcedureFormLayout";
import { formatEuro, getAuthHeaders } from "@/lib/club/servicePurchasesClient";

export type MemberDeadline = {
  id: string;
  recordId: string;
  typology: string;
  detail: string;
  expireDate: string | null;
  value: number;
  rest: number;
};

type PayOptions = {
  providers: Array<"paypal" | "stripe">;
  documentType: string;
  username: string;
};

const PROVIDER_LABEL: Record<string, string> = { paypal: "PayPal", stripe: "Stripe" };

function normalizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(",", ".").replace(/[^\d.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}

/**
 * Payment form opened by the member from Deadlines: he can only pay what he owes. Deadlines
 * cannot be added, edited or deleted; date, operator and tax document are fixed.
 */
export default function MemberPaymentForm({
  clubId,
  deadlines,
  onClose,
}: {
  clubId: string;
  deadlines: MemberDeadline[];
  onClose: () => void;
}) {
  const [options, setOptions] = useState<PayOptions | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(deadlines.map((d) => [d.id, d.rest.toFixed(2)])),
  );
  const [provider, setProvider] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let alive = true;
    fetch(`/api/member/clubs/${encodeURIComponent(clubId)}/pay`, { headers: getAuthHeaders() })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Could not load the payment options");
        return data as PayOptions;
      })
      .then((data) => {
        if (!alive) return;
        setOptions(data);
        setProvider(data.providers[0] ?? "");
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [clubId]);

  const amountOf = (d: MemberDeadline) => {
    const n = Number(amounts[d.id] || 0);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  };
  const total = useMemo(
    () => Math.round(deadlines.reduce((s, d) => s + amountOf(d), 0) * 100) / 100,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [amounts, deadlines],
  );
  const totalRest = Math.round(deadlines.reduce((s, d) => s + d.rest, 0) * 100) / 100;
  const paymentTypeLabel = Math.round((totalRest - total) * 100) / 100 === 0 ? "Down payment" : "Balance";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (total <= 0) return setError("Enter an amount greater than 0.");
    if (deadlines.some((d) => amountOf(d) > d.rest + 0.001)) {
      return setError("The amount is greater than the rest of the deadline.");
    }
    if (!provider) return setError("Choose PayPal or Stripe.");
    if (!password.trim()) return setError("Enter your password.");
    setBusy(true);
    try {
      const res = await fetch(`/api/member/clubs/${encodeURIComponent(clubId)}/pay`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          password,
          provider,
          description,
          lines: deadlines
            .filter((d) => amountOf(d) > 0)
            .map((d) => ({ installmentId: d.id, amount: amountOf(d) })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || "Could not start the payment");
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the payment");
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white shadow-lg">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="text-lg font-semibold text-gray-800">Payment</h2>
          <button type="button" onClick={onClose} className="text-gray-500 hover:text-gray-800" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={submit} className="space-y-4 p-5">
          <ProcedureFormSection title="Deadlines">
            <ul className="space-y-3 text-sm">
              {deadlines.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 border-b border-gray-200 pb-2 last:border-0">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-red-600">{d.typology}</span>
                    {d.detail && d.detail !== "-" ? <span className="text-gray-700"> — {d.detail}</span> : null}
                    <div className="mt-0.5 text-gray-700">
                      Expire date of <span className="text-blue-500">{d.expireDate ?? "-"}</span> of{" "}
                      {formatEuro(d.value)} Rest <span className="text-red-600">{formatEuro(d.rest)}</span>
                    </div>
                  </div>
                  <label className="flex items-center gap-2">
                    <span className="text-gray-600">Amount paid</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      className={`w-28 ${procedureInputClass}`}
                      value={amounts[d.id] ?? ""}
                      onChange={(e) => setAmounts((prev) => ({ ...prev, [d.id]: normalizeDecimalInput(e.target.value) }))}
                    />
                  </label>
                </li>
              ))}
            </ul>
          </ProcedureFormSection>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ProcedureFormSection title="Type of payment">
              <div className="flex gap-6 text-sm text-gray-500">
                {["Down payment", "Balance"].map((label) => (
                  <label key={label} className="flex items-center gap-2">
                    <input type="radio" checked={paymentTypeLabel === label} disabled readOnly />
                    {label}
                  </label>
                ))}
              </div>
            </ProcedureFormSection>
            <ProcedureFormSection title="Payment">
              <div className="text-sm">
                <span className="text-gray-600">Amount paid</span>
                <div className="mt-1 rounded px-3 py-2 font-semibold" style={{ backgroundColor: "#d3f07b" }}>
                  {formatEuro(total)}
                </div>
              </div>
            </ProcedureFormSection>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ProcedureFormSection title="Pay mode">
              {options && options.providers.length === 0 ? (
                <p className="text-sm text-red-600">
                  The club has not connected PayPal or Stripe yet. Please contact the club.
                </p>
              ) : (
                <select
                  className={procedureInputClass}
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                  disabled={!options}
                >
                  {(options?.providers ?? []).map((p) => (
                    <option key={p} value={p}>
                      {PROVIDER_LABEL[p]}
                    </option>
                  ))}
                </select>
              )}
            </ProcedureFormSection>
            <ProcedureFormSection title="Tax doc">
              <label className="flex items-center gap-2 text-sm text-gray-500">
                <input type="checkbox" checked disabled readOnly />
                {options?.documentType ?? "Tax receipt"}
              </label>
            </ProcedureFormSection>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="block text-sm">
              <span className="text-gray-600">Date</span>
              <input className={`mt-1 ${procedureReadonlyInputClass}`} value={today} readOnly disabled />
            </label>
            <label className="block text-sm">
              <span className="text-gray-600">Operator</span>
              <input className={`mt-1 ${procedureReadonlyInputClass}`} value={options?.username ?? ""} readOnly disabled />
            </label>
            <label className="block text-sm">
              <span className="flex items-center gap-2 text-gray-600">
                <input type="checkbox" checked disabled readOnly />
                Password <span className="text-red-600">*</span>
              </span>
              <span className="relative mt-1 block">
                <input
                  type={showPassword ? "text" : "password"}
                  className={`${procedureInputClass} pr-9`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Your login password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>
          </div>

          <label className="block text-sm">
            <span className="text-gray-600">Description</span>
            <input
              className={`mt-1 ${procedureInputClass}`}
              value={description}
              maxLength={255}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded border px-4 py-2 text-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !options || options.providers.length === 0}
              className="rounded bg-teal-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Please wait..." : "Confirm and pay"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
