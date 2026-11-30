import { NextResponse } from 'next/server';
import {
  clubMoneyTransferInstructions,
  getMemberOnlinePayment,
  memberOnlinePaymentStillDue,
  memberPayLinkPortrait,
  memberPaymentBranding,
  readyMemberProviders,
} from '@/lib/club/memberOnlinePayments';
import { clubAdminLanguage } from '@/lib/club/clubAdminLanguage';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const payment = await getMemberOnlinePayment(params.id);
  if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
  const [branding, language, providers, memberPhotoUrl, transfer] = await Promise.all([
    memberPaymentBranding(payment.entityId),
    clubAdminLanguage(payment.entityId),
    payment.allowChoice && payment.status === 'pending'
      ? readyMemberProviders(payment.entityId, payment.currency)
      : Promise.resolve([payment.provider]),
    memberPayLinkPortrait(payment.memberUserId),
    payment.provider === 'money_transfer'
      ? clubMoneyTransferInstructions(payment.entityId)
      : Promise.resolve(null),
  ]);
  const closed = payment.status === 'pending' && !(await memberOnlinePaymentStillDue(payment.id));
  return NextResponse.json({
    id: payment.id,
    status: closed ? 'closed' : payment.status,
    amountEur: payment.amountEur,
    currency: payment.currency,
    description: payment.description,
    entityName: payment.entityName,
    memberName: payment.memberName,
    memberPhotoUrl,
    provider: payment.provider,
    allowChoice: payment.allowChoice,
    providers,
    language,
    logoUrl: branding.logoUrl,
    bannerUrl: branding.bannerUrl,
    clubBeneficiaryName: transfer?.beneficiaryName || payment.entityName,
    clubIban: transfer?.iban || '',
    clubBankDetails: transfer?.bankDetails || '',
  });
}
