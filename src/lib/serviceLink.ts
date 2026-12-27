/**
 * "URL to launch when you click on the image" of a Special Service.
 * Returns a safe http(s) URL ("www.site.com" becomes "https://www.site.com"), or null.
 */
export function serviceLink(value: string | null | undefined): string | null {
  const raw = (value || '').trim();
  if (!raw) return null;
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Opens the service link in a separate popup window (not a tab of the current one). */
export function openServiceLinkPopup(url: string) {
  const width = Math.min(1100, Math.round(window.screen.availWidth * 0.8));
  const height = Math.min(800, Math.round(window.screen.availHeight * 0.8));
  const left = Math.max(0, Math.round((window.screen.availWidth - width) / 2));
  const top = Math.max(0, Math.round((window.screen.availHeight - height) / 2));
  const popup = window.open(url, 'service-link', `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
  if (popup) popup.opener = null;
}
