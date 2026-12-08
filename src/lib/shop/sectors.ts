/** Club member shop — income (payment IN). */
export const SELLING_SECTORS = ['Bar', 'Restaurant', 'Shop'] as const;

/**
 * Movesbook hardware catalog — club staff purchases (payment OUT).
 * Same multi-assign pattern as Shop/Bar/Restaurant, but never mixed with selling sectors.
 */
export const HARDWARE_SECTORS = ['ID cards', 'ID readers', 'Other Devices'] as const;

/** Legacy exclusive label still accepted when reading older rows. */
export const LEGACY_HARDWARE_SECTOR = 'Hardware' as const;

export const SHOP_SECTORS = [
  ...SELLING_SECTORS,
  LEGACY_HARDWARE_SECTOR,
  ...HARDWARE_SECTORS,
] as const;

export type SellingSector = (typeof SELLING_SECTORS)[number];
export type HardwareSector = (typeof HARDWARE_SECTORS)[number];
export type ShopSector = (typeof SHOP_SECTORS)[number];
export type ProductListScope = SellingSector | HardwareSector | 'All' | 'Hardware';

const SELLING_SLUG: Record<SellingSector, string> = {
  Shop: 'shop',
  Restaurant: 'restaurant',
  Bar: 'bar',
};

const HARDWARE_SLUG: Record<HardwareSector, string> = {
  'ID cards': 'id-cards',
  'ID readers': 'id-readers',
  'Other Devices': 'other-devices',
};

export const SHOP_SECTOR_TITLE: Record<ProductListScope, string> = {
  All: 'ALL products',
  Shop: 'Product of the Shop',
  Restaurant: 'Product of the Restaurant',
  Bar: 'Product of the Bar',
  Hardware: 'List of hardware purchasable',
  'ID cards': 'Hardware · ID cards',
  'ID readers': 'Hardware · ID readers',
  'Other Devices': 'Hardware · Other Devices',
};

function splitSectorParts(value: string | null | undefined): string[] {
  return String(value ?? '')
    .split(/\s*(?:,|\||;|\s-\s)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function matchNamed<T extends string>(parts: string[], options: readonly T[]): T[] {
  return options.filter((option) =>
    parts.some((part) => part.toLowerCase() === option.toLowerCase()),
  );
}

export function isHardwareSectorName(value: string | null | undefined): value is HardwareSector {
  const raw = String(value ?? '').trim().toLowerCase();
  return HARDWARE_SECTORS.some((sector) => sector.toLowerCase() === raw);
}

export function shopSector(value: string | null | undefined): ShopSector {
  const raw = String(value ?? '').trim().toLowerCase();
  const found = SHOP_SECTORS.find((sector) => sector.toLowerCase() === raw);
  return found ?? 'Shop';
}

/**
 * Parse stored sector string.
 * Shop/Bar/Restaurant can be combined. Hardware family is exclusive and uses
 * ID cards / ID readers / Other Devices (legacy "Hardware" kept when no subsector).
 */
export function productSectors(value: string | null | undefined): ShopSector[] {
  const parts = splitSectorParts(value);
  const hardware = matchNamed(parts, HARDWARE_SECTORS);
  const legacyHardware = parts.some((part) => part.toLowerCase() === 'hardware');
  if (hardware.length > 0) return hardware;
  if (legacyHardware) return [LEGACY_HARDWARE_SECTOR];

  const selling = matchNamed(parts, SELLING_SECTORS);
  if (selling.length === 0) return ['Shop'];
  return selling;
}

export function formatProductSectors(value: string | readonly string[] | null | undefined) {
  const raw = Array.isArray(value) ? value.join(',') : String(value ?? '');
  return productSectors(raw).join(',');
}

export function productSectorLabel(value: string | null | undefined) {
  return productSectors(value).join(', ');
}

export function isHardwareProductSector(value: string | null | undefined) {
  return productSectors(value).some(
    (sector) => sector === LEGACY_HARDWARE_SECTOR || isHardwareSectorName(sector),
  );
}

export function productInSector(value: string | null | undefined, sector: string) {
  const want = String(sector ?? '').trim();
  if (!want) return true;
  if (want.toLowerCase() === 'hardware') return isHardwareProductSector(value);
  return productSectors(value).some((item) => item.toLowerCase() === want.toLowerCase());
}

export function shopSectorFromPath(pathname: string): ProductListScope {
  if (pathname.includes('/products/hardware/id-cards')) return 'ID cards';
  if (pathname.includes('/products/hardware/id-readers')) return 'ID readers';
  if (pathname.includes('/products/hardware/other-devices')) return 'Other Devices';
  if (pathname.includes('/products/hardware')) return 'Hardware';
  if (pathname.includes('/products/restaurant')) return 'Restaurant';
  if (pathname.includes('/products/bar')) return 'Bar';
  if (pathname.includes('/products/all')) return 'All';
  return 'Shop';
}

export function shopProductListPath(sector: string) {
  const raw = String(sector).trim();
  if (raw.toLowerCase() === 'all') return '/clubs/shop/products/all';
  if (raw.toLowerCase() === 'hardware') return '/clubs/shop/products/hardware';
  if (isHardwareSectorName(raw)) {
    return `/clubs/shop/products/hardware/${HARDWARE_SLUG[raw]}`;
  }
  const selling = SELLING_SECTORS.find((item) => item.toLowerCase() === raw.toLowerCase());
  if (selling) return `/clubs/shop/products/${SELLING_SLUG[selling]}`;
  return '/clubs/shop/products/shop';
}

/** Club-staff "Purchase hardware" storefront (Movesbook catalog → club expense OUT). */
export function purchaseHardwarePath(sector?: string | null) {
  const base = '/clubs/shop/purchase-hardware';
  const raw = String(sector ?? '').trim();
  if (!raw || raw.toLowerCase() === 'hardware' || raw.toLowerCase() === 'all') return base;
  if (isHardwareSectorName(raw)) {
    return `${base}?sector=${encodeURIComponent(raw)}`;
  }
  return base;
}

export function sellingPerformedBy(source: string | null | undefined) {
  return String(source ?? '').trim().toLowerCase() === 'online' ? 'Member' : 'Operator';
}

export function sellingArchiveSector(source: string | null | undefined, sector: string | null | undefined) {
  if (String(source ?? '').trim().toLowerCase() === 'online') return 'Shop online';
  const raw = String(sector ?? '').trim();
  if (!raw) return 'Shop';
  if (raw.includes(' - ')) return raw;
  if (isHardwareProductSector(raw)) return productSectorLabel(raw);
  return shopSector(raw);
}
