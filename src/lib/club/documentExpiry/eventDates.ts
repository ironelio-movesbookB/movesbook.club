import type {
  DocumentExpiryCheckKind,
  DocumentExpiryEventType,
} from '@/lib/club/documentExpiry/types';

function parseIsoDate(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  // Accept YYYY-MM-DD or DD/MM/YYYY
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) {
    const dd = m[1].padStart(2, '0');
    const mm = m[2].padStart(2, '0');
    return `${m[3]}-${mm}-${dd}`;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/** Recurring MM-DD / day-month → next occurrence ISO within a year window. */
function nextOrNearestRecurring(mmdd: string, fromIso: string, toIso: string): string | null {
  const cleaned = String(mmdd || '')
    .trim()
    .replace(/[.]/g, '-');
  let month = 0;
  let day = 0;
  const m1 = cleaned.match(/^(\d{1,2})-(\d{1,2})$/);
  const m2 = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m2) {
    month = Number(m2[2]);
    day = Number(m2[3]);
  } else if (m1) {
    month = Number(m1[1]);
    day = Number(m1[2]);
    // If day > 12, assume DD-MM
    if (month > 12 && day <= 12) {
      const t = month;
      month = day;
      day = t;
    }
  } else {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const fromY = Number(fromIso.slice(0, 4));
  const toY = Number(toIso.slice(0, 4));
  const candidates: string[] = [];
  for (let y = fromY - 1; y <= toY + 1; y++) {
    const iso = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const t = Date.parse(iso);
    if (!Number.isNaN(t)) candidates.push(iso);
  }
  const inRange = candidates.filter((c) => c >= fromIso && c <= toIso);
  if (inRange.length) return inRange.sort()[0];
  return null;
}

type ProfileBlob = Record<string, unknown>;

function asObj(v: unknown): ProfileBlob {
  return v && typeof v === 'object' ? (v as ProfileBlob) : {};
}

/**
 * Resolve the event date (ISO YYYY-MM-DD) for a member profile JSON blob.
 * Birthdays / namedays use the calendar window for recurring matches.
 */
export function resolveMemberEventDate(
  eventType: DocumentExpiryEventType,
  profile: unknown,
  opts: { fromIso: string; toIso: string },
): string | null {
  const root = asObj(profile);
  const personal = asObj(root.personal);
  const documents = asObj(root.documents);
  const medical = asObj(root.medical);
  const settings = asObj(root.settings);
  const membership = asObj(settings.membership || root.membership);

  switch (eventType) {
    case 'medical':
      return parseIsoDate(medical.expirationDate || medical.expiry);
    case 'id_card':
      return parseIsoDate(asObj(documents.idCard).expiry);
    case 'passport':
      return parseIsoDate(asObj(documents.passport).expiry);
    case 'membership':
      return parseIsoDate(
        membership.membershipTo || membership.to || membership.expireDate || membership.expiry,
      );
    case 'birthday': {
      const dob =
        parseIsoDate(personal.dateOfBirth) ||
        parseIsoDate(root.dateOfBirth) ||
        parseIsoDate(root.birthdate);
      if (!dob) return null;
      return nextOrNearestRecurring(dob.slice(5), opts.fromIso, opts.toIso);
    }
    case 'nameday': {
      const nd = String(personal.nameDay || root.nameDay || '').trim();
      if (!nd) return null;
      return nextOrNearestRecurring(nd, opts.fromIso, opts.toIso);
    }
    default:
      return null;
  }
}

export function isoDaysFromToday(offset: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function formatDisplayDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso);
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Resolve expiry date for Checkings-documents kinds (includes staff medical & sports card).
 */
export function resolveCheckKindDate(
  kind: DocumentExpiryCheckKind,
  profile: unknown,
  opts: { fromIso: string; toIso: string },
): string | null {
  const root = asObj(profile);
  const documents = asObj(root.documents);
  const medical = asObj(root.medical);
  const settings = asObj(root.settings);
  const otherDetails = asObj(root.otherDetails || asObj(settings).otherDetails);
  const membership = asObj(settings.membership || root.membership || otherDetails);

  switch (kind) {
    case 'medical-members':
    case 'medical-staff':
      return parseIsoDate(medical.expirationDate || medical.expiry);
    case 'id-card':
      return parseIsoDate(asObj(documents.idCard).expiry);
    case 'passport':
      return parseIsoDate(asObj(documents.passport).expiry);
    case 'membership':
      return parseIsoDate(
        membership.membershipTo ||
          membership.to ||
          membership.expireDate ||
          membership.expiry ||
          otherDetails.membershipTo,
      );
    case 'sports-membership': {
      // Prefer federation / sports card badge deadlines, then insurance deadline.
      const badges = Array.isArray(otherDetails.badges) ? otherDetails.badges : [];
      const badgeDates = badges
        .map((b) => parseIsoDate(asObj(b).deadline))
        .filter((d): d is string => Boolean(d));
      const inRange = badgeDates.filter((d) => d >= opts.fromIso && d <= opts.toIso);
      if (inRange.length) return inRange.sort()[0];
      if (badgeDates.length) return badgeDates.sort()[0];
      return parseIsoDate(otherDetails.insuranceDeadline || otherDetails.sportsMembershipExpiry);
    }
    default:
      return null;
  }
}
