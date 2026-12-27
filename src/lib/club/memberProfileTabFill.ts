import type { MemberProfileBundle } from '@/lib/club/memberProfileTypes';
import type { ProfileTabId } from '@/components/club/memberProfile/ClubMemberProfileEditor';
import { isMemberUnderage } from '@/lib/club/memberProfileDefaults';

function hasText(v: unknown): boolean {
  return String(v ?? '').trim().length > 0;
}

/** Green/red circle: section has at least one meaningful filled field. */
export function isMemberProfileTabFilled(
  tabId: ProfileTabId,
  data: MemberProfileBundle | null,
): boolean {
  if (!data) return false;
  const o = data.owner;
  const c = data.contacts;
  const a = data.activities;
  const club = data.club;

  switch (tabId) {
    case 'owner-profile':
      return Boolean(
        hasText(o.login.firstName) ||
          hasText(o.login.lastName) ||
          hasText(o.login.email) ||
          hasText(o.personal.gender) ||
          hasText(o.address.country) ||
          hasText(o.photoUrl) ||
          hasText(data.user.firstName) ||
          hasText(data.user.surname),
      );
    case 'contacts':
      return Boolean(
        hasText(c.alternateEmail) ||
          hasText(c.phoneNumber) ||
          hasText(c.myWebsite.url) ||
          hasText(c.whatsapp.url) ||
          hasText(c.instagram.url) ||
          hasText(c.aboutMe) ||
          c.socialSites.some((s) => hasText(s.url)),
      );
    case 'activities':
      return Boolean(
        (Array.isArray(a.freeTimeActivities) && a.freeTimeActivities.length > 0) ||
          (Array.isArray(a.preferredDays) && a.preferredDays.length > 0) ||
          hasText(a.notes),
      );
    case 'references':
      return hasText(data.referencesHtml);
    case 'parents': {
      const dob = o.personal.dateOfBirth || data.user.birthdate || '';
      if (!isMemberUnderage(dob)) return true;
      return Boolean(
        hasText(club.parents.parent1.name) || hasText(club.parents.parent1.surname),
      );
    }
    case 'other-details':
      return Boolean(
        club.otherDetails.privacyDataTreatments ||
          club.otherDetails.privacyThirdParty ||
          hasText(club.otherDetails.membershipFrom) ||
          (Array.isArray(club.otherDetails.preferredPaymentMethods) &&
            club.otherDetails.preferredPaymentMethods.length > 0),
      );
    case 'settings':
      return Boolean(
        hasText(club.settings.football.paymentMethod) ||
          hasText(club.settings.football.membershipNumber) ||
          hasText(club.settings.sport),
      );
    case 'pay-for':
      return (club.payForMemberIds?.length || 0) > 0;
    case 'messages-staff':
      return (data.staffNotes?.length || 0) > 0;
    case 'notes-coach':
      return (data.coachNotes?.length || 0) > 0;
    default:
      return false;
  }
}
