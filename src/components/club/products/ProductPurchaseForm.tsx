'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Package } from 'lucide-react';
import ProcedureFormSection, {
  ProcedureFormCell,
  ProcedureFormGrid,
  procedureHighlightInputClass,
  procedureInputClass,
  procedureReadonlyInputClass,
} from '@/components/procedures/ProcedureFormLayout';
import TaxDocumentModal, { type TaxDocumentFormValues } from '@/components/procedures/TaxDocumentModal';
import { createProcedureClient } from '@/lib/club/procedureClient';
import { fetchCompanies } from '@/lib/club/archives/clubArchiveClient';
import PaymentModeSelect from '@/components/club/PaymentModeSelect';
import PayModeAlert from '@/components/club/PayModeAlert';
import PaymentLinkChannelModal, {
  type PaymentLinkChannel,
  type PaymentLinkResult,
} from '@/components/club/PaymentLinkChannelModal';
import { useClubDefaultPaymentMethods } from '@/hooks/useClubDefaultPaymentMethods';
import { useClubEnabledPaymentMethods } from '@/lib/club/useClubEnabledPaymentMethods';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import {
  EXTERNAL_VERIFY_METHODS,
  PAY_BY_LINK_METHOD,
  PAY_LINK_METHODS,
  payModeTone,
} from '@/lib/procedures/payModes';
import { getProcedureDefinition } from '@/lib/procedures/registry';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';
import { SELLING_SECTORS, productInSector, productSectorLabel, productSectors } from '@/lib/shop/sectors';
import { displaySellingNumber } from '@/lib/shop/sellingNumber';

type CatalogProduct = {
  id: string;
  name: string;
  cost: number;
  sector: string;
  allowMultipleUnits: boolean;
  imageUrl?: string | null;
};

type ProductFormOptions = {
  products: CatalogProduct[];
  members: { id: string; name: string; image?: string | null }[];
  operators: { id: string; name: string }[];
  companies: { id: string; name: string }[];
  currentOperatorId: string | null;
  nextSellingNumber?: string;
};

type TaggedLine = {
  productId: string;
  name: string;
  quantity: number;
  price: number;
  allowMultipleUnits: boolean;
  sector: string;
  imageUrl?: string | null;
};

function Picture({ src, fallback, className }: { src?: string | null; fallback: React.ReactNode; className: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden bg-gray-100 text-gray-500 ${className}`}>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        fallback
      )}
    </span>
  );
}

function ProductPurchaseFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawSector = String(searchParams?.get('sector') ?? '').trim().toLowerCase();
  const lockedSector = SELLING_SECTORS.find((sector) => sector.toLowerCase() === rawSector) ?? '';
  const def = getProcedureDefinition(PROCEDURE_TYPE_CODES.PRODUCT_SALE)!;
  const client = useMemo(() => createProcedureClient(PROCEDURE_TYPE_CODES.PRODUCT_SALE), []);
  const defaultPaymentMethods = useClubDefaultPaymentMethods();
  const enabledMethods = useClubEnabledPaymentMethods();
  const [stripeEnabled, setStripeEnabled] = useState(false);

  const [options, setOptions] = useState<ProductFormOptions | null>(null);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [taxModalOpen, setTaxModalOpen] = useState(false);

  const [memberId, setMemberId] = useState('');
  const [sectorFilter, setSectorFilter] = useState(lockedSector);
  const [lines, setLines] = useState<TaggedLine[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [operatorPassword, setOperatorPassword] = useState('');
  const [value, setValue] = useState('');
  const [pay, setPay] = useState('');
  const [movementDate, setMovementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [movementTime, setMovementTime] = useState(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });
  const [paydate] = useState(() => new Date().toISOString().slice(0, 10));
  const [causal, setCausal] = useState('');
  const [payMode, setPayMode] = useState('cash');
  const [taxDoc, setTaxDoc] = useState(true);
  const [taxDocument, setTaxDocument] = useState<TaxDocumentFormValues | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const linkRecordId = useRef<string | null>(null);

  useEffect(() => {
    clubApiFetch<{ settings?: { stripeEnabled?: boolean } }>(
      '/api/club/settings/member-payment-methods',
    )
      .then((data) => setStripeEnabled(Boolean(data.settings?.stripeEnabled)))
      .catch(() => setStripeEnabled(false));
  }, []);

  useEffect(() => {
    Promise.all([client.fetchFormOptions<ProductFormOptions>(), fetchCompanies()])
      .then(([opts, co]) => {
        setOptions(opts);
        setCompanies(co.length ? co : opts.companies);
        if (opts.currentOperatorId) setOperatorId(opts.currentOperatorId);
        else if (opts.operators[0]?.id) setOperatorId(opts.operators[0].id);
        if (co[0]?.id) setCompanyId(co[0].id);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Load failed'))
      .finally(() => setLoading(false));
  }, [client]);

  const selectedMember = options?.members.find((m) => m.id === memberId);
  const selectedCompany = companies.find((c) => c.id === companyId);
  const visibleProducts = useMemo(() => {
    const catalog = options?.products ?? [];
    if (!sectorFilter) return catalog;
    return catalog.filter((product) => productInSector(product.sector, sectorFilter));
  }, [options, sectorFilter]);

  const taggedTotal = useMemo(
    () => lines.reduce((sum, line) => sum + line.price * line.quantity, 0),
    [lines],
  );

  // Speed: Value from tagged products also defaults Pay (and thus Paid / Rest).
  useEffect(() => {
    const next = taggedTotal ? String(Math.round(taggedTotal * 100) / 100) : '';
    setValue(next);
    setPay(next);
  }, [taggedTotal]);

  const total = Number(value) || 0;
  const paid = pay === '' ? 0 : Number(pay);
  const rest = Math.max(0, total - paid);
  const sectorName = [...new Set(lines.flatMap((line) => productSectors(line.sector)))].join(' - ') || 'Shop';
  const productNames = lines.map((line) => line.name).join(', ');

  function tagProduct(product: CatalogProduct) {
    setLines((current) => {
      const existing = current.find((line) => line.productId === product.id);
      if (existing) {
        if (!existing.allowMultipleUnits) return current;
        return current.map((line) =>
          line.productId === product.id ? { ...line, quantity: line.quantity + 1 } : line,
        );
      }
      return [
        ...current,
        {
          productId: product.id,
          name: product.name,
          quantity: 1,
          price: product.cost,
          allowMultipleUnits: product.allowMultipleUnits,
          sector: sectorFilter || productSectors(product.sector).join(' - '),
          imageUrl: product.imageUrl,
        },
      ];
    });
  }

  function setQuantity(productId: string, quantity: number) {
    setLines((current) =>
      current
        .map((line) => {
          if (line.productId !== productId) return line;
          const next = Math.max(0, Math.floor(quantity));
          if (!line.allowMultipleUnits) return { ...line, quantity: next > 0 ? 1 : 0 };
          return { ...line, quantity: next };
        })
        .filter((line) => line.quantity > 0),
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!memberId) return setError('Please select a user.');
    if (lines.length === 0) return setError('Tag at least one product.');
    if (!operatorId) return setError('Please select an operator.');
    if (!operatorPassword.trim()) return setError('Operator password is required.');
    if (paid > total) return setError('Payment cannot exceed total.');

    // Red / blue: save the selling unpaid and open the send-link module.
    // Payment + invoice land only after the member pays (or MT is confirmed).
    if (
      paid > 0 &&
      (PAY_LINK_METHODS.includes(payMode) ||
        EXTERNAL_VERIFY_METHODS.includes(payMode) ||
        payModeTone(payMode) === 'link' ||
        payModeTone(payMode) === 'external' ||
        payMode === 'stripe' ||
        payMode === PAY_BY_LINK_METHOD)
    ) {
      setLinkOpen(true);
      return;
    }

    setSaving(true);
    try {
      // Verify the operator password for every pay mode (including PayPal / Stripe / pay by link).
      const check = await clubApiFetch<{ valid: boolean }>(
        '/api/club/procedures/expense/verify-operator-password',
        {
          method: 'POST',
          body: JSON.stringify({ operatorId, password: operatorPassword }),
        },
      );
      if (!check.valid) throw new Error('Operator password is incorrect');

      if (paid > 0 && PAY_LINK_METHODS.includes(payMode)) {
        setLinkOpen(true);
        return;
      }

      await client.createRecord(recordPayload(paid));
      router.push(def.routes.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  function recordPayload(payNow: number) {
    return {
      memberId,
      totalAmount: total,
      initialPayment: payNow,
      recordDate: movementDate,
      paymentDate: paydate,
      causal,
      notes: causal,
      productId: lines[0]?.productId,
      productName: productNames,
      sectorName,
      sellingNumber: options?.nextSellingNumber,
      products: lines.map((line) => ({
        productId: line.productId,
        name: line.name,
        quantity: line.quantity,
        price: line.price,
      })),
      operatorId,
      operatorPassword,
      payMode,
      movementTime,
      taxDoc,
      taxDocument: taxDocument ?? undefined,
      companyId,
      companyName: selectedCompany?.name,
      createReceipt: Boolean(taxDoc && payNow > 0),
      receiptDocumentType: taxDocument?.documentType || undefined,
      receiptNumber: taxDocument?.documentNumber,
      receiptAnnotations: taxDocument?.causal || undefined,
    };
  }

  /** The sale and its deadline are saved unpaid; the link pays the "Pay" amount later. */
  async function sendPaymentLink(channel: PaymentLinkChannel, email: string): Promise<PaymentLinkResult> {
    if (!linkRecordId.current) {
      const created = await client.createRecord(recordPayload(0));
      linkRecordId.current = created.recordId;
    }
    return clubApiFetch<PaymentLinkResult>('/api/club/member-online-payments', {
      method: 'POST',
      body: JSON.stringify({
        memberUserId: memberId,
        amountEur: paid,
        description: causal.trim() || productNames || 'Product',
        payMode,
        procedureType: PROCEDURE_TYPE_CODES.PRODUCT_SALE,
        operatorId,
        paymentDate: paydate,
        lines: [{ recordId: linkRecordId.current, amount: paid }],
        channel,
        email,
        receipt: taxDoc
          ? {
              documentType: taxDocument?.documentType || undefined,
              documentNumber: taxDocument?.documentNumber || undefined,
              annotations: taxDocument?.causal || causal.trim() || undefined,
              serviceName: productNames,
            }
          : null,
      }),
    });
  }

  if (loading) return <div className="p-6 text-gray-600">Loading form...</div>;

  return (
    <>
      <form onSubmit={handleSubmit} className="max-w-4xl mx-auto p-6 space-y-6">
        <ProcedureFormSection title="Movement data">
          <ProcedureFormGrid>
            <ProcedureFormCell label="Selling No.">
              <input
                className={`${procedureReadonlyInputClass} h-[2.375rem] font-semibold`}
                value={displaySellingNumber(options?.nextSellingNumber) || '-'}
                readOnly
              />
            </ProcedureFormCell>
            <ProcedureFormCell label="User Selected">
              <div className="flex h-[2.375rem] items-center gap-2">
                <Picture
                  src={selectedMember?.image}
                  fallback={
                    <span className="text-xs font-semibold">
                      {selectedMember?.name.charAt(0).toUpperCase() || '?'}
                    </span>
                  }
                  className="h-9 w-9 shrink-0 rounded-full"
                />
                <select
                  className={`${procedureInputClass} h-full min-w-0 flex-1`}
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                >
                  <option value="">Select user</option>
                  {options?.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </ProcedureFormCell>
            <ProcedureFormCell label="Date">
              <input type="date" className={procedureInputClass} value={movementDate} onChange={(e) => setMovementDate(e.target.value)} />
            </ProcedureFormCell>
            <ProcedureFormCell label="Hour">
              <input type="time" className={procedureInputClass} value={movementTime} onChange={(e) => setMovementTime(e.target.value)} />
            </ProcedureFormCell>
          </ProcedureFormGrid>
        </ProcedureFormSection>

        <ProcedureFormSection title="Payment">
          <ProcedureFormGrid>
            <ProcedureFormCell label="Sector">
              <select
                className={procedureInputClass}
                value={sectorFilter}
                disabled={Boolean(lockedSector)}
                onChange={(e) => setSectorFilter(e.target.value)}
              >
                <option value="">All</option>
                {SELLING_SECTORS.map((sector) => (
                  <option key={sector} value={sector}>{sector}</option>
                ))}
              </select>
            </ProcedureFormCell>
            <ProcedureFormCell label="Products">
              {/* ~5 rows visible; scroll the rest so the payment form stays compact. */}
              <div className="h-[11.5rem] min-h-0 space-y-1 overflow-y-auto overscroll-contain rounded border border-gray-200 bg-white p-2">
                {visibleProducts.length === 0 && (
                  <p className="px-1 py-2 text-sm text-gray-500">No products in this sector.</p>
                )}
                {visibleProducts.map((product) => {
                  const tagged = lines.some((line) => line.productId === product.id);
                  return (
                    <label
                      key={product.id}
                      className="flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded px-1 text-sm hover:bg-gray-50"
                    >
                      <input
                        type="checkbox"
                        checked={tagged}
                        onChange={() => {
                          if (tagged) setQuantity(product.id, 0);
                          else tagProduct(product);
                        }}
                      />
                      <Picture src={product.imageUrl} fallback={<Package size={14} />} className="h-7 w-7 rounded" />
                      <span className="min-w-0 flex-1 truncate">{product.name}</span>
                      <span className="shrink-0 text-xs text-gray-500">{productSectorLabel(product.sector)}</span>
                      <span className="shrink-0 font-medium">€{product.cost.toFixed(2)}</span>
                    </label>
                  );
                })}
              </div>
            </ProcedureFormCell>
            <ProcedureFormCell label="Value">
              <input
                type="number"
                min="0"
                step="0.01"
                className={procedureInputClass}
                value={value}
                onChange={(e) => {
                  const next = e.target.value;
                  setValue(next);
                  setPay(next);
                }}
              />
            </ProcedureFormCell>
            <ProcedureFormCell label="Pay">
              <input
                type="number"
                min="0"
                step="0.01"
                className={procedureHighlightInputClass}
                style={{ backgroundColor: '#fff984' }}
                value={pay}
                onChange={(e) => setPay(e.target.value)}
              />
            </ProcedureFormCell>
            <ProcedureFormCell label="Date">
              <input type="date" readOnly className={procedureReadonlyInputClass} value={paydate} />
            </ProcedureFormCell>
            <ProcedureFormCell label="Causal">
              <input type="text" className={procedureInputClass} value={causal} onChange={(e) => setCausal(e.target.value)} />
            </ProcedureFormCell>
          </ProcedureFormGrid>

          {lines.length > 0 && (
            <div className="mt-4 overflow-hidden rounded border border-gray-200">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-3 py-2">Tagged product</th>
                    <th className="px-3 py-2">Qty</th>
                    <th className="px-3 py-2">Price</th>
                    <th className="px-3 py-2">Line</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr
                      key={line.productId}
                      className="border-t border-amber-100"
                      style={{ backgroundColor: 'rgb(255, 255, 200)' }}
                    >
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <Picture src={line.imageUrl} fallback={<Package size={16} />} className="h-12 w-12 rounded-lg" />
                          <span>{line.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={1}
                          className="w-20 rounded border border-gray-200 px-2 py-1"
                          value={line.quantity}
                          onChange={(e) => setQuantity(line.productId, Number(e.target.value))}
                        />
                      </td>
                      <td className="px-3 py-2">€{line.price.toFixed(2)}</td>
                      <td className="px-3 py-2">€{(line.price * line.quantity).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 grid grid-cols-3 gap-3 text-sm bg-gray-50 p-3 rounded items-center">
            <div>
              Total: <strong>€{total.toFixed(2)}</strong>
            </div>
            <label className="flex items-center gap-2">
              <span>Paid:</span>
              <input
                type="number"
                min="0"
                step="0.01"
                max={total || undefined}
                className={`${procedureHighlightInputClass} max-w-[9rem]`}
                style={{ backgroundColor: '#fff984' }}
                value={pay}
                onChange={(e) => setPay(e.target.value)}
                placeholder="0.00"
                aria-label="Input the price paid"
              />
            </label>
            <div>
              Rest:{' '}
              <strong className="text-red-600">€{rest.toFixed(2)}</strong>
            </div>
          </div>
        </ProcedureFormSection>

        <ProcedureFormSection title="Type of payment">
          <ProcedureFormGrid>
            <ProcedureFormCell label="Payment method">
              <PaymentModeSelect
                className={procedureInputClass}
                value={payMode}
                onChange={setPayMode}
                defaultPaymentMethods={defaultPaymentMethods}
                allowedMethods={enabledMethods}
                deskCatalog
                stripeEnabled={stripeEnabled}
                allowEmpty={false}
                payByLink
              />
            </ProcedureFormCell>
            <ProcedureFormCell label="Tax document">
              <div className="flex items-center gap-3 mt-1">
                <input type="checkbox" checked={taxDoc} onChange={(e) => setTaxDoc(e.target.checked)} />
                <button type="button" onClick={() => setTaxModalOpen(true)} className="px-3 py-1.5 text-sm bg-gray-200 rounded">Open form</button>
              </div>
            </ProcedureFormCell>
            <ProcedureFormCell label="Operator">
              <select className={procedureInputClass} value={operatorId} onChange={(e) => setOperatorId(e.target.value)}>
                {options?.operators.map((o) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
            </ProcedureFormCell>
            <ProcedureFormCell label="Password">
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} className={procedureInputClass} value={operatorPassword} onChange={(e) => setOperatorPassword(e.target.value)} />
                <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => setShowPassword((v) => !v)}>
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </ProcedureFormCell>
          </ProcedureFormGrid>
          <PayModeAlert className="mt-3" />
        </ProcedureFormSection>

        <ProcedureFormSection title="Company" titleClassName="text-green-800">
          <ProcedureFormGrid>
            <ProcedureFormCell label="Company">
              <select className={procedureInputClass} value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </ProcedureFormCell>
          </ProcedureFormGrid>
        </ProcedureFormSection>

        {error && <div className="text-red-600 bg-red-50 border border-red-200 rounded px-4 py-2 text-sm">{error}</div>}

        <div className="flex justify-center gap-3">
          <button type="submit" disabled={saving} className="px-6 py-2 bg-red-700 text-white rounded disabled:opacity-50">
            {saving ? 'Saving...' : 'Save'}
          </button>
          <button type="button" onClick={() => router.push(def.routes.records)} className="px-6 py-2 bg-gray-200 rounded">Cancel</button>
        </div>
      </form>

      <PaymentLinkChannelModal
        open={linkOpen}
        memberUserId={memberId}
        memberName={selectedMember?.name}
        amountEur={paid}
        onClose={() => setLinkOpen(false)}
        sendLink={sendPaymentLink}
        onSent={(notice) => {
          setLinkOpen(false);
          window.alert(notice);
          router.push(def.routes.records);
        }}
      />

      <TaxDocumentModal
        open={taxModalOpen}
        memberName={selectedMember?.name ?? ''}
        defaultCausal={causal}
        defaultTotal={total}
        defaultPaid={paid}
        defaultResidual={rest}
        initial={taxDocument ?? undefined}
        onClose={() => setTaxModalOpen(false)}
        onSave={(v) => { setTaxDocument(v); setTaxDoc(true); }}
      />
    </>
  );
}

export default function ProductPurchaseForm() {
  return (
    <Suspense fallback={<div className="p-6 text-gray-600">Loading form...</div>}>
      <ProductPurchaseFormInner />
    </Suspense>
  );
}
