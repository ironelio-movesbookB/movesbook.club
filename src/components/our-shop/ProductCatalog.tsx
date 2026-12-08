'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  AlertCircle,
  Check,
  Copy,
  Link2,
  Package,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react';
import ProcedurePagination from '@/components/procedures/ProcedurePagination';
import { ShopFrame, ShopHeader } from '@/components/our-shop/pageChrome';
import { shopFetch } from '@/lib/shop/browser';
import {
  HARDWARE_SECTORS,
  SHOP_SECTOR_TITLE,
  isHardwareProductSector,
  productInSector,
  productSectorLabel,
  purchaseHardwarePath,
  shopProductListPath,
  shopSectorFromPath,
} from '@/lib/shop/sectors';
import {
  buildWhatsAppShareUrl,
  openExternalShareUrl,
} from '@/utils/socialShareUrls';

type Product = {
  id: string;
  clubId: string;
  name: string;
  description: string;
  price: number;
  vatRate: number;
  quantity: number;
  uponRequest?: boolean;
  infoLink?: string;
  movesbookCompatible?: string;
  imageUrl: string;
  isVisible: boolean;
  hideFromShop?: boolean;
  allowNonMembers?: boolean;
  allowMultipleUnits?: boolean;
  sector?: string;
  createdAt?: string;
  updatedAt?: string;
};

const currency = (amount: number) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'EUR',
  }).format(amount);

function asBool(value: unknown, fallback = false) {
  if (typeof value === 'boolean') return value;
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'true' || raw === '1' || raw === 'yes') return true;
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  return fallback;
}

function normalizeProduct(value: Product): Product {
  const hideFromShop = asBool(value.hideFromShop, false);
  const isVisible = asBool(value.isVisible, !hideFromShop);
  return {
    ...value,
    price: Number(value.price) || 0,
    vatRate: Number(value.vatRate) || 0,
    quantity: Number(value.quantity) || 0,
    uponRequest: asBool(value.uponRequest, false),
    infoLink: value.infoLink?.trim() || '',
    movesbookCompatible: value.movesbookCompatible || '',
    sector: value.sector || 'Shop',
    hideFromShop,
    isVisible: hideFromShop ? false : isVisible,
    allowNonMembers: asBool(value.allowNonMembers, false),
    allowMultipleUnits: asBool(value.allowMultipleUnits, true),
  };
}

function ProductImage({ product }: { product: Product }) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [product.imageUrl]);

  if (product.imageUrl && !imageFailed) {
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={product.imageUrl}
          alt={product.name}
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      </div>
    );
  }

  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-gray-100 bg-gray-50 text-gray-400">
      <Package size={25} strokeWidth={1.5} />
    </div>
  );
}

const SELLING_SHARE_SECTORS = [
  { id: 'all', label: 'All products', query: '' },
  { id: 'Shop', label: 'Shop', query: 'Shop' },
  { id: 'Bar', label: 'Bar', query: 'Bar' },
  { id: 'Restaurant', label: 'Restaurant', query: 'Restaurant' },
] as const;

const HARDWARE_SHARE_SECTORS = [
  { id: 'all', label: 'All products', query: '' },
  { id: 'ID cards', label: 'ID cards', query: 'ID cards' },
  { id: 'ID readers', label: 'ID readers', query: 'ID readers' },
  { id: 'Other Devices', label: 'Other Devices', query: 'Other Devices' },
] as const;

function sectorShopUrl(baseUrl: string, sectorQuery: string) {
  if (!baseUrl) return '';
  if (!sectorQuery) return baseUrl;
  const joiner = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${joiner}sector=${encodeURIComponent(sectorQuery)}`;
}

function ShopShareCard({
  shopUrl,
  linkFailed,
  mode = 'selling',
}: {
  shopUrl: string;
  linkFailed: boolean;
  /** Member shop (IN) vs club staff Purchase hardware from Movesbook (OUT). */
  mode?: 'selling' | 'hardware';
}) {
  const shareSectors = mode === 'hardware' ? HARDWARE_SHARE_SECTORS : SELLING_SHARE_SECTORS;
  const [shareSector, setShareSector] = useState<(typeof shareSectors)[number]['id']>('all');
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMode, setShareMode] = useState<'link' | 'qr'>('link');
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const active = shareSectors.find((item) => item.id === shareSector) ?? shareSectors[0];
  const activeUrl =
    mode === 'hardware'
      ? purchaseHardwarePath(active.query || null)
      : sectorShopUrl(shopUrl, active.query);
  const absoluteActiveUrl =
    mode === 'hardware' ? (origin ? `${origin}${activeUrl}` : '') : activeUrl;
  const activeQrUrl = absoluteActiveUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(absoluteActiveUrl)}`
    : '';

  const copyLink = async () => {
    if (!absoluteActiveUrl) return;
    try {
      await navigator.clipboard.writeText(absoluteActiveUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt('Copy your shop link:', absoluteActiveUrl);
    }
  };

  const handleShare = async () => {
    if (!absoluteActiveUrl) return;
    const title =
      mode === 'hardware'
        ? `Purchase hardware · ${active.label}`
        : `Visit our online ${active.label.toLowerCase()}`;
    const message = `${title}: ${absoluteActiveUrl}`;
    try {
      if (navigator.share) {
        await navigator.share(
          shareMode === 'qr' && activeQrUrl
            ? { title, text: message, url: absoluteActiveUrl }
            : { title, url: absoluteActiveUrl },
        );
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
    openExternalShareUrl(buildWhatsAppShareUrl(undefined, message));
  };

  const qrTargets = shareSectors.map((item) => {
    const pathOrUrl =
      mode === 'hardware'
        ? purchaseHardwarePath(item.query || null)
        : sectorShopUrl(shopUrl, item.query);
    const url =
      mode === 'hardware' && origin ? `${origin}${pathOrUrl}` : pathOrUrl;
    return {
      label: item.label,
      url,
      blurb:
        item.id === 'all'
          ? mode === 'hardware'
            ? 'Opens all hardware products for the club to purchase.'
            : 'Opens all shop products online.'
          : mode === 'hardware'
            ? `Opens only ${item.label} hardware for the club to purchase.`
            : `Opens only ${item.label.toLowerCase()} products online.`,
    };
  });

  return (
    <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold text-gray-900">
          {mode === 'hardware' ? 'Purchase hardware' : 'Your online shop'}
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          {mode === 'hardware'
            ? 'Share a link or QR code for All products, ID cards, ID readers or Other Devices. Club staff buy from Movesbook (expense OUT).'
            : 'Share a link or QR code for All products, Shop, Bar or Restaurant.'}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {shareSectors.map((item) => {
            const selected = shareSector === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setShareSector(item.id)}
                className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${
                  selected
                    ? 'border-purple-700 bg-purple-700 text-white'
                    : 'border-gray-200 bg-white text-gray-700 hover:border-purple-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            disabled={!absoluteActiveUrl}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-purple-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-800 focus:outline-none focus:ring-2 focus:ring-purple-300 focus:ring-offset-2 disabled:opacity-50"
          >
            Share {active.label}
          </button>

          <a
            href={absoluteActiveUrl || undefined}
            target={mode === 'hardware' ? undefined : '_blank'}
            rel={mode === 'hardware' ? undefined : 'noreferrer'}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-purple-300 bg-white px-4 py-2.5 text-sm font-semibold text-purple-700 transition hover:bg-purple-50 focus:outline-none focus:ring-2 focus:ring-purple-200"
          >
            {mode === 'hardware' ? 'Open Purchase hardware' : 'Open e-commerce'}
          </a>
        </div>

        <p className="mt-4 break-all text-xs text-gray-400">
          {absoluteActiveUrl || (mode === 'hardware' ? 'Purchase link unavailable' : 'Shop link unavailable')}
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {qrTargets.map((target) => {
          const qrUrl = target.url
            ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(target.url)}`
            : '';
          return (
            <div
              key={target.label}
              className="flex flex-col items-center rounded-xl border border-gray-100 bg-gray-50 p-3 text-center"
            >
              <div className="flex h-[104px] w-[104px] items-center justify-center rounded-lg bg-white">
                {qrUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrUrl}
                    alt={`QR code for ${target.label}`}
                    className="h-[100px] w-[100px]"
                  />
                ) : (
                  <span className="px-2 text-center text-[11px] leading-4 text-gray-400">
                    {linkFailed ? 'QR unavailable' : 'Loading QR...'}
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm font-semibold text-gray-800">{target.label} QR</p>
              <p className="mt-1 text-xs leading-5 text-gray-500">{target.blurb}</p>
              {target.url ? (
                <a
                  href={target.url}
                  target={mode === 'hardware' ? undefined : '_blank'}
                  rel={mode === 'hardware' ? undefined : 'noreferrer'}
                  className="mt-2 text-xs font-semibold text-purple-700 hover:underline"
                >
                  Open link
                </a>
              ) : null}
            </div>
          );
        })}
      </div>

      {shareOpen ? (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share shop link"
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">Share link</h3>
                <p className="mt-1 text-sm text-gray-600">
                  {mode === 'hardware'
                    ? 'Choose All products, ID cards, ID readers or Other Devices — then send the QR code or the link.'
                    : 'Choose All products, Shop, Bar or Restaurant — then send the QR code or the link.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                className="rounded p-1 text-gray-500 hover:bg-gray-100"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {shareSectors.map((item) => {
                const selected = shareSector === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setShareSector(item.id)}
                    className={`rounded-lg border px-3 py-1.5 text-sm font-semibold transition ${
                      selected
                        ? 'border-purple-700 bg-purple-700 text-white'
                        : 'border-gray-200 bg-white text-gray-700 hover:border-purple-300'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShareMode('link')}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${
                  shareMode === 'link'
                    ? 'border-purple-700 bg-purple-50 text-purple-800'
                    : 'border-gray-200 text-gray-700'
                }`}
              >
                <Link2 className="h-4 w-4" />
                Link
              </button>
              <button
                type="button"
                onClick={() => setShareMode('qr')}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold ${
                  shareMode === 'qr'
                    ? 'border-purple-700 bg-purple-50 text-purple-800'
                    : 'border-gray-200 text-gray-700'
                }`}
              >
                <QrCode className="h-4 w-4" />
                QR code
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
              {shareMode === 'qr' ? (
                <div className="flex flex-col items-center text-center">
                  {activeQrUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activeQrUrl}
                      alt={`${active.label} QR code`}
                      className="h-[180px] w-[180px] rounded-lg bg-white"
                    />
                  ) : (
                    <p className="text-sm text-gray-500">QR unavailable</p>
                  )}
                  <p className="mt-2 text-sm font-semibold text-gray-800">{active.label} QR</p>
                </div>
              ) : (
                <div>
                  <p className="text-sm font-semibold text-gray-800">
                    {mode === 'hardware'
                      ? `Purchase hardware · ${active.label}`
                      : `Visit our online ${active.label.toLowerCase()}`}
                  </p>
                  <p className="mt-1 break-all text-xs text-gray-500">{absoluteActiveUrl}</p>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void copyLink()}
                disabled={!absoluteActiveUrl}
                className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50"
              >
                <Copy className="h-4 w-4" />
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                disabled={!absoluteActiveUrl}
                className="inline-flex items-center gap-2 rounded-lg bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
              >
                Send {shareMode === 'qr' ? 'QR / link' : 'link'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function ProductCard({
  product,
  selected,
  onSelect,
  showSector,
}: {
  product: Product;
  selected: boolean;
  onSelect: () => void;
  showSector?: boolean;
}) {
  return (
    <article
      className={`rounded-xl border px-4 py-4 shadow-sm transition sm:px-5 ${
        selected
          ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-300'
          : 'border-gray-100 bg-white hover:border-purple-100 hover:shadow-md'
      }`}
    >
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          className="flex min-w-0 flex-1 items-center gap-4 text-left"
        >
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
              selected ? 'border-teal-700 bg-teal-700 text-white' : 'border-gray-300 bg-white text-transparent'
            }`}
            aria-hidden="true"
          >
            <Check size={14} strokeWidth={3} />
          </span>
        <ProductImage product={product} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-sm font-semibold text-gray-900 sm:text-base">
                {product.name}
              </h3>
              {selected ? (
                <span className="rounded-full bg-teal-700 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                  Selected
                </span>
              ) : null}
            </div>
            {showSector ? (
              <p className="mt-0.5 text-xs text-gray-400">{productSectorLabel(product.sector)}</p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] leading-4 sm:text-xs">
              <span className="inline-flex items-center gap-1.5 text-gray-600">
                <span
                  className={`inline-block h-3.5 w-3.5 rounded border ${
                    product.hideFromShop || !product.isVisible
                      ? 'border-purple-700 bg-purple-700'
                      : 'border-gray-400 bg-white'
                  }`}
                  aria-hidden
                />
                <span
                  className={
                    product.hideFromShop || !product.isVisible
                      ? 'font-semibold uppercase text-purple-700'
                      : 'font-semibold uppercase text-gray-500'
                  }
                >
                  {product.hideFromShop || !product.isVisible ? 'ACTIVE' : 'INACTIVE'}
                </span>
                Hide from the online shop
              </span>
              <span className="inline-flex items-center gap-1.5 text-gray-600">
                <span
                  className={`inline-block h-3.5 w-3.5 rounded border ${
                    product.allowNonMembers
                      ? 'border-purple-700 bg-purple-700'
                      : 'border-gray-400 bg-white'
                  }`}
                  aria-hidden
                />
                <span
                  className={
                    product.allowNonMembers
                      ? 'font-semibold uppercase text-purple-700'
                      : 'font-semibold uppercase text-gray-500'
                  }
                >
                  {product.allowNonMembers ? 'ACTIVE' : 'INACTIVE'}
                </span>
                Also available by non-members
              </span>
              <span className="inline-flex items-center gap-1.5 text-gray-600">
                <span
                  className={`inline-block h-3.5 w-3.5 rounded border ${
                    product.allowMultipleUnits
                      ? 'border-purple-700 bg-purple-700'
                      : 'border-gray-400 bg-white'
                  }`}
                  aria-hidden
                />
                <span
                  className={
                    product.allowMultipleUnits
                      ? 'font-semibold uppercase text-purple-700'
                      : 'font-semibold uppercase text-gray-500'
                  }
                >
                  {product.allowMultipleUnits ? 'ACTIVE' : 'INACTIVE'}
                </span>
                Possibility to purchase multiple units
              </span>
            </div>
          </div>

          <div className="w-24 shrink-0 sm:w-32">
            <p className="text-[11px] text-gray-400 sm:text-xs">
              Gross price
            </p>
            <p className="mt-1 truncate text-sm font-semibold text-gray-800">
              {currency(product.price)}
            </p>
          </div>

          <div className="w-20 shrink-0 sm:w-28">
            <p className="text-[11px] text-gray-400 sm:text-xs">
              Qty in Stock
            </p>
            <p
              className={`mt-1 text-sm font-semibold ${
                product.uponRequest
                  ? 'text-purple-700'
                  : product.quantity === 0
                    ? 'text-red-600'
                    : product.quantity <= 5
                      ? 'text-amber-600'
                      : 'text-gray-800'
              }`}
            >
              {product.uponRequest ? 'Upon request' : product.quantity}
            </p>
          </div>
        </button>

        <Link
          href={`/clubs/shop/products/${encodeURIComponent(product.id)}`}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-purple-300 bg-white px-3 py-2 text-sm font-semibold text-purple-700 transition hover:bg-purple-50 sm:px-4"
        >
          <Pencil size={15} />
          <span>Edit</span>
        </Link>
      </div>
    </article>
  );
}

export default function ProductsPage() {
  const pathname = usePathname() || '';
  const router = useRouter();
  const sector = shopSectorFromPath(pathname);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [shopUrl, setShopUrl] = useState('');
  const [shopLinkFailed, setShopLinkFailed] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const isHardwareList =
    sector === 'Hardware' || HARDWARE_SECTORS.includes(sector as (typeof HARDWARE_SECTORS)[number]);
  const listed = products.filter((product) => {
    if (sector === 'All') return !isHardwareProductSector(product.sector);
    return productInSector(product.sector, sector);
  });
  const addSector =
    sector === 'All' ? 'Shop' : sector === 'Hardware' ? 'ID cards' : sector;
  const pageCount = Math.max(1, Math.ceil(listed.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visibleProducts = listed.slice((safePage - 1) * pageSize, safePage * pageSize);
  const selectedProduct = listed.find((product) => product.id === selectedProductId) ?? null;

  const loadProducts = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    try {
      const response = await shopFetch('/api/club/shop/products');

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(
          typeof body?.error === 'string' && body.error ? body.error : 'Unable to load products.',
        );
      }

      const data = await response.json();

      const items = Array.isArray(data)
        ? data
        : Array.isArray(data.products)
          ? data.products
          : [];

      setProducts(items.map(normalizeProduct));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while loading products.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
    shopFetch('/api/club/shop/settings')
      .then(async (response) => {
        const data = response.ok ? await response.json() : null;
        if (typeof data?.publicPath === 'string' && data.publicPath) {
          setShopUrl(`${window.location.origin}${data.publicPath}`);
        } else {
          setShopLinkFailed(true);
        }
      })
      .catch(() => setShopLinkFailed(true));
  }, [loadProducts]);

  useEffect(() => {
    setPage(1);
  }, [sector, pageSize]);

  return (
    <ShopFrame>
        <ShopHeader
          title={SHOP_SECTOR_TITLE[sector]}
          subtitle={
            loading
              ? 'Loading your products...'
              : isHardwareList
                ? `${listed.length} ${listed.length === 1 ? 'product' : 'products'} · Super Admin password required to insert, edit, or delete`
                : sector === 'All'
                  ? `${listed.length} ${listed.length === 1 ? 'product' : 'products'} · Bar, Restaurant, Shop (no hardware)`
                : `${listed.length} ${listed.length === 1 ? 'product' : 'products'} · Insert and edit products`
          }
        >
          {isHardwareList ? (
            <Link
              href={purchaseHardwarePath(sector === 'Hardware' ? null : sector)}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-teal-700 bg-white px-4 text-sm font-semibold text-teal-800 transition hover:bg-teal-50"
            >
              Purchase hardware
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={() => router.push('/ArchiveSeles/product_sale_list')}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-teal-700 bg-white px-4 text-sm font-semibold text-teal-800 transition hover:bg-teal-50"
              >
                All sellings
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!selectedProduct) {
                    window.alert('Select a product in the list first.');
                    return;
                  }
                  const params = new URLSearchParams({
                    productId: selectedProduct.id,
                    productName: selectedProduct.name,
                  });
                  router.push(`/ArchiveSeles/product_sale_list?${params.toString()}`);
                }}
                className={`inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold transition ${
                  selectedProduct
                    ? 'bg-teal-700 text-white hover:bg-teal-800'
                    : 'border border-teal-700 bg-white text-teal-800 hover:bg-teal-50'
                }`}
              >
                Details of the product
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void loadProducts(true)}
            disabled={loading || refreshing}
            aria-label="Refresh products"
            title="Refresh products"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-purple-300 bg-white text-purple-700 transition hover:bg-purple-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
          </button>
          <Link
            href={`/clubs/shop/products/new?sector=${encodeURIComponent(addSector)}`}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 text-sm font-semibold text-white transition hover:bg-purple-700"
          >
            <Plus size={18} />
            Add product
          </Link>
        </ShopHeader>

        <ShopShareCard
          shopUrl={shopUrl}
          linkFailed={shopLinkFailed}
          mode={isHardwareList ? 'hardware' : 'selling'}
        />

          {error && (
            <div className="mb-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle size={19} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Could not load products</p>
                <p className="mt-1">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => void loadProducts(true)}
                className="shrink-0 font-semibold underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-gray-100 bg-white px-6 py-16">
              <RefreshCw
                size={25}
                className="animate-spin text-purple-700"
              />
              <p className="mt-4 text-sm text-gray-500">
                Loading your products...
              </p>
            </div>
          ) : null}

          <div className="mb-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {(isHardwareList
                ? (['Hardware', ...HARDWARE_SECTORS] as const)
                : (['All', 'Shop', 'Bar', 'Restaurant'] as const)
              ).map((name) => {
                const active = sector === name;
                const label = name === 'Hardware' ? 'All' : name;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={active}
                    onClick={() => router.push(shopProductListPath(name))}
                    className={`h-10 min-w-[7.5rem] rounded-lg px-5 text-sm font-bold uppercase tracking-wide ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'border border-teal-700 bg-white text-teal-800 hover:bg-teal-50'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {listed.length > 0 ? (
              <div className="flex justify-end">
                <ProcedurePagination
                  page={safePage}
                  pageSize={pageSize}
                  total={listed.length}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPage(1);
                  }}
                />
              </div>
            ) : null}
          </div>

          {loading ? null : listed.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-50 text-purple-700">
                <Package size={27} />
              </div>
              <h3 className="mt-4 text-base font-semibold text-gray-900">
                No products yet
              </h3>
              <p className="mt-2 max-w-sm text-sm leading-6 text-gray-500">
                {isHardwareList
                  ? 'Add your first hardware product (ID cards, ID readers or Other Devices).'
                  : 'Add your first product to start building your online shop.'}
              </p>
              <Link
                href={`/clubs/shop/products/new?sector=${encodeURIComponent(addSector)}`}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-purple-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-purple-800"
              >
                <Plus size={17} />
                Add your first product
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  selected={selectedProductId === product.id}
                  showSector={sector === 'All' || sector === 'Hardware'}
                  onSelect={() =>
                    setSelectedProductId((current) => (current === product.id ? null : product.id))
                  }
                />
              ))}
            </div>
          )}
    </ShopFrame>
  );
}