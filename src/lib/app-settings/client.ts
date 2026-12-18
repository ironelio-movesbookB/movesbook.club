import { getAdminBearerToken } from '@/lib/admin/clientAdminAuth';

/**
 * `fetch` for the App settings admin API: attaches the super-admin Bearer token
 * (same session as the rest of /admin). Do not set Content-Type here so
 * FormData uploads keep their multipart boundary.
 */
export async function appSettingsFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = getAdminBearerToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(input, { cache: 'no-store', ...init, headers });
}
