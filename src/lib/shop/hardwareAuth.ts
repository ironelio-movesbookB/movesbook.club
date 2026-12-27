import { verifyMubSuperAdminPassword } from '@/lib/mub/mubApiHelpers';
import { isHardwareProductSector } from './sectors';

export function isHardwareSector(value: string | null | undefined) {
  return isHardwareProductSector(value);
}

/**
 * Hardware products are gated by the Movesbook Super Admin account password
 * (super_admins / super_admin_settings) — not PHP 7821, not temp admin123, not env.
 * When the Super Admin password changes in that account, this gate follows it.
 */
export async function verifyHardwareSuperAdminPassword(password: unknown) {
  const value = typeof password === 'string' ? password.trim() : '';
  if (!value) return false;
  return verifyMubSuperAdminPassword(value);
}

export async function assertHardwareSuperAdminPassword(password: unknown) {
  if (!(await verifyHardwareSuperAdminPassword(password))) {
    throw new Error(
      'Enter the Super Admin account password to change hardware products.',
    );
  }
}
