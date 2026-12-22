/**
 * Public FX rates for the FitAI Coach mobile app (plan prices in local currency).
 * Same handler as the App settings admin proxy; listed as public in middleware.
 */
export { GET, OPTIONS } from '@/app/api/admin/app-settings/fx/route';

export const dynamic = 'force-dynamic';
