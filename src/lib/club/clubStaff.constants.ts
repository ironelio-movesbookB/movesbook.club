import type { ClubAdminInfo } from '@/lib/club/clubAdminInfo';
import type { StaffDetails } from '@/lib/club/clubStaffAdmin.constants';

export const CLUB_STAFF_CHANGED_EVENT = 'club-staff-changed';

export const CLUB_STAFF_TYPES = [
  { value: 'coadmin', label: 'Coadmin' },
  { value: 'management_team', label: 'Management team' },
  { value: 'sector_manager', label: 'Sector Manager' },
  { value: 'collaborator', label: 'Collaborator' },
  { value: 'operator', label: 'Operator' },
] as const;

export type ClubStaffType = (typeof CLUB_STAFF_TYPES)[number]['value'];

/** `users_new.userType` values written for club staff accounts. */
export const CLUB_STAFF_DB_USER_TYPES = [
  'CLUB_COADMIN',
  'CLUB_OPERATOR',
  'CLUB_COLLABORATOR',
] as const;

export type ClubStaffDbUserType = (typeof CLUB_STAFF_DB_USER_TYPES)[number];

const STAFF_TYPE_TO_USER_TYPE: Record<ClubStaffType, ClubStaffDbUserType> = {
  coadmin: 'CLUB_COADMIN',
  management_team: 'CLUB_COADMIN',
  sector_manager: 'CLUB_OPERATOR',
  collaborator: 'CLUB_COLLABORATOR',
  operator: 'CLUB_OPERATOR',
};

/** Max employment areas selectable on a club staff profile. */
export const MAX_STAFF_EMPLOYMENT_AREAS = 4;

export function userTypeForClubStaffType(staffType: ClubStaffType): ClubStaffDbUserType {
  return STAFF_TYPE_TO_USER_TYPE[staffType];
}

export function isClubStaffDbUserType(value: string): value is ClubStaffDbUserType {
  return (CLUB_STAFF_DB_USER_TYPES as readonly string[]).includes(value);
}

export const CLUB_STAFF_ROLES = [
  'Receptionist',
  'Instructor',
  'Personal trainer',
  'Director',
  'Management',
  'Sector Manager',
  'Cleaner',
  'Maintenance worker',
  'Sales',
  'Accounting',
  'Parking attendant',
  'Customers Care',
] as const;

export type ClubStaffRole = (typeof CLUB_STAFF_ROLES)[number];

export const CLUB_STAFF_USER_LEVELS = [
  { value: 'management', label: 'Management Functions' },
  { value: 'payment', label: 'Payment functions' },
  { value: 'reading_payments_stats', label: 'Reading payments & stats' },
  { value: 'training', label: 'Training Functions' },
  { value: 'social', label: 'Social Functions' },
  { value: 'settings', label: 'Settings Functions' },
  { value: 'passwords', label: 'Passwords' },
] as const;

export type ClubStaffUserLevel = (typeof CLUB_STAFF_USER_LEVELS)[number]['value'];

/**
 * Staff archive tab order (left → right):
 * Instructors · List of the Staff · Board · Personal Trainers & Coaches ·
 * Customer Care · Company roles · Contracts · Groups & roles (last).
 * Old `tab=coaches` links open Personal Trainers & Coaches.
 */
export const CLUB_STAFF_TABS = [
  { id: 'instructors', label: 'Instructors', role: 'Instructor' },
  { id: 'all', label: 'List of the Staff' },
  { id: 'board-members', label: 'Board members' },
  { id: 'personal-trainers', label: 'Personal Trainers & Coaches', role: 'Personal trainer' },
  { id: 'customer-care', label: 'Customer Care', role: 'Customers Care' },
  { id: 'company-roles', label: 'Company roles' },
  { id: 'contracts', label: 'Contracts & Remunerations' },
  { id: 'groups-roles', label: 'Groups & roles' },
] as const;

export type ClubStaffTabId = (typeof CLUB_STAFF_TABS)[number]['id'];

export function resolveClubStaffTab(requested: string | null | undefined): ClubStaffTabId {
  if (requested === 'coaches') return 'personal-trainers';
  return CLUB_STAFF_TABS.find((entry) => entry.id === requested)?.id ?? 'all';
}

/** Club/team memberships where this person is staff (for List of the Staff). */
export type ClubStaffWorkspaceRef = {
  staffId: string;
  workspaceId: string;
  workspaceName: string;
  workspaceKind: 'club' | 'team';
};

export type ClubOwnedWorkspace = {
  id: string;
  name: string;
  kind: 'club' | 'team';
  /** Club `location` (teams have no locality field). */
  location?: string;
};

export type ClubStaffListItem = {
  id: string;
  userId: string;
  username: string;
  email: string;
  name: string;
  image: string | null;
  staffType: 'club_admin' | 'team_admin' | ClubStaffType;
  staffTypeLabel: string;
  /** Raw employment areas (JSON or legacy string) — prefer `employmentAreas` for display. */
  role: string;
  /** Up to 4 employment areas (person-level on List of the Staff; per-membership on other tabs). */
  employmentAreas?: string[];
  /** Clubs/teams where this employee is staff (List of the Staff only). */
  workspaces?: ClubStaffWorkspaceRef[];
  /** Set on specialized-tab rows (one row per club/team membership). */
  workspaceId?: string;
  workspaceName?: string;
  workspaceKind?: 'club' | 'team';
  /** Club location / locality for Operator Name subtitle. */
  workspaceLocation?: string;
  /** Staff address locality (from Company role / personal details). */
  locality?: string;
  operativeLevel: string;
  userLevels: ClubStaffUserLevel[];
  isClubAdmin: boolean;
  companyRole: string;
  boardMember: boolean;
  /** Board members appear in List of the Staff only when this is true. */
  putInStaffList: boolean;
  volunteer: boolean;
  memberNumber: string;
  /** Synthetic coach rows. */
  isCoach?: boolean;
  /** Groups & roles tab extras. */
  groupNames?: string[];
  /** Contracts & Remunerations tab extras. */
  hireDate?: string;
  contractExpiry?: string;
  remunerationCount?: number;
};

export type ClubStaffProfile = ClubStaffListItem & {
  firstName: string | null;
  surname: string | null;
  country: string | null;
  gender: string | null;
  birthdate: string | null;
  telegramAccount: string | null;
  youtubeChannelUrl: string | null;
  preferredLanguage: string;
  mainSports: string[];
  referencesHtml: string;
  referencesLevel: string;
  createdAt: string;
  adminInfo: ClubAdminInfo;
  details: StaffDetails;
};

export function isClubStaffType(value: string): value is ClubStaffType {
  return CLUB_STAFF_TYPES.some((item) => item.value === value);
}

export function isClubStaffRole(value: string): value is ClubStaffRole {
  return (CLUB_STAFF_ROLES as readonly string[]).includes(value);
}

export function isClubStaffUserLevel(value: string): value is ClubStaffUserLevel {
  return CLUB_STAFF_USER_LEVELS.some((item) => item.value === value);
}

/** Employment areas stored as JSON array in `role`, or a legacy single string. */
export function parseEmploymentAreas(raw: string | null | undefined): ClubStaffRole[] {
  const text = String(raw ?? '').trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map((v) => String(v ?? '').trim())
        .filter((v): v is ClubStaffRole => isClubStaffRole(v))
        .slice(0, MAX_STAFF_EMPLOYMENT_AREAS);
    } catch {
      return [];
    }
  }
  return isClubStaffRole(text) ? [text] : [];
}

export function encodeEmploymentAreas(areas: string[]): string {
  const unique: ClubStaffRole[] = [];
  for (const value of areas) {
    const key = String(value ?? '').trim();
    if (!isClubStaffRole(key) || unique.includes(key)) continue;
    unique.push(key);
    if (unique.length >= MAX_STAFF_EMPLOYMENT_AREAS) break;
  }
  return JSON.stringify(unique);
}

export function formatEmploymentAreas(raw: string | null | undefined): string {
  const areas = parseEmploymentAreas(raw);
  return areas.length ? areas.join(', ') : '—';
}

export function staffHasEmploymentArea(raw: string | null | undefined, area: string): boolean {
  return parseEmploymentAreas(raw).includes(area as ClubStaffRole);
}

export function staffTypeLabel(type: string): string {
  if (type === 'club_admin') return 'Club Admin';
  if (type === 'team_admin') return 'Team Admin';
  const match = CLUB_STAFF_TYPES.find((item) => item.value === type);
  return match?.label ?? type;
}

export function operativeLevelForStaffType(type: string): string {
  if (
    type === 'club_admin' ||
    type === 'team_admin' ||
    type === 'coadmin' ||
    type === 'management_team'
  ) {
    return 'Supervisor';
  }
  return 'Staff user';
}

/** Row text colors from club_staff.staffType / club_staff.role (legacy Operator List). */
export function staffRowTextClass(item: {
  isClubAdmin?: boolean;
  staffType: string;
  role: string;
}): string {
  if (item.isClubAdmin) return 'font-bold text-gray-900';
  // CoAdmins / Management team → dark red (staffType)
  if (item.staffType === 'coadmin' || item.staffType === 'management_team') return 'text-[#8B0000]';
  const areas = parseEmploymentAreas(item.role);
  // Personal Trainers → dark green (role / employment area)
  if (areas.includes('Personal trainer')) return 'text-[#006400]';
  // Instructors → blue (role / employment area)
  if (areas.includes('Instructor')) return 'text-[#0000CD]';
  return 'text-gray-800';
}

/**
 * Club-scoped tabs on the staff profile (current club/team).
 * Remunerations is its own label — the monthly OUT list grows long and must stay
 * separate from the short Contract fields; those rows also feed Cash Out archive.
 */
export const CLUB_STAFF_PROFILE_CLUB_TABS = [
  { id: 'company-role', label: 'Company role' },
  { id: 'groups', label: 'Groups & Roles' },
  { id: 'contract', label: 'Contract' },
  { id: 'remunerations', label: 'Remunerations' },
  { id: 'level-settings', label: 'Level settings' },
] as const;

export type ClubStaffProfileClubTabId = (typeof CLUB_STAFF_PROFILE_CLUB_TABS)[number]['id'];

export function notifyClubStaffChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(CLUB_STAFF_CHANGED_EVENT));
}
