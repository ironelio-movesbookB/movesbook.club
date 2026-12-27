import { prisma } from '@/lib/prisma';
import { hashPassword } from '@/lib/auth';
import {
  parseClubDescriptionMeta,
  type ClubDescriptionMeta,
} from '@/lib/club/clubSidebarLabel';
import { findPublicOrg, publicOrgCard } from '@/lib/club/publicOrg';
import {
  emptyClubScoped,
  emptyOwnerProfile,
  mergeClubScoped,
  normalizeContacts,
} from '@/lib/club/memberProfileDefaults';
import { roleValueForMemberArchiveStatus } from '@/lib/club/memberArchiveStatus';
import { incrementMembersAddedLifetime } from '@/lib/club/clubMembersAddedCounter';
import { assertMemberSlotAvailable } from '@/lib/club/assertMemberSlotAvailable';
import { PAYMENT_TYPE_OPTIONS, sanitizeDefaultPaymentMethods } from '@/lib/procedures/payModes';
import {
  normalizeMemberAutofillSettings,
  type MemberAutofillDocKey,
  type MemberAutofillSettings,
} from '@/lib/club/memberAutofill.shared';

export {
  MEMBER_AUTOFILL_DOC_KEYS,
  MEMBER_AUTOFILL_DOC_LABELS,
  defaultMemberAutofillSettings,
  normalizeMemberAutofillSettings,
  memberAutofillPublicPath,
  type MemberAutofillDocKey,
  type MemberAutofillDocSetting,
  type MemberAutofillSettings,
} from '@/lib/club/memberAutofill.shared';

export function getMemberAutofillSettingsFromDescription(
  description: string | null | undefined,
): MemberAutofillSettings {
  const meta = parseClubDescriptionMeta(description) as ClubDescriptionMeta & {
    memberAutofill?: unknown;
  };
  return normalizeMemberAutofillSettings(meta.memberAutofill);
}

export function mergeMemberAutofillSettingsForSave(
  existingDescription: string | null | undefined,
  settings: MemberAutofillSettings,
): string {
  const prev = parseClubDescriptionMeta(existingDescription);
  const meta = {
    ...prev,
    createdViaForm: prev.createdViaForm ?? true,
    memberAutofill: normalizeMemberAutofillSettings(settings),
  };
  return JSON.stringify(meta);
}

export async function loadMemberAutofillForOrg(orgId: string) {
  const org = await findPublicOrg(orgId);
  if (!org) return null;
  const settings = getMemberAutofillSettingsFromDescription(org.description);
  return {
    org: publicOrgCard(org),
    settings,
    paymentOptions: PAYMENT_TYPE_OPTIONS.map((p) => ({ value: p.value, label: p.label })),
    clubDefaultPayments: sanitizeDefaultPaymentMethods(
      parseClubDescriptionMeta(org.description).defaultPaymentMethods,
    ),
  };
}

export async function saveMemberAutofillSettings(opts: {
  orgId: string;
  adminUserId: string;
  settings: MemberAutofillSettings;
}) {
  const club = await prisma.club.findFirst({
    where: { id: opts.orgId, adminId: opts.adminUserId },
    select: { id: true, description: true },
  });
  if (club) {
    await prisma.club.update({
      where: { id: club.id },
      data: {
        description: mergeMemberAutofillSettingsForSave(club.description, opts.settings),
      },
    });
    return { kind: 'club' as const, id: club.id };
  }
  const team = await prisma.team.findFirst({
    where: { id: opts.orgId, adminId: opts.adminUserId },
    select: { id: true, description: true },
  });
  if (!team) return null;
  await prisma.team.update({
    where: { id: team.id },
    data: {
      description: mergeMemberAutofillSettingsForSave(team.description, opts.settings),
    },
  });
  return { kind: 'team' as const, id: team.id };
}

export type MemberAutofillSubmitInput = {
  orgId: string;
  username: string;
  email: string;
  password: string;
  firstName: string;
  surname: string;
  gender: string;
  nationality: string;
  phonePrefix: string;
  phoneNumber: string;
  privacyDataTreatments: boolean;
  privacyThirdParty: boolean;
  paymentMethods: string[];
  documents?: Partial<Record<MemberAutofillDocKey, string | { front?: string; back?: string }>>;
};

function clean(s: unknown, max = 191): string {
  return String(s ?? '').trim().slice(0, max);
}

export async function submitMemberAutofill(
  input: MemberAutofillSubmitInput,
): Promise<{ ok: true; userId: string; memberId: string } | { ok: false; error: string; status: number }> {
  const org = await findPublicOrg(input.orgId);
  if (!org) return { ok: false, error: 'Club or team not found', status: 404 };

  const settings = getMemberAutofillSettingsFromDescription(org.description);
  if (!settings.enabled) {
    return { ok: false, error: 'Autofill profile is disabled for this club/team', status: 403 };
  }

  const username = clean(input.username, 64).toLowerCase();
  const email = clean(input.email, 191).toLowerCase();
  const password = String(input.password || '');
  const firstName = clean(input.firstName);
  const surname = clean(input.surname);
  const gender = clean(input.gender, 32);
  const nationality = clean(input.nationality, 64);
  const phonePrefix = clean(input.phonePrefix, 16);
  const phoneNumber = clean(input.phoneNumber, 32);

  if (!username || !email || !password || !firstName || !surname || !gender || !nationality) {
    return { ok: false, error: 'Please fill all mandatory personal fields', status: 400 };
  }
  if (!phonePrefix || !phoneNumber) {
    return { ok: false, error: 'Phone is mandatory', status: 400 };
  }
  if (!input.privacyDataTreatments) {
    return { ok: false, error: 'Privacy authorization is mandatory', status: 400 };
  }
  const paymentMethods = sanitizeDefaultPaymentMethods(input.paymentMethods).slice(0, 5);
  if (paymentMethods.length === 0) {
    return { ok: false, error: 'Select at least one payment type', status: 400 };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters', status: 400 };
  }

  if (settings.enableDocuments) {
    for (const doc of settings.documents) {
      if (!doc.enabled || !doc.mandatory) continue;
      const val = input.documents?.[doc.key];
      const ok =
        typeof val === 'string'
          ? Boolean(val.trim())
          : Boolean(val && (val.front || val.back));
      if (!ok) {
        return {
          ok: false,
          error: `Mandatory document missing: ${doc.label}`,
          status: 400,
        };
      }
    }
  }

  const existingUsername = await prisma.user.findUnique({
    where: { username },
    select: { id: true },
  });
  if (existingUsername) {
    return { ok: false, error: 'Username is already taken on Movesbook', status: 409 };
  }
  const existingEmail = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (existingEmail) {
    return { ok: false, error: 'Email is already registered on Movesbook', status: 409 };
  }

  const slot = await assertMemberSlotAvailable({
    adminUserId: org.ownerId,
    kind: org.kind,
    entityId: org.id,
  });
  if (!slot.ok) {
    return { ok: false, error: slot.error, status: slot.status };
  }

  const hashed = await hashPassword(password);
  const displayName = `${firstName} ${surname}`.trim();
  const photo =
    typeof input.documents?.photograph === 'string' ? input.documents.photograph.trim() : '';

  const user = await prisma.user.create({
    data: {
      username,
      email,
      password: hashed,
      name: displayName,
      firstName,
      surname,
      gender,
      country: nationality,
      userType: 'ATHLETE',
      image: photo || null,
    },
  });

  const idDoc =
    typeof input.documents?.identityDocument === 'object'
      ? input.documents.identityDocument
      : {};
  const residence =
    typeof input.documents?.residencePermit === 'object'
      ? input.documents.residencePermit
      : typeof input.documents?.residencePermit === 'string'
        ? { front: input.documents.residencePermit }
        : {};
  const medicalValid =
    typeof input.documents?.medicalValid === 'string' ? input.documents.medicalValid : '';
  const medicalCompetitive =
    typeof input.documents?.medicalCompetitive === 'string'
      ? input.documents.medicalCompetitive
      : '';

  const owner = emptyOwnerProfile({
    photoUrl: photo || '',
    login: {
      ...emptyOwnerProfile().login,
      username,
      firstName,
      lastName: surname,
      email,
    },
    address: {
      ...emptyOwnerProfile().address,
      country: nationality,
    },
    personal: {
      ...emptyOwnerProfile().personal,
      gender,
    },
    documents: {
      ...emptyOwnerProfile().documents,
      idCard: {
        ...emptyOwnerProfile().documents.idCard,
        frontUrl: String(idDoc.front || ''),
        backUrl: String(idDoc.back || ''),
      },
      residencePermit: {
        ...emptyOwnerProfile().documents.residencePermit,
        frontUrl: String(residence.front || ''),
        backUrl: String(residence.back || ''),
      },
    },
    medical: {
      ...emptyOwnerProfile().medical,
      imageUrl: medicalValid || medicalCompetitive || '',
      pdfUrl: medicalCompetitive.toLowerCase().endsWith('.pdf') ? medicalCompetitive : '',
    },
  });

  const contacts = normalizeContacts({
    phonePrefix,
    phoneNumber,
  });

  await prisma.userProfileExtras.create({
    data: {
      userId: user.id,
      ownerJson: JSON.stringify(owner),
      contactsJson: JSON.stringify(contacts),
      activitiesJson: JSON.stringify({
        notes: '',
        preferredDays: [],
        preferredTime: '',
        freeTimeActivities: [],
      }),
      referencesHtml: '',
      referencesLevel: '1',
    },
  });

  const scoped = mergeClubScoped({
    otherDetails: {
      ...emptyClubScoped().otherDetails,
      privacyDataTreatments: true,
      privacyThirdParty: Boolean(input.privacyThirdParty),
      preferredPaymentMethods: paymentMethods,
    },
    settings: {
      ...emptyClubScoped().settings,
      football: {
        ...emptyClubScoped().settings.football,
        paymentMethod: paymentMethods[0] || '',
      },
    },
  });

  const role = roleValueForMemberArchiveStatus('pending');

  if (org.kind === 'club') {
    const membership = await prisma.clubMember.create({
      data: {
        clubId: org.id,
        memberId: user.id,
        role,
      },
    });
    await prisma.clubMemberProfile.create({
      data: {
        clubMemberId: membership.id,
        profileJson: JSON.stringify(scoped),
      },
    });
    try {
      await incrementMembersAddedLifetime(prisma, { kind: 'club', id: org.id });
    } catch {
      /* membership already created — do not fail submit on counter */
    }
  } else {
    const membership = await prisma.teamMember.create({
      data: {
        teamId: org.id,
        athleteId: user.id,
        role,
      },
    });
    await prisma.teamMemberProfile.create({
      data: {
        teamMemberId: membership.id,
        profileJson: JSON.stringify(scoped),
      },
    });
    try {
      await incrementMembersAddedLifetime(prisma, { kind: 'team', id: org.id });
    } catch {
      /* membership already created — do not fail submit on counter */
    }
  }

  return { ok: true, userId: user.id, memberId: user.id };
}
