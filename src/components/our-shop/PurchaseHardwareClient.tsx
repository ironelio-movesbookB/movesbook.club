'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { ShopFrame, ShopHeader } from '@/components/our-shop/pageChrome';
import { shopFetch } from '@/lib/shop/browser';
import {
  HARDWARE_SECTORS,
  isHardwareProductSector,
  productInSector,
  productSectorLabel,
  type HardwareSector,
} from '@/lib/shop/sectors';

type Product = {
  id: string;
  name: string;
  description: string;
  price: number;
  quantity: number;
  imageUrl: string;
  sector: string;
  isVisible: boolean;
  hideFromShop: boolean;
  allowMultipleUnits?: boolean;
  uponRequest?: boolean;
  movesbookCompatible?: string;
};

type CartItem = {
  product: Product;
  quantity: number;
};

const euro = new Intl.NumberFormat('en-IE', {
  style: 'currency',
  currency: 'EUR',
});

function ProductThumb({ product }: { product: Product }) {
  const [failed, setFailed] = useState(false);
  if (product.imageUrl && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={product.imageUrl}
        alt=""
        className="h-20 w-20 rounded-xl object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
      <Package size={28} />
    </div>
  );
}

function PurchaseHardwareInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sectorFilter = (searchParams?.get('sector') || '').trim();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [notice, setNotice] = useState('');

  const activeSector = useMemo(() => {
    if (!sectorFilter) return 'all';
    const match = HARDWARE_SECTORS.find(
      (sector) => sector.toLowerCase() === sectorFilter.toLowerCase(),
    );
    return match ?? 'all';
  }, [sectorFilter]);

  const listed = useMemo(() => {
    return products.filter((product) => {
      if (!isHardwareProductSector(product.sector)) return false;
      if (product.hideFromShop) return false;
      if (!product.isVisible) return false;
      if (activeSector === 'all') return true;
      return productInSector(product.sector, activeSector);
    });
  }, [products, activeSector]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await shopFetch('/api/club/shop/products');
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data?.error === 'string' && data.error
            ? data.error
            : 'Unable to load hardware products.',
        );
      }
      const items = Array.isArray(data)
        ? data
        : Array.isArray(data.products)
          ? data.products
          : [];
      setProducts(
        items.map((row: Record<string, unknown>) => ({
          id: String(row.id ?? ''),
          name: String(row.name ?? ''),
          description: String(row.description ?? ''),
          price: Number(row.price) || 0,
          quantity: Number(row.quantity) || 0,
          imageUrl: typeof row.imageUrl === 'string' ? row.imageUrl : '',
          sector: String(row.sector ?? 'Hardware'),
          isVisible: row.isVisible !== false,
          hideFromShop: Boolean(row.hideFromShop),
          allowMultipleUnits: Boolean(row.allowMultipleUnits),
          uponRequest: Boolean(row.uponRequest),
          movesbookCompatible: String(row.movesbookCompatible ?? ''),
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function setSector(next: 'all' | HardwareSector) {
    const path =
      next === 'all'
        ? '/clubs/shop/purchase-hardware'
        : `/clubs/shop/purchase-hardware?sector=${encodeURIComponent(next)}`;
    router.push(path);
  }

  function addToCart(product: Product) {
    if (!product.uponRequest && product.quantity <= 0) {
      setNotice('This product is out of stock.');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        if (!product.allowMultipleUnits) {
          setNotice('Only one unit of this product can be purchased.');
          return prev;
        }
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setCartOpen(true);
    setNotice('');
  }

  function updateQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          return { ...item, quantity: Math.max(0, item.quantity + delta) };
        })
        .filter((item) => item.quantity > 0),
    );
  }

  function removeItem(productId: string) {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  }

  return (
    <ShopFrame>
      <ShopHeader
        title="Purchase hardware"
        subtitle="Club staff buy from Movesbook’s shop · expense for the club (deadlines OUT / payment OUT)"
      >
        <Link
          href="/clubs/shop/products/hardware"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
        >
          <ArrowLeft size={16} />
          Hardware list
        </Link>
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-purple-700 px-4 text-sm font-semibold text-white transition hover:bg-purple-800"
        >
          <ShoppingCart size={16} />
          Cart{cartCount > 0 ? ` (${cartCount})` : ''}
        </button>
      </ShopHeader>

      <section className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        <p className="font-semibold">Different from the club online shop</p>
        <p className="mt-1 leading-5 text-amber-900/90">
          Member <span className="font-semibold">Shop online</span> sells club products (income IN).
          <span className="font-semibold"> Purchase hardware</span> is for club staff ordering from
          Movesbook (club expense OUT). Checkout and OUT payment will be completed in the next step.
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {([
          { id: 'all' as const, label: 'All products' },
          ...HARDWARE_SECTORS.map((sector) => ({ id: sector, label: sector })),
        ]).map((item) => {
          const active = activeSector === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSector(item.id)}
              className={`h-10 min-w-[7.5rem] rounded-lg px-4 text-sm font-bold tracking-wide ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'border border-teal-700 bg-white text-teal-800 hover:bg-teal-50'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {notice ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {notice}
        </p>
      ) : null}

      {error ? (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Could not load hardware</p>
            <p className="mt-1">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="shrink-0 font-semibold underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-gray-100 bg-white px-6 py-16">
          <RefreshCw size={24} className="animate-spin text-purple-700" />
          <p className="mt-4 text-sm text-gray-500">Loading hardware products…</p>
        </div>
      ) : listed.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
          <Package size={28} className="mx-auto text-gray-400" />
          <h3 className="mt-4 text-base font-semibold text-gray-900">No hardware in this section</h3>
          <p className="mt-2 text-sm text-gray-500">
            Add products under List of hardware purchasable, then return here to order them.
          </p>
          <Link
            href="/clubs/shop/products/hardware"
            className="mt-5 inline-flex rounded-lg bg-purple-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-purple-800"
          >
            Open hardware list
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {listed.map((product) => (
            <article
              key={product.id}
              className="flex flex-col rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"
            >
              <div className="flex gap-3">
                <ProductThumb product={product} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-semibold text-gray-900">{product.name}</h3>
                  <p className="mt-1 text-xs font-medium text-teal-800">
                    {productSectorLabel(product.sector)}
                  </p>
                  <p className="mt-2 line-clamp-2 text-sm text-gray-500">
                    {product.description || 'No description'}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <p className="text-lg font-bold text-gray-900">{euro.format(product.price)}</p>
                  <p className="text-xs text-gray-500">
                    {product.uponRequest
                      ? 'Upon request'
                      : `Stock ${product.quantity}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => addToCart(product)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-purple-700 px-3 py-2 text-sm font-semibold text-white hover:bg-purple-800"
                >
                  <Plus size={15} />
                  Add
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {cartOpen ? (
        <div className="fixed inset-0 z-[120] flex justify-end bg-black/40">
          <button
            type="button"
            className="h-full flex-1 cursor-default"
            aria-label="Close cart"
            onClick={() => setCartOpen(false)}
          />
          <aside className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
              <h2 className="text-lg font-semibold text-gray-900">Cart</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded px-2 py-1 text-sm text-gray-600 hover:bg-gray-100"
              >
                Close
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {cart.length === 0 ? (
                <p className="text-sm text-gray-500">Your cart is empty.</p>
              ) : (
                <ul className="space-y-3">
                  {cart.map((item) => (
                    <li
                      key={item.product.id}
                      className="rounded-xl border border-gray-100 bg-slate-50 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-gray-900">{item.product.name}</p>
                          <p className="text-xs text-gray-500">
                            {euro.format(item.product.price)} each
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.product.id)}
                          className="rounded p-1 text-red-600 hover:bg-red-50"
                          aria-label="Remove"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, -1)}
                          className="rounded border border-gray-300 p-1 hover:bg-white"
                        >
                          <Minus size={14} />
                        </button>
                        <span className="min-w-[1.5rem] text-center text-sm font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, 1)}
                          className="rounded border border-gray-300 p-1 hover:bg-white"
                          disabled={!item.product.allowMultipleUnits && item.quantity >= 1}
                        >
                          <Plus size={14} />
                        </button>
                        <span className="ml-auto text-sm font-semibold text-gray-900">
                          {euro.format(item.product.price * item.quantity)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="border-t border-gray-200 p-4">
              <div className="mb-3 flex items-center justify-between text-sm">
                <span className="text-gray-600">Total</span>
                <span className="text-lg font-bold text-gray-900">{euro.format(cartTotal)}</span>
              </div>
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={() =>
                  window.alert(
                    'Checkout for Purchase hardware (club expense OUT) will be enabled in the next step.',
                  )
                }
                className="inline-flex w-full items-center justify-center rounded-xl bg-purple-700 px-4 py-3 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
              >
                Proceed to checkout
              </button>
              <p className="mt-2 text-center text-[11px] leading-4 text-gray-500">
                Payment will create an expense for the club (deadlines OUT / payment OUT).
              </p>
            </div>
          </aside>
        </div>
      ) : null}
    </ShopFrame>
  );
}

export default function PurchaseHardwareClient() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-gray-500">Loading Purchase hardware…</div>}>
      <PurchaseHardwareInner />
    </Suspense>
  );
}
