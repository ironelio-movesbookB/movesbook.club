import { fetchProcedureCustomerOptions } from './clubMembers';
import { fetchClubOperatorOptions } from './clubOperators';
import { listCompanies } from '@/lib/club/archives/clubArchiveService';
import type { ClubAuthContext } from './types';
import { MEMBER_CREDIT_TYPOLOGY_OPTIONS } from './validators/memberCredit';
import { getCountryLanguageIdForUserIds } from '@/lib/accessOutcomeMessages';
import { prisma } from '@/lib/prisma';
import { parseClubDescriptionMeta } from '@/lib/club/clubSidebarLabel';

const RECEIPT_LANGUAGE_BY_COUNTRY_ID: Record<number, string> = {
  1: 'en',
  2: 'fr',
  3: 'de',
  4: 'it',
  5: 'es',
  6: 'pt',
  7: 'ru',
  8: 'hi',
  9: 'zh',
  10: 'ar',
  11: 'ja',
  12: 'id',
};

export type MemberCreditFormOptions = {
  clubName: string;
  clubAddress: string;
  clubCity: string;
  clubVatNumber: string;
  receiptLanguage: string;
  members: { id: string; name: string; image?: string | null }[];
  operators: { id: string; name: string }[];
  companies: { id: string; name: string }[];
  typologies: { value: string; label: string }[];
  currentOperatorId: string | null;
};

export async function fetchMemberCreditFormOptions(
  ctx: ClubAuthContext,
  recordId?: string | null,
): Promise<MemberCreditFormOptions> {
  const [members, operators, companies, clubProfile, recipientRecord] = await Promise.all([
    fetchProcedureCustomerOptions(ctx.club.id),
    fetchClubOperatorOptions(ctx.club.id),
    listCompanies(ctx),
    prisma.club.findUnique({
      where: { id: ctx.club.id },
      select: { description: true, location: true },
    }),
    recordId
      ? prisma.procedureRecord.findFirst({
          where: {
            id: recordId,
            clubId: ctx.club.id,
            procedureType: { code: 'member_credit' },
            status: 'ACTIVE',
          },
          select: { memberId: true },
        })
      : Promise.resolve(null),
  ]);
  const countryLanguageId = recipientRecord
    ? await getCountryLanguageIdForUserIds([recipientRecord.memberId])
    : null;
  const profile = parseClubDescriptionMeta(clubProfile?.description);
  const rawProfile = profile as unknown as Record<string, unknown>;

  return {
    clubName: ctx.club.name,
    clubAddress: String(rawProfile.address ?? '').trim(),
    clubCity: String(rawProfile.location ?? clubProfile?.location ?? '').trim(),
    clubVatNumber: String(
      rawProfile.vatNumber ?? rawProfile.vat_number ?? rawProfile.fiscalCode ?? '',
    ).trim(),
    receiptLanguage: RECEIPT_LANGUAGE_BY_COUNTRY_ID[countryLanguageId ?? 1] ?? 'en',
    members,
    operators,
    companies,
    typologies: MEMBER_CREDIT_TYPOLOGY_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
    currentOperatorId: ctx.userId,
  };
}
