/**
 * Resolve a typology `image` DB value to a URL path.
 * Files under public/img go through /api/media: a production build serves only the files of public/
 * that existed when it was built, so an icon uploaded later would not be shown (broken image).
 */
export function getTypologyIconUrl(image: string): string | null {
  const value = (image ?? '').trim();
  if (!value || /^https?:\/\//i.test(value)) return null;

  const normalized = value.replace(/^\/+/, '');
  if (normalized.startsWith('api/media/')) return `/${normalized}`;
  if (normalized.startsWith('img/')) return `/api/media/${normalized}`;
  if (normalized.includes('/')) return `/${normalized}`;

  return `/api/media/img/typology_image/${normalized}`;
}

/** Same as {@link getTypologyIconUrl} but falls back to the default built-in icon. */
export function getTypologyIconUrlWithDefault(image: string, fallback = 'Cat_1.png'): string {
  return getTypologyIconUrl(image) ?? `/api/media/img/typology_image/${fallback}`;
}
