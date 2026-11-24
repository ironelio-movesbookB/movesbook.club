import { NextRequest, NextResponse } from 'next/server';
import { toPublicMemberPaymentSettings } from '@/lib/club/memberPaymentMethods';
import { saveStoredMemberPaymentMethods } from '@/lib/club/memberPaymentMethodsStore';
import { activateSatispayKey } from '@/lib/payments/satispayRest';
import { getMemberPaymentMode } from '@/lib/payments/paymentSettings';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';

export const dynamic = 'force-dynamic';

/**
 * Activates Satispay with the 6-character code from the Satispay Business dashboard.
 * The RSA key pair is generated here; only the key id and private key are stored.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    if (auth.ctx.workspaceKind !== 'club' && auth.ctx.workspaceKind !== 'team') {
      return NextResponse.json({ error: 'Payment methods are available for a club or a team' }, { status: 403 });
    }
    const body = (await request.json().catch(() => ({}))) as { code?: unknown; mode?: unknown };
    const code = String(body.code ?? '').trim();
    if (!/^[A-Za-z0-9]{4,32}$/.test(code)) {
      return NextResponse.json({ error: 'Enter the activation code from your Satispay Business dashboard.' }, { status: 400 });
    }
    const siteMode = await getMemberPaymentMode();
    const mode =
      body.mode === 'live' || body.mode === 'staging' ? body.mode : siteMode === 'live' ? 'live' : 'staging';

    let keys: { keyId: string; privateKey: string };
    try {
      keys = await activateSatispayKey(mode, code);
    } catch (error) {
      console.error('Satispay activation:', error);
      return NextResponse.json(
        {
          error:
            mode === 'live'
              ? 'Satispay did not accept the code. Codes work once and expire: create a new one in the Satispay Business dashboard.'
              : 'Satispay staging did not accept the code. Use a code created in the Satispay staging (sandbox) dashboard.',
        },
        { status: 400 },
      );
    }

    const stored = await saveStoredMemberPaymentMethods(
      auth.ctx.club.id,
      mode === 'live'
        ? { satispayLiveKeyId: keys.keyId, satispayLivePrivateKey: keys.privateKey }
        : { satispayStagingKeyId: keys.keyId, satispayStagingPrivateKey: keys.privateKey },
    );
    return NextResponse.json({ ok: true, mode, settings: toPublicMemberPaymentSettings(stored, siteMode) });
  } catch (error) {
    console.error('POST satispay activation:', error);
    return NextResponse.json({ error: 'Could not activate Satispay' }, { status: 500 });
  }
}
