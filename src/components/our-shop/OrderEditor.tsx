
'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { shopFetch } from '@/lib/shop/browser';
import { ShopHeader } from '@/components/our-shop/pageChrome';
import {
  deskPaymentFormOptions,
  EXTERNAL_VERIFY_METHODS,
  normalizeDeskPayMode,
  PAY_LINK_METHODS,
  PAY_MODE_TONE_COLOR,
  payModeLabel,
  payModeTone,
} from '@/lib/procedures/payModes';
import PaymentLinkChannelModal, {
  type PaymentLinkChannel,
  type PaymentLinkResult,
} from '@/components/club/PaymentLinkChannelModal';
import { clubApiFetch } from '@/lib/club/servicePurchasesClient';
import { PROCEDURE_TYPE_CODES } from '@/lib/procedures/types';
import { useClubEnabledPaymentMethods } from '@/lib/club/useClubEnabledPaymentMethods';
import {
  ArrowLeft,
  Package,
  Save,
  Search,
  Trash2,
  FileText,
  Receipt,
  User,
} from 'lucide-react';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import { displaySellingNumber } from '@/lib/shop/sellingNumber';

const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-3.5 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-purple-500 focus:ring-2 focus:ring-purple-100';

const sectionTitleClass = 'text-base font-semibold text-gray-800';

type Product = {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
  imageUrl?: string | null;
};

type CatalogProduct = {
  id: string;
  name: string;
  price: number;
  imageUrl?: string | null;
};

function ProductThumb({ name, imageUrl }: { name: string; imageUrl?: string | null }) {
  const src = resolvePublicImageUrl(imageUrl);
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        <Package className="h-6 w-6 text-gray-400" aria-hidden />
      )}
    </span>
  );
}

function Field({
  label,
  children,
  required = false,
}: {
  label: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block text-sm font-medium text-gray-700">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </span>
      {children}
    </label>
  );
}

function formatPrice(price: number) {
  return `€${price.toFixed(2)}`;
}

/** Pay ALL must archive with the method selected (Cash / Cheque / POS…), like Cheque already does. */
function payAllArchiveMethod(paymentMethod: string) {
  const mode = normalizeDeskPayMode(paymentMethod) || paymentMethod.replace(/-/g, '_').trim();
  if (!mode || mode === 'pickup') return '';
  return mode;
}

export default function OrderEditor({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [orderProducts, setOrderProducts] = useState<Product[]>([]);
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [orderStatus, setOrderStatus] = useState('pending');
  const [savedStatus, setSavedStatus] = useState('pending');
  const [paid, setPaid] = useState(false);
  const [procedureRecordId, setProcedureRecordId] = useState('');
  const [saleClubId, setSaleClubId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('pickup');
  const [discount, setDiscount] = useState('0.00');
  const [orderDate, setOrderDate] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [surname, setSurname] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const linesLocked = savedStatus === 'completed' || savedStatus === 'cancelled';
  const cancelled = savedStatus === 'cancelled';
  const [opening, setOpening] = useState(false);
  const [restAmount, setRestAmount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [payingAll, setPayingAll] = useState(false);
  const [updatingTotals, setUpdatingTotals] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [memberUserId, setMemberUserId] = useState('');
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const enabledMethods = useClubEnabledPaymentMethods();
  const paymentOptions = useMemo(
    () =>
      deskPaymentFormOptions({
        enabledMethods,
        stripeEnabled,
        includeCollectOnSite: true,
      }),
    [enabledMethods, stripeEnabled],
  );

  useEffect(() => {
    clubApiFetch<{ settings?: { stripeEnabled?: boolean } }>(
      '/api/club/settings/member-payment-methods',
    )
      .then((data) => setStripeEnabled(Boolean(data.settings?.stripeEnabled)))
      .catch(() => setStripeEnabled(false));
  }, []);

  useEffect(() => {
    shopFetch('/api/club/shop/products')
      .then(async (response) => {
        const data = await response.json();
        if (Array.isArray(data)) setCatalog(data);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!orderId) return;
    shopFetch('/api/club/shop/orders')
      .then(async (response) => {
        const data = await response.json();
        const order = (data.orders ?? []).find((item: { id: string }) => item.id === orderId);
        if (!order) {
          setError('This order could not be found.');
          return;
        }
        setOrderProducts(
          order.items.map(
            (item: {
              productId: string;
              name: string;
              price: number;
              quantity: number;
              imageUrl?: string | null;
            }) => ({
              id: item.productId || item.name,
              name: item.name,
              unitPrice: item.price,
              quantity: item.quantity,
              imageUrl: item.imageUrl || null,
            }),
          ),
        );
        setOrderStatus(order.status);
        setSavedStatus(order.status);
        setPaid(Boolean(order.paid));
        setRestAmount(Number(order.restAmount) || 0);
        setPaidAmount(Number(order.paidAmount) || 0);
        setProcedureRecordId(order.procedureRecordId || '');
        setSaleClubId(order.clubId || '');
        setPaymentMethod(order.paymentMethod || 'pickup');
        setDiscount(String(order.discount ?? 0));
        setOrderDate(order.orderDate || '');
        setOrderNumber(displaySellingNumber(order.orderNumber) || String(order.orderNumber || ''));
        setCustomerName(order.customerName || '');
        setMemberUserId(order.memberUserId || '');
        setReceiptNumber(order.receiptNumber || '');
        setInvoiceNumber(order.invoiceNumber || '');
        const party = order.customer;
        const fallback = String(order.customerName || '').trim().split(/\s+/);
        setFirstName(party?.firstName || fallback[0] || '');
        setSurname(party?.surname || fallback.slice(1).join(' '));
        setTaxCode(party?.taxCode || '');
        setDateOfBirth(party?.dateOfBirth || '');
        setEmail(party?.email || order.customerEmail || '');
        setPhone(party?.phone || '');
        setAddress(party?.address || '');
        setCity(party?.city || '');
        setProvince(party?.province || '');
        setPostalCode(party?.postalCode || '');
      })
      .catch(() => setError('Could not load the order.'));
  }, [orderId, reloadKey]);

  // Fill product photos from the catalog when order lines have no imageUrl yet.
  // Must re-run after the order loads (catalog alone is not enough — race with order fetch).
  useEffect(() => {
    if (catalog.length === 0 || orderProducts.length === 0) return;
    if (orderProducts.every((product) => Boolean(product.imageUrl))) return;
    setOrderProducts((current) => {
      let changed = false;
      const next = current.map((product) => {
        if (product.imageUrl) return product;
        const byId = catalog.find((item) => item.id === product.id);
        const byName =
          byId ||
          catalog.find(
            (item) => item.name.trim().toLowerCase() === product.name.trim().toLowerCase(),
          );
        const imageUrl = byId?.imageUrl || byName?.imageUrl || null;
        if (!imageUrl) return product;
        changed = true;
        return { ...product, imageUrl };
      });
      return changed ? next : current;
    });
  }, [catalog, orderProducts]);

  async function saveOrder() {
    if (await persistOrder()) router.push('/clubs/shop/orders');
  }

  async function openPaymentForm() {
    if (!procedureRecordId) return;
    setOpening(true);
    const saved = cancelled || (await persistOrder());
    setOpening(false);
    if (!saved) return;
    const params = new URLSearchParams({ type: 'product_sale' });
    if (saleClubId) params.set('clubId', saleClubId);
    const payMode = normalizeDeskPayMode(paymentMethod);
    if (payMode) params.set('payMode', payMode);
    router.push(`/clubs/payment_detail/${encodeURIComponent(procedureRecordId)}?${params.toString()}`);
  }

  function orderLinesLookIncomplete() {
    return orderProducts.some(
      (product) => !product.id || product.id === product.name || product.unitPrice < 0 || product.quantity <= 0,
    );
  }

  async function payAll() {
    const mode = normalizeDeskPayMode(paymentMethod) || paymentMethod.replace(/-/g, '_').trim();
    if (!mode || mode === 'pickup') {
      setError('Select the payment method used, then press Pay ALL now.');
      return;
    }
    const tone = payModeTone(mode);
    const needsSendLink =
      tone === 'link' ||
      tone === 'external' ||
      PAY_LINK_METHODS.includes(mode) ||
      EXTERNAL_VERIFY_METHODS.includes(mode) ||
      mode === 'stripe' ||
      mode === 'paypal' ||
      mode === 'debit_card' ||
      mode === 'credit_card';

    // Red / blue (Debit, PayPal, STRIPE, Bank transfer…): never archive yet —
    // operator must pick Mail / Telegram / WhatsApp first.
    if (needsSendLink) {
      if (!procedureRecordId) {
        setError('This selling has no deadline yet.');
        return;
      }
      if (!memberUserId) {
        setError(
          'This order has no member linked, so a payment link cannot be sent. Open the payment form or assign a member first.',
        );
        return;
      }
      if (orderLinesLookIncomplete()) {
        setError(
          'Cannot open the send-link popup: one or more products on this order are incomplete (missing catalog product id). Fix the order lines first, then try Pay ALL again.',
        );
        return;
      }
      // Full save must succeed — same rule as black Pay ALL — before the channel popup.
      // If products are invalid, persistOrder sets a visible error and we do not open the popup.
      const savedLink = await persistOrder();
      if (!savedLink) {
        setError((current) =>
          current
            ? `${current} — send-link popup was not opened until the order can be saved.`
            : 'Cannot open the send-link popup because the order could not be saved. Check the products on this order, then try again.',
        );
        return;
      }
      if (!(savedLink.restAmount > 0)) {
        setError('Nothing is left to pay on this order.');
        return;
      }
      setMessage('');
      setLinkModalOpen(true);
      return;
    }

    setPayingAll(true);
    try {
      const saved = await persistOrder();
      if (!saved) return;
      if (!(saved.restAmount > 0)) {
        setError('Nothing is left to pay on this order.');
        return;
      }
      if (!window.confirm(`Pay the whole rest of ${formatPrice(saved.restAmount)} now?`)) return;
      const response = await shopFetch(`/api/club/shop/orders/${encodeURIComponent(orderId)}/pay-all`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentMethod: payAllArchiveMethod(paymentMethod) || mode }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error || 'Could not pay this order.');
        return;
      }
      const paidText = `Paid ${formatPrice(Number(data.paid) || 0)} (${payModeLabel(String(data.payMode || mode))}).`;
      setMessage(
        data.emailedTo
          ? `${paidText} Invoice ${data.invoiceNumber} emailed to ${data.emailedTo}.`
          : data.invoiceNumber
            ? `${paidText} Invoice ${data.invoiceNumber} created, but it was not emailed: this order has no email address.`
            : `${paidText}`,
      );
      setReloadKey((key) => key + 1);
    } finally {
      setPayingAll(false);
    }
  }

  async function sendPayAllLink(channel: PaymentLinkChannel, email: string): Promise<PaymentLinkResult> {
    const mode = normalizeDeskPayMode(paymentMethod) || paymentMethod;
    // Prefer the latest saved rest (state refreshed by persistOrder / Update).
    const amount = restAmount;
    return clubApiFetch<PaymentLinkResult>('/api/club/member-online-payments', {
      method: 'POST',
      body: JSON.stringify({
        memberUserId,
        amountEur: amount,
        description: `Shop order · ${customerName || 'Customer'}`.slice(0, 255),
        payMode: mode,
        procedureType: PROCEDURE_TYPE_CODES.PRODUCT_SALE,
        lines: [{ recordId: procedureRecordId, amount }],
        channel,
        email,
      }),
    });
  }

  async function persistOrder(): Promise<false | { restAmount: number }> {
    setError('');
    setMessage('');
    const nextDiscount = Math.max(0, Number(discount) || 0);
    const nextSubtotal = orderProducts.reduce(
      (total, product) => total + product.unitPrice * product.quantity,
      0,
    );
    const nextTotal = Math.max(0, nextSubtotal - nextDiscount);
    if (nextTotal + 0.005 < paidAmount) {
      setError(
        `Discount too high: total cannot be less than the amount already paid (${formatPrice(paidAmount)}).`,
      );
      return false;
    }
    const response = await shopFetch('/api/club/shop/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId,
        status: orderStatus,
        paid,
        discount: Number(discount) || 0,
        paymentMethod,
        items: orderProducts.map((product) => ({
          productId: product.id,
          quantity: product.quantity,
        })),
        customer: {
          firstName,
          surname,
          email,
          phone,
          taxCode,
          address,
          city,
          province,
          postalCode,
          dateOfBirth,
        },
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(data.error || 'Could not save the order.');
      return false;
    }
    // Keep Pay ALL / rest in sync with the saved deadline (Archives of Orders + Deadlines).
    const order = data.order as
      | {
          restAmount?: number;
          paidAmount?: number;
          paid?: boolean;
          status?: string;
          discount?: number;
          receiptNumber?: string | null;
          invoiceNumber?: string | null;
          procedureRecordId?: string | null;
        }
      | undefined;
    const nextRest = Number(order?.restAmount) || 0;
    if (order) {
      setRestAmount(nextRest);
      if (order.paidAmount != null) setPaidAmount(Number(order.paidAmount) || 0);
      setPaid(Boolean(order.paid));
      if (order.status) {
        setOrderStatus(order.status);
        setSavedStatus(order.status);
      }
      if (order.discount != null) setDiscount(String(order.discount));
      if (order.receiptNumber != null) setReceiptNumber(order.receiptNumber || '');
      if (order.invoiceNumber != null) setInvoiceNumber(order.invoiceNumber || '');
      if (order.procedureRecordId) setProcedureRecordId(order.procedureRecordId);
    }
    return { restAmount: nextRest };
  }

  /** Save lines/total to the deadline, then refresh Pay ALL now (€ rest). */
  async function updateOrderTotals() {
    if (linesLocked) return;
    setUpdatingTotals(true);
    try {
      const saved = await persistOrder();
      if (saved) {
        setMessage(
          `Total updated. Pay ALL now shows ${formatPrice(saved.restAmount)} (rest due). Order and deadline archives were updated.`,
        );
      }
    } finally {
      setUpdatingTotals(false);
    }
  }

  async function issue(kind: 'receipt' | 'invoice') {
    setError('');
    const response = await shopFetch(`/api/club/shop/orders/${encodeURIComponent(orderId)}/document`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(data.error || 'Could not create the document.');
      return;
    }
    if (kind === 'invoice') setInvoiceNumber(data.documentNumber);
    else setReceiptNumber(data.documentNumber);
    setMessage(`${kind === 'invoice' ? 'Invoice' : 'Receipt'} ${data.documentNumber} created.`);
  }

  async function cancelOrder() {
    if (!window.confirm('Cancel this order?')) return;
    setOrderStatus('cancelled');
    const response = await shopFetch('/api/club/shop/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, status: 'cancelled', paid }),
    });
    if (response.ok) router.push('/our-shop/orders');
  }

  const subtotal = orderProducts.reduce(
    (total, product) => total + product.unitPrice * product.quantity,
    0,
  );

  const discountAmount = Math.max(0, Number(discount) || 0);
  const totalPrice = Math.max(0, subtotal - discountAmount);
  const maxDiscount = Math.max(0, Math.round((subtotal - paidAmount) * 100) / 100);
  const discountTooHigh = totalPrice + 0.005 < paidAmount;

  const updateQuantity = (id: string, quantity: number) => {
    setOrderProducts((current) =>
      current.map((product) =>
        product.id === id
          ? {
              ...product,
              quantity: Math.max(
                1,
                Number.isFinite(quantity) ? Math.floor(quantity) : 1,
              ),
            }
          : product,
      ),
    );
  };

  const removeProduct = (id: string) => {
    setOrderProducts((current) =>
      current.filter((product) => product.id !== id),
    );
  };

  const matchingProducts = catalog
    .filter((product) => product.name.toLowerCase().includes(productSearch.trim().toLowerCase()))
    .slice(0, 6);

  function addProduct(product: CatalogProduct) {
    setOrderProducts((current) => {
      const existing = current.find((item) => item.id === product.id);
      if (existing) {
        return current.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...current,
        {
          id: product.id,
          name: product.name,
          unitPrice: product.price,
          quantity: 1,
          imageUrl: product.imageUrl || null,
        },
      ];
    });
    setProductSearch('');
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <ShopHeader title={customerName || 'Order'} subtitle={`Shop / Orders / ${orderId ? 'Edit order' : 'Order'}`}>
            {!linesLocked && (
              <button
                type="button"
                onClick={() => void cancelOrder()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-600 transition hover:bg-red-50"
              >
                Cancel order
              </button>
            )}

            <button
              type="button"
              onClick={() => void saveOrder()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 text-sm font-semibold text-white transition hover:bg-purple-700"
            >
              <Save size={17} />
              Save
            </button>
      </ShopHeader>

      <Link
        href="/our-shop/orders"
        className="inline-flex items-center gap-2 text-sm font-medium text-purple-600 hover:text-purple-700"
      >
        <ArrowLeft size={16} />
        Return to the list
      </Link>
      {error && <p className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {message && <p className="mb-4 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-700">{message}</p>}

      {/* Products */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="pt-1">
          <h2 className={sectionTitleClass}>Products</h2>
        </div>

        <div className="min-w-0 lg:col-span-2">
          <div className="space-y-6 rounded-xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
            <Field label="Select product and add products">
              <div className="relative">
                <Search
                  size={18}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="text"
                  value={productSearch}
                  disabled={linesLocked}
                  onChange={(event) => setProductSearch(event.target.value)}
                  placeholder="Search products..."
                  className={`${inputClass} pl-10`}
                />
              </div>
              {!linesLocked && productSearch.trim() && (
                <div className="mt-2 overflow-hidden rounded-lg border border-gray-200">
                  {matchingProducts.length === 0 && (
                    <p className="px-3 py-2 text-sm text-gray-500">No matching product.</p>
                  )}
                  {matchingProducts.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addProduct(product)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-purple-50"
                    >
                      <ProductThumb name={product.name} imageUrl={product.imageUrl} />
                      <span className="min-w-0 flex-1 truncate">{product.name}</span>
                      <span className="shrink-0 text-gray-500">{formatPrice(product.price)}</span>
                    </button>
                  ))}
                </div>
              )}
            </Field>

            <div>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-gray-800">
                  Product list
                </h3>
                <span className="text-xs text-gray-500">
                  {orderProducts.length}{' '}
                  {orderProducts.length === 1 ? 'product' : 'products'}
                </span>
              </div>

              <div className="space-y-3">
                {orderProducts.map((product) => (
                  <div
                    key={product.id}
                    className="flex min-w-0 items-center gap-3 rounded-xl border border-gray-200 p-3 sm:gap-4"
                    style={{ backgroundColor: 'rgb(255, 255, 200)' }}
                  >
                    <ProductThumb name={product.name} imageUrl={product.imageUrl} />

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-800">
                        {product.name}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {formatPrice(product.unitPrice)} per unit
                      </p>
                    </div>

                    <div className="w-[90px] shrink-0 text-right sm:w-28">
                      <p className="text-xs text-gray-500">Line total</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums text-gray-900">
                        {formatPrice(product.unitPrice * product.quantity)}
                      </p>
                    </div>

                    <div className="w-[72px] shrink-0 sm:w-20">
                      <label
                        htmlFor={`quantity-${product.id}`}
                        className="mb-1 block text-center text-xs font-semibold uppercase tracking-wide text-gray-500"
                      >
                        Qt
                      </label>
                      <input
                        id={`quantity-${product.id}`}
                        type="number"
                        min={1}
                        step={1}
                        value={product.quantity}
                        disabled={linesLocked}
                        onChange={(event) => {
                          const value = event.target.valueAsNumber;
                          if (Number.isFinite(value)) {
                            updateQuantity(product.id, value);
                          }
                        }}
                        onBlur={(event) => {
                          const raw = Number(event.target.value);
                          if (!event.target.value || !(raw >= 1)) {
                            updateQuantity(product.id, 1);
                          }
                        }}
                        className={`${inputClass} px-2 py-2.5 text-center`}
                      />
                    </div>

                    <div className="flex shrink-0 flex-col items-center">
                      {/* Same label height as Qt so the trash lines up with the quantity input. */}
                      <span
                        className="mb-1 block text-center text-xs font-semibold uppercase tracking-wide text-transparent"
                        aria-hidden
                      >
                        Qt
                      </span>
                      <button
                        type="button"
                        onClick={() => removeProduct(product.id)}
                        disabled={linesLocked}
                        aria-label={`Remove ${product.name}`}
                        title={`Remove ${product.name}`}
                        className="flex h-[42px] w-9 items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}

                {orderProducts.length === 0 && (
                  <div className="rounded-xl border border-dashed border-gray-300 px-4 py-8 text-center">
                    <p className="text-sm font-medium text-gray-700">
                      No products added
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Select a product to add it to this order.
                    </p>
                  </div>
                )}
              </div>

              {/* Total price + Update (writes deadline, refreshes Pay ALL rest) */}
              <div className="mt-5 flex flex-wrap items-end justify-end gap-4 border-t border-gray-200 pt-4">
                <div className="text-right">
                  <p className="text-sm text-gray-500">Subtotal</p>
                  <p className="mt-1 text-base font-semibold tabular-nums text-gray-800">
                    {formatPrice(subtotal)}
                  </p>
                  <p className="mt-2 text-sm text-gray-500">
                    Discount: {formatPrice(discountAmount)}
                  </p>
                  <p className="mt-1 text-sm text-gray-500">Total price</p>
                  <div className="mt-1 flex items-center justify-end gap-3">
                    {!linesLocked ? (
                      <button
                        type="button"
                        disabled={updatingTotals || orderProducts.length === 0}
                        onClick={() => void updateOrderTotals()}
                        className="rounded-lg border border-purple-300 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 transition hover:bg-purple-100 disabled:opacity-50"
                      >
                        {updatingTotals ? 'Updating...' : 'Update'}
                      </button>
                    ) : null}
                    <p className="text-2xl font-bold tabular-nums text-gray-900">
                      {formatPrice(totalPrice)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Order Information */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="pt-1">
          <h2 className={sectionTitleClass}>Order Information</h2>
        </div>

        <div className="min-w-0 lg:col-span-2">
          <div className="space-y-6 rounded-xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
            {/* No. of order (same selling number as payment form) + status / discount / date */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="No. of order">
                <input
                  type="text"
                  value={orderNumber || '—'}
                  readOnly
                  className={`${inputClass} bg-gray-50 font-semibold text-gray-900`}
                />
              </Field>

              <Field label="Order status" required>
                <select
                  value={orderStatus}
                  disabled={linesLocked}
                  onChange={(event) => setOrderStatus(event.target.value)}
                  className={inputClass}
                >
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </Field>

              {orderStatus === 'completed' ? (
                <p className="text-xs leading-5 text-red-600 sm:col-span-2">
                  {savedStatus === 'completed'
                    ? 'This order is completed: only the email and the payment method can be changed. Use Open payment form to take the payment.'
                    : 'Once saved as completed, only the email and the payment method can be changed, and the payment is taken with Open payment form.'}
                </p>
              ) : null}

              <Field label="Possible discount (€)">
                <input
                  type="number"
                  min="0"
                  max={maxDiscount || undefined}
                  step="0.01"
                  value={discount}
                  disabled={linesLocked}
                  onChange={(event) => setDiscount(event.target.value)}
                  placeholder="0.00"
                  className={inputClass}
                  aria-invalid={discountTooHigh}
                />
                {paidAmount > 0 ? (
                  <p
                    className={`mt-1 text-xs leading-5 ${
                      discountTooHigh ? 'text-red-600' : 'text-gray-500'
                    }`}
                  >
                    Already paid {formatPrice(paidAmount)}. Discount cannot make the total
                    lower than that (max discount {formatPrice(maxDiscount)}).
                  </p>
                ) : null}
              </Field>

              <Field label="Order date" required>
                <input type="date" value={orderDate} readOnly className={inputClass} />
              </Field>
            </div>
          </div>
        </div>
      </section>

      {/* Payment Information */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="pt-1">
          <h2 className={sectionTitleClass}>Payment Information</h2>
        </div>

        <div className="min-w-0 lg:col-span-2">
          <div className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
            {/* Receipt and invoice information */}
            <div className="rounded-xl border border-purple-100 bg-purple-50/60 p-4 sm:p-5">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-gray-900">Payment</h3>
                <p className="mt-1 text-sm leading-6 text-gray-600">
                  This selling is a deadline. Payment, the receipt and the invoice are done in the standard payment form.
                  {paid ? ' This deadline is already paid.' : ' It is still open.'}
                </p>
              </div>
              <div className="mt-4">
                {procedureRecordId ? (
                  <button
                    type="button"
                    disabled={opening}
                    onClick={() => void openPaymentForm()}
                    className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-50"
                  >
                    {opening ? 'Saving...' : 'Open payment form'}
                  </button>
                ) : null}
                {procedureRecordId && !cancelled && restAmount > 0 ? (
                  <button
                    type="button"
                    disabled={payingAll}
                    onClick={() => void payAll()}
                    className="ml-2 inline-flex items-center gap-2 rounded-lg bg-green-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                  >
                    {payingAll ? 'Paying...' : `Pay ALL now (${formatPrice(restAmount)})`}
                  </button>
                ) : null}
                {procedureRecordId ? null : (
                  <p className="text-sm text-gray-500">This selling has no deadline yet.</p>
                )}
              </div>
            </div>

            <div className="mt-6 border-t border-gray-100 pt-6">
              <Field label="Payment method" required>
                <select
                  value={paymentMethod}
                  disabled={cancelled}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                  className={inputClass}
                  style={{ color: PAY_MODE_TONE_COLOR[payModeTone(paymentMethod)] }}
                >
                  <option value="">Select payment method</option>
                  {paymentOptions.map((option) => (
                    <option
                      key={option.value}
                      value={option.value}
                      style={{ color: PAY_MODE_TONE_COLOR[payModeTone(option.value)] }}
                    >
                      {option.label}
                    </option>
                  ))}
                  {paymentMethod &&
                  !paymentOptions.some((option) => option.value === paymentMethod) ? (
                    <option
                      value={paymentMethod}
                      style={{ color: PAY_MODE_TONE_COLOR[payModeTone(paymentMethod)] }}
                    >
                      {payModeLabel(paymentMethod)}
                    </option>
                  ) : null}
                </select>
              </Field>
              <p className="mt-2 text-xs leading-5 text-gray-500">
                Black (Cash, Pay with POS, Cheque…): Pay ALL archives the payment now and emails the invoice.
                Red (PayPal, STRIPE, SATISPAY…) / blue (Bank transfer…): Pay ALL opens Mail / Telegram /
                WhatsApp — Archives and invoice update only after the member pays.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Ordering Party */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="pt-1">
          <h2 className={sectionTitleClass}>Ordering Party</h2>
          <p className="mt-2 text-sm leading-6 text-gray-500">
            Personal and contact information for the person placing the order.
          </p>
        </div>

        <div className="min-w-0 lg:col-span-2">
          <div className="space-y-6 rounded-xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
            {/* Personal information */}
            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
              <User size={18} className="text-purple-600" />
              <h3 className="text-sm font-semibold text-gray-800">
                Personal information
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="Surname">
                <input
                  type="text"
                  value={surname}
                  disabled={linesLocked}
                  onChange={(event) => setSurname(event.target.value)}
                  placeholder="Enter surname"
                  className={inputClass}
                />
              </Field>

              <Field label="Name">
                <input
                  type="text"
                  value={firstName}
                  disabled={linesLocked}
                  onChange={(event) => setFirstName(event.target.value)}
                  placeholder="Enter name"
                  className={inputClass}
                />
              </Field>

              <Field label="Tax ID code">
                <input
                  type="text"
                  value={taxCode}
                  disabled={linesLocked}
                  onChange={(event) => setTaxCode(event.target.value)}
                  placeholder="Enter tax ID code"
                  className={inputClass}
                />
              </Field>

              <Field label="Date of birth">
                <input
                  type="date"
                  value={dateOfBirth}
                  disabled={linesLocked}
                  onChange={(event) => setDateOfBirth(event.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>

            {/* Contact information */}
            <div className="border-b border-gray-100 pb-3 pt-2">
              <h3 className="text-sm font-semibold text-gray-800">
                Contact information
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="Email">
                <input
                  type="email"
                  value={email}
                  disabled={cancelled}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Enter email address"
                  className={inputClass}
                />
              </Field>

              <Field label="Telephone">
                <input
                  type="tel"
                  value={phone}
                  disabled={linesLocked}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Enter telephone number"
                  className={inputClass}
                />
              </Field>
            </div>

            {/* Residence information */}
            <div className="border-b border-gray-100 pb-3 pt-2">
              <h3 className="text-sm font-semibold text-gray-800">
                Residence
              </h3>
            </div>

            <Field label="Street / Avenue / Square">
              <input
                type="text"
                value={address}
                disabled={linesLocked}
                onChange={(event) => setAddress(event.target.value)}
                placeholder="Enter street, avenue or square"
                className={inputClass}
              />
            </Field>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field label="City">
                <input
                  type="text"
                  value={city}
                  disabled={linesLocked}
                  onChange={(event) => setCity(event.target.value)}
                  placeholder="Enter city"
                  className={inputClass}
                />
              </Field>

              <Field label="Province">
                <input
                  type="text"
                  value={province}
                  disabled={linesLocked}
                  onChange={(event) => setProvince(event.target.value)}
                  placeholder="Enter province"
                  className={inputClass}
                />
              </Field>

              <Field label="CAP / Postal code">
                <input
                  type="text"
                  value={postalCode}
                  disabled={linesLocked}
                  onChange={(event) => setPostalCode(event.target.value)}
                  placeholder="Enter postal code"
                  className={inputClass}
                />
              </Field>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom actions */}
      <div className="mt-7 flex flex-col-reverse justify-end gap-3 sm:flex-row">
        <Link
          href="/our-shop/orders"
          className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50"
        >
          Cancel
        </Link>

        <button
          type="button"
          onClick={() => void saveOrder()}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-green-700"
        >
          <Save size={17} />
          Save changes
        </button>
      </div>

      <PaymentLinkChannelModal
        open={linkModalOpen}
        memberUserId={memberUserId}
        memberName={customerName}
        amountEur={restAmount}
        onClose={() => setLinkModalOpen(false)}
        sendLink={sendPayAllLink}
        onSent={(notice) => {
          setLinkModalOpen(false);
          setMessage(notice);
        }}
      />
    </div>
  );
}
