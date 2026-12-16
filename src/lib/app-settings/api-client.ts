import { appSettingsFetch } from './client';
import type { MobileAppSettings } from './types';

const SETTINGS_URL = '/api/admin/app-settings/settings';

export async function fetchSettings(): Promise<MobileAppSettings> {
  const res = await appSettingsFetch(SETTINGS_URL);
  if (!res.ok) throw new Error('Failed to load settings');
  return res.json();
}

export async function saveSettings(
  partial: Partial<MobileAppSettings>
): Promise<MobileAppSettings> {
  const res = await appSettingsFetch(SETTINGS_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(partial),
  });
  if (!res.ok) throw new Error('Failed to save settings');
  return res.json();
}
