'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Calendar, Mail, Search, User } from 'lucide-react';
import {
  StaffCertificationsFields,
  StaffCompanyRoleFields,
  StaffContractSection,
  StaffGroupRoles,
  StaffPersonalFields,
} from '@/components/club/staff/StaffAdminSections';
import { EMPTY_STAFF_DETAILS, type StaffDetails } from '@/lib/club/clubStaffAdmin.constants';
import type { ClubCoachProfileMatch } from '@/lib/club/clubCoach.constants';
import { ALL_COUNTRIES } from '@/constants/countries.constants';
import { SUPPORTED_LANGUAGES } from '@/constants/tools.constants';
import ProfileSportsMultiSelect from '@/components/profile/ProfileSportsMultiSelect';
import ClubAdminInfoFields from '@/components/profile/ClubAdminInfoFields';
import ClubStaffSetPasswordModal from '@/components/club/staff/ClubStaffSetPasswordModal';
import { parseClubAdminInfo } from '@/lib/club/clubAdminInfo';
import type { ClubAdminInfo } from '@/lib/club/clubAdminInfo';
import { resolvePublicImageUrl } from '@/lib/profileImageUrl';
import { clubApiFetch, getAuthHeaders, withSelectedClubId } from '@/lib/club/servicePurchasesClient';
import { useLanguage } from '@/contexts/LanguageContext';
import { translateSportLabel } from '@/lib/sport/sportI18n';
import {
  CLUB_STAFF_PROFILE_CLUB_TABS,
  CLUB_STAFF_ROLES,
  CLUB_STAFF_TYPES,
  CLUB_STAFF_USER_LEVELS,
  MAX_STAFF_EMPLOYMENT_AREAS,
  isClubStaffType,
  notifyClubStaffChanged,
  parseEmploymentAreas,
  type ClubStaffProfile,
  type ClubStaffProfileClubTabId,
  type ClubStaffType,
  type ClubStaffUserLevel,
} from '@/lib/club/clubStaff.constants';

const CKEditorComponent = dynamic(() => import('@/components/news/CKEditor'), {
  ssr: false,
  loading: () => (
    <div className="min-h-[200px] rounded border border-gray-300 bg-white p-4 text-sm text-gray-500">
      Loading editor…
    </div>
  ),
});

type FormState = {
  name: string;
  username: string;
  firstName: string;
  surname: string;
  country: string;
  preferredLanguage: string;
  gender: string;
  birthdate: string;
  email: string;
  password: string;
  confirmPassword: string;
  telegramAccount: string;
  youtubeChannelUrl: string;
  mainSports: string[];
  staffType: ClubStaffType | '';
  roles: string[];
  userLevels: ClubStaffUserLevel[];
  referencesHtml: string;
  referencesLevel: string;
};

const EMPTY_FORM: FormState = {
  name: '',
  username: '',
  firstName: '',
  surname: '',
  country: '',
  preferredLanguage: 'en',
  gender: '',
  birthdate: '',
  email: '',
  password: '',
  confirmPassword: '',
  telegramAccount: '',
  youtubeChannelUrl: '',
  mainSports: [],
  staffType: '',
  roles: [],
  userLevels: [],
  referencesHtml: '',
  referencesLevel: '1',
};

type Props = {
  mode: 'create' | 'edit';
  staffId?: string;
  defaultStaffType?: string;
};

export default function ClubStaffProfileForm({ mode, staffId, defaultStaffType }: Props) {
  const router = useRouter();
  const { t } = useLanguage();
  const [form, setForm] = useState<FormState>({
    ...EMPTY_FORM,
    staffType: isClubStaffType(defaultStaffType ?? '') ? (defaultStaffType as ClubStaffType) : '',
  });
  const [profile, setProfile] = useState<ClubStaffProfile | null>(null);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [adminInfo, setAdminInfo] = useState<ClubAdminInfo>(() =>
    parseClubAdminInfo({ phonePrefix: '+39' }),
  );
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [origin, setOrigin] = useState('');
  const [details, setDetails] = useState<StaffDetails>(EMPTY_STAFF_DETAILS);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<ClubCoachProfileMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const searchSeq = useRef(0);
  /** Top level: personal vs a specific club/team membership. */
  const [topTab, setTopTab] = useState<'personal' | string>(mode === 'create' ? 'current' : 'personal');
  /** Sub-labels under the selected club (scroll targets). */
  const [clubSubTab, setClubSubTab] = useState<ClubStaffProfileClubTabId>('company-role');
  const [clubMemberships, setClubMemberships] = useState<
    { staffId: string; workspaceId: string; workspaceName: string; workspaceKind: 'club' | 'team' }[]
  >([]);
  const [employmentOpen, setEmploymentOpen] = useState(false);
  const [createClubLabel, setCreateClubLabel] = useState('Current club');

  const patchDetails = (patch: Partial<StaffDetails>) => setDetails((prev) => ({ ...prev, ...patch }));

  useEffect(() => {
    try {
      const name = String(localStorage.getItem('selectedClubName') || '').trim();
      if (name) setCreateClubLabel(name);
    } catch {
      /* ignore */
    }
  }, []);

  const activeClub =
    topTab === 'personal'
      ? null
      : clubMemberships.find((m) => m.staffId === topTab) ||
        clubMemberships.find((m) => m.staffId === staffId) ||
        clubMemberships[0] ||
        null;
  const clubLabel = mode === 'create' ? createClubLabel : activeClub?.workspaceName || 'Current club';
  const showPersonal = topTab === 'personal';
  const showClubSections = topTab !== 'personal';

  useEffect(() => {
    const q = query.trim();
    if (mode !== 'create' || q.length < 2) {
      setMatches([]);
      return;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    const timer = setTimeout(() => {
      clubApiFetch<{ items: ClubCoachProfileMatch[] }>(`/api/club/coaches/lookup?q=${encodeURIComponent(q)}`)
        .then(({ items }) => {
          if (seq === searchSeq.current) setMatches(items);
        })
        .catch(() => {
          if (seq === searchSeq.current) setMatches([]);
        })
        .finally(() => {
          if (seq === searchSeq.current) setSearching(false);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [query, mode]);

  /** Email and username are unique per account, so only the personal data is copied. */
  const applyMatch = (match: ClubCoachProfileMatch) => {
    setForm((f) => ({
      ...f,
      firstName: match.firstName || f.firstName,
      surname: match.surname || f.surname,
      birthdate: match.birthDate || f.birthdate,
      country: match.country || f.country,
    }));
    if (match.country) patchDetails({ birthCountry: match.country });
    setQuery('');
    setMatches([]);
  };

  useEffect(() => {
    setOrigin(typeof window !== 'undefined' ? window.location.origin : '');
  }, []);

  useEffect(() => {
    if (!pendingPhoto) {
      setPendingPreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingPhoto);
    setPendingPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingPhoto]);

  const load = useCallback(async () => {
    if (mode !== 'edit' || !staffId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await clubApiFetch<{
        staff: ClubStaffProfile;
        clubMemberships?: {
          staffId: string;
          workspaceId: string;
          workspaceName: string;
          workspaceKind: 'club' | 'team';
        }[];
      }>(`/api/club/staff/${staffId}`);
      const staff = data.staff;
      setProfile(staff);
      const memberships =
        Array.isArray(data.clubMemberships) && data.clubMemberships.length > 0
          ? data.clubMemberships
          : [
              {
                staffId: staff.id,
                workspaceId: '',
                workspaceName: 'Current club',
                workspaceKind: 'club' as const,
              },
            ];
      setClubMemberships(memberships);
      // Open on the current club so Company role / Groups / Contracts / Level settings match Instructors.
      setTopTab(staff.id);
      setClubSubTab('company-role');
      setImagePath(staff.image);
      setForm({
        name: staff.name ?? '',
        username: staff.username ?? '',
        firstName: staff.firstName ?? '',
        surname: staff.surname ?? '',
        country: staff.country ?? '',
        preferredLanguage: staff.preferredLanguage || 'en',
        gender: staff.gender ?? '',
        birthdate: staff.birthdate ?? '',
        email: staff.email ?? '',
        password: '',
        confirmPassword: '',
        telegramAccount: staff.telegramAccount ?? '',
        youtubeChannelUrl: staff.youtubeChannelUrl ?? '',
        mainSports: staff.mainSports ?? [],
        staffType: isClubStaffType(staff.staffType) ? staff.staffType : '',
        roles:
          Array.isArray(staff.employmentAreas) && staff.employmentAreas.length
            ? staff.employmentAreas.slice(0, MAX_STAFF_EMPLOYMENT_AREAS)
            : parseEmploymentAreas(staff.role),
        userLevels: staff.userLevels ?? [],
        referencesHtml: staff.referencesHtml ?? '',
        referencesLevel: staff.referencesLevel || '1',
      });
      setDetails({ ...EMPTY_STAFF_DETAILS, ...(staff.details ?? {}) });
      setAdminInfo(() => {
        const parsed = staff.adminInfo
          ? parseClubAdminInfo(staff.adminInfo)
          : parseClubAdminInfo({ phonePrefix: '+39' });
        const yt = staff.youtubeChannelUrl?.trim() ?? '';
        if (yt && !parsed.youtube.url.trim()) {
          parsed.youtube = { ...parsed.youtube, url: yt };
        }
        if (!parsed.phonePrefix.trim()) {
          parsed.phonePrefix = '+39';
        }
        return parsed;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load staff profile');
    } finally {
      setLoading(false);
    }
  }, [mode, staffId]);

  useEffect(() => {
    void load();
  }, [load]);

  const uploadPhoto = async (id: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    const res = await fetch(withSelectedClubId(`/api/club/staff/${id}/avatar`), {
      method: 'POST',
      headers: { Authorization: (getAuthHeaders() as Record<string, string>).Authorization ?? '' },
      body,
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof payload.error === 'string' ? payload.error : 'Failed to upload photo');
    }
    return typeof payload.path === 'string' ? payload.path : null;
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);

    const name =
      form.name.trim() || [form.firstName, form.surname].filter(Boolean).join(' ').trim();
    if (!name) {
      setError('Display name is required.');
      return;
    }
    if (!form.surname.trim() || !form.firstName.trim()) {
      setError('Surname and name are required.');
      return;
    }
    if (!form.birthdate) {
      setError('Date of birth is required.');
      return;
    }
    if (!details.taxCode.trim()) {
      setError('Tax code is required.');
      return;
    }
    if (details.isMember && !details.memberNumber.trim()) {
      setError('Enter the member number for Set as not member, or click "+ Add no. automatically".');
      return;
    }
    if (!form.staffType) {
      setError('Select a type of staff.');
      return;
    }
    if (form.roles.length === 0) {
      setError('Select at least one employment area.');
      return;
    }
    if (form.roles.length > MAX_STAFF_EMPLOYMENT_AREAS) {
      setError(`Select at most ${MAX_STAFF_EMPLOYMENT_AREAS} employment areas.`);
      return;
    }
    if (mode === 'create') {
      if (!form.username.trim()) {
        setError('Username is required.');
        return;
      }
      if (!form.email.trim()) {
        setError('Email is required.');
        return;
      }
      if (form.password.length < 6) {
        setError('Set a password with Set Password (at least 6 characters).');
        return;
      }
      if (form.password !== form.confirmPassword) {
        setError('Passwords do not match. Use Set Password again.');
        return;
      }
    } else if (form.password) {
      if (form.password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (form.password !== form.confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        name,
        firstName: form.firstName.trim() || null,
        surname: form.surname.trim() || null,
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
        country: form.country.trim() || null,
        gender: form.gender.trim() || null,
        birthdate: form.birthdate.trim() || null,
        preferredLanguage: form.preferredLanguage,
        telegramAccount: form.telegramAccount.trim() || null,
        youtubeChannelUrl: form.youtubeChannelUrl.trim() || null,
        mainSports: form.mainSports,
        staffType: form.staffType,
        role: form.roles,
        userLevels: form.userLevels,
        referencesHtml: form.referencesHtml,
        referencesLevel: form.referencesLevel,
        adminInfo,
        details,
      };

      let savedId = staffId;
      if (mode === 'create') {
        const created = await clubApiFetch<{ staff: ClubStaffProfile }>('/api/club/staff', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        savedId = created.staff.id;
        setProfile(created.staff);
      } else if (staffId) {
        const updated = await clubApiFetch<{ staff: ClubStaffProfile }>(`/api/club/staff/${staffId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setProfile(updated.staff);
        if (updated.staff.details) setDetails({ ...EMPTY_STAFF_DETAILS, ...updated.staff.details });
      }

      if (savedId && pendingPhoto) {
        const path = await uploadPhoto(savedId, pendingPhoto);
        if (path) setImagePath(path);
        setPendingPhoto(null);
      }

      notifyClubStaffChanged();
      setMessage(mode === 'create' ? 'Club staff added successfully.' : 'Club staff profile saved.');
      if (mode === 'create' && savedId) {
        router.push(`/club/staff/${savedId}`);
        return;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save club staff');
    } finally {
      setSaving(false);
    }
  };

  const enteredName = form.name.trim() || [form.firstName, form.surname].filter(Boolean).join(' ');
  const displayName = enteredName || 'New club staff';
  const avatarSrc = pendingPreview || resolvePublicImageUrl(imagePath);
  const typeLabel = form.staffType
    ? CLUB_STAFF_TYPES.find((item) => item.value === form.staffType)?.label
    : 'Club staff';

  const contactPageUrl = useMemo(() => {
    if (!origin) return '';
    if (mode === 'edit' && staffId) {
      return `${origin}/club/staff/${staffId}/contact`;
    }
    return '';
  }, [origin, mode, staffId]);

  const qrImageSrc = contactPageUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(contactPageUrl)}`
    : '';

  const handlePasswordSave = async (payload: { oldPassword: string; newPassword: string }) => {
    if (mode === 'create') {
      setForm((f) => ({
        ...f,
        password: payload.newPassword,
        confirmPassword: payload.newPassword,
      }));
      setMessage('Password set. Click Save profile to create this staff account.');
      return;
    }
    if (!staffId) throw new Error('Staff id is required.');
    await clubApiFetch(`/api/club/staff/${staffId}/password`, {
      method: 'POST',
      body: JSON.stringify({
        oldPassword: payload.oldPassword,
        newPassword: payload.newPassword,
      }),
    });
    setForm((f) => ({ ...f, password: '', confirmPassword: '' }));
    setMessage('Staff login password updated.');
  };

  const toggleLevel = (value: ClubStaffUserLevel) => {
    setForm((prev) => ({
      ...prev,
      userLevels: prev.userLevels.includes(value)
        ? prev.userLevels.filter((item) => item !== value)
        : [...prev.userLevels, value],
    }));
  };

  const toggleEmploymentArea = (area: string) => {
    setForm((prev) => {
      if (prev.roles.includes(area)) {
        return { ...prev, roles: prev.roles.filter((r) => r !== area) };
      }
      if (prev.roles.length >= MAX_STAFF_EMPLOYMENT_AREAS) return prev;
      return { ...prev, roles: [...prev.roles, area] };
    });
  };

  if (loading) {
    return <p className="p-6 text-sm text-gray-500">Loading staff profile…</p>;
  }

  return (
    <div className="mx-auto w-full max-w-6xl p-4 md:p-8">
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <Link href="/club/staff" className="font-medium text-blue-600 hover:text-blue-800">
          ← Back to staff list
        </Link>
        <span className="text-gray-300">|</span>
        <span className="font-medium text-gray-600">
          {mode === 'create' ? 'Add Club Staff' : 'Club Staff Profile'}
        </span>
      </div>

      <div className="mb-6 rounded-lg bg-white p-6 shadow-lg">
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 to-purple-600 text-3xl font-bold text-white">
            {avatarSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
            ) : (
              displayName.charAt(0).toUpperCase()
            )}
          </div>
          <div className="flex-1">
            <h1 className="text-3xl font-bold text-gray-800" translate={enteredName ? 'no' : undefined}>
              {displayName}
            </h1>
            <p className="mt-1 flex items-center gap-2 text-gray-600">
              <Mail className="h-4 w-4" />
              <span translate="no">{form.email || '—'}</span>
            </p>
            <p className="mt-1 flex items-center gap-2 text-gray-600">
              <User className="h-4 w-4" />
              {form.username ? <span translate="no">@{form.username}</span> : <span>@username</span>}
            </p>
            <div className="mt-2">
              <span className="inline-block rounded-full bg-blue-100 px-3 py-1 text-sm font-semibold text-blue-800">
                {typeLabel}
              </span>
            </div>
          </div>
          <div className="text-right">
            <p className="flex items-center gap-2 text-sm text-gray-600">
              <Calendar className="h-4 w-4" />
              Member Since
            </p>
            <p className="font-semibold">
              {profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString() : '—'}
            </p>
          </div>
        </div>
      </div>

      <section className="mb-6 rounded-lg bg-white p-6 shadow-lg">
        <h2 className="mb-1 text-xl font-bold text-gray-800">Club Staff Profile</h2>
        <p className="mb-4 text-sm text-gray-600">
          <strong>Staff Profile</strong> is common to every club (including Employment area). Open a club
          tab for Type of staff, Company role, Groups, Contract, Remunerations (outgoing — also in Cash Out
          / all movements), and Level settings.
        </p>

        {/* Top: Staff Profile + one tab per club/team */}
        <div className="mb-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTopTab('personal')}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold ${
              topTab === 'personal' ? 'bg-gray-800 text-white' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
            }`}
          >
            Staff Profile
          </button>
          {(mode === 'create'
            ? [
                {
                  staffId: 'current',
                  workspaceId: '',
                  workspaceName: createClubLabel,
                  workspaceKind: 'club' as const,
                },
              ]
            : clubMemberships
          ).map((m) => {
            const isActive = topTab === m.staffId;
            return (
              <button
                key={m.staffId}
                type="button"
                onClick={() => {
                  if (mode === 'edit' && m.staffId !== staffId) {
                    try {
                      if (m.workspaceId) {
                        localStorage.setItem('selectedClubId', m.workspaceId);
                        localStorage.setItem('selectedClubName', m.workspaceName);
                      }
                    } catch {
                      /* ignore */
                    }
                    router.push(`/club/staff/${m.staffId}`);
                    return;
                  }
                  setTopTab(m.staffId);
                  setClubSubTab('company-role');
                }}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold ${
                  isActive ? 'bg-sky-700 text-white' : 'bg-sky-100 text-sky-900 hover:bg-sky-200'
                }`}
                translate="no"
              >
                {m.workspaceName}
              </button>
            );
          })}
        </div>

        {/* Club sub-labels — exclusive panels (Remunerations is its own label — long monthly OUT list) */}
        {showClubSections ? (
          <div className="mb-4 flex flex-wrap gap-2 border-b border-sky-100 pb-3">
            {CLUB_STAFF_PROFILE_CLUB_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setClubSubTab(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                  clubSubTab === tab.id ? 'bg-violet-700 text-white' : 'bg-violet-50 text-violet-900 hover:bg-violet-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="mb-4" />
        )}

        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-gray-100 pb-6">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-500 to-purple-600 text-2xl font-bold text-white">
              {avatarSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
              ) : (
                displayName.charAt(0).toUpperCase()
              )}
            </div>
            <label className="cursor-pointer text-sm font-medium text-blue-600 underline underline-offset-2 hover:text-blue-800">
              Change profile photo
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                onChange={(e) => setPendingPhoto(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <div className="ml-auto flex flex-col items-center gap-2">
            <p className="text-xs font-medium text-gray-600">Contact page</p>
            <div className="flex h-[120px] w-[120px] items-center justify-center border border-gray-300 bg-white">
              {qrImageSrc ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrImageSrc} alt="Contact page QR code" width={120} height={120} />
              ) : (
                <span className="px-2 text-center text-[10px] text-gray-400">QR unavailable</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              disabled={saving}
              className="rounded border border-red-900 bg-gradient-to-b from-red-500 to-red-700 px-4 py-1.5 text-sm font-semibold text-white shadow hover:from-red-600 hover:to-red-800 disabled:opacity-60"
            >
              Set Password
            </button>
            {mode === 'create' && form.password ? (
              <p className="text-[11px] text-green-700">Password ready to save</p>
            ) : null}
          </div>
        </div>

        <form onSubmit={save} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {mode === 'create' ? (
            <div className="md:col-span-2">
              <h3 className="text-sm font-bold text-slate-800">Do you want to duplicate an existing profile?</h3>
              <div className="relative mt-2 max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault();
                  }}
                  placeholder="Search member…"
                  className="w-full rounded-md border border-gray-300 py-2 pl-9 pr-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                />
                {query.trim().length >= 2 ? (
                  <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg">
                    {searching && matches.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-gray-500">Searching…</p>
                    ) : matches.length === 0 ? (
                      <p className="px-3 py-2 text-xs text-gray-500">No members or staff match.</p>
                    ) : (
                      matches.map((m) => (
                        <button
                          key={m.userId}
                          type="button"
                          onClick={() => applyMatch(m)}
                          className="block w-full px-3 py-2 text-left text-sm hover:bg-blue-50"
                        >
                          <span className="font-medium text-gray-900" translate="no">
                            {[m.surname, m.firstName].filter(Boolean).join(' ') || m.username}
                          </span>
                          <span className="ml-2 text-xs text-gray-500">
                            <span translate="no">@{m.username}</span> · <span>{m.relation}</span>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                ) : null}
              </div>
              <h3 className="mt-5 text-sm font-bold text-slate-800">or enter the data manually</h3>
            </div>
          ) : null}
          {showPersonal ? (
          <>
          <Field label="Display name" htmlFor="staff-name">
            <input
              id="staff-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className={inputClass}
            />
          </Field>
          <Field label="Username" htmlFor="staff-username">
            <input
              id="staff-username"
              type="text"
              value={form.username}
              readOnly={mode === 'edit'}
              onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
              className={mode === 'edit' ? readOnlyClass : inputClass}
            />
          </Field>
          <Field label="Name" htmlFor="staff-first" required>
            <input
              id="staff-first"
              type="text"
              value={form.firstName}
              onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
              className={inputClass}
            />
          </Field>
          <Field label="Surname" htmlFor="staff-surname" required>
            <input
              id="staff-surname"
              type="text"
              value={form.surname}
              onChange={(e) => setForm((f) => ({ ...f, surname: e.target.value }))}
              className={inputClass}
            />
          </Field>
          <Field label="Country" htmlFor="staff-country">
            <select
              id="staff-country"
              value={form.country}
              onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
              className={inputClass}
            >
              <option value="">— Select country —</option>
              {ALL_COUNTRIES.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Preferred language" htmlFor="staff-lang">
            <select
              id="staff-lang"
              value={form.preferredLanguage}
              onChange={(e) => setForm((f) => ({ ...f, preferredLanguage: e.target.value }))}
              className={inputClass}
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code} translate="no">
                  {lang.name} ({lang.code.toUpperCase()})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gender" htmlFor="staff-gender">
            <select
              id="staff-gender"
              value={form.gender}
              onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
              className={inputClass}
            >
              <option value="">— Select —</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Other">Other</option>
            </select>
          </Field>
          <Field label="Date of birth" htmlFor="staff-birthdate" required>
            <input
              id="staff-birthdate"
              type="date"
              value={form.birthdate}
              onChange={(e) => setForm((f) => ({ ...f, birthdate: e.target.value }))}
              className={inputClass}
            />
          </Field>
          <div className="md:col-span-2">
            <Field label="Email" htmlFor="staff-email">
              <input
                id="staff-email"
                type="email"
                value={form.email}
                readOnly={mode === 'edit'}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className={mode === 'edit' ? readOnlyClass : inputClass}
              />
            </Field>
          </div>
          <StaffPersonalFields
            value={details}
            onChange={patchDetails}
            phone={adminInfo.phoneNumber}
            onPhoneChange={(phoneNumber) => setAdminInfo((prev) => ({ ...prev, phoneNumber }))}
            disabled={saving}
          />
          <Field label="Telegram account" htmlFor="staff-telegram">
            <input
              id="staff-telegram"
              type="text"
              value={form.telegramAccount}
              onChange={(e) => setForm((f) => ({ ...f, telegramAccount: e.target.value }))}
              placeholder="@username"
              translate="no"
              className={inputClass}
            />
          </Field>
          <Field label="YouTube channel" htmlFor="staff-youtube">
            <input
              id="staff-youtube"
              type="url"
              value={form.youtubeChannelUrl}
              onChange={(e) => setForm((f) => ({ ...f, youtubeChannelUrl: e.target.value }))}
              placeholder="https://youtube.com/@channel"
              translate="no"
              className={inputClass}
            />
          </Field>
          <Field label="Account type" htmlFor="staff-account-type">
            <input
              id="staff-account-type"
              type="text"
              value={translateSportLabel(t, 'Club staff')}
              readOnly
              className={readOnlyClass}
            />
          </Field>
          <Field label="Member since" htmlFor="staff-since">
            <input
              id="staff-since"
              type="text"
              value={profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString() : '—'}
              readOnly
              className={readOnlyClass}
            />
          </Field>
          <div className="md:col-span-2 relative">
            <p className="mb-1 text-sm font-medium text-gray-700">
              Employment area <span>*</span>
              <span className="ml-2 text-xs font-normal text-gray-500">
                Person-level · multicheck · max {MAX_STAFF_EMPLOYMENT_AREAS} · not club-specific
              </span>
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEmploymentOpen((v) => !v)}
              className={`${inputClass} flex items-center justify-between text-left`}
            >
              <span className={form.roles.length ? 'text-gray-900' : 'text-gray-400'} translate="no">
                {form.roles.length ? form.roles.join(', ') : '— Select (max 4) —'}
              </span>
              <span className="text-gray-500">▾</span>
            </button>
            {employmentOpen ? (
              <div className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-300 bg-white p-2 shadow-lg">
                {CLUB_STAFF_ROLES.map((role) => {
                  const checked = form.roles.includes(role);
                  const blocked = !checked && form.roles.length >= MAX_STAFF_EMPLOYMENT_AREAS;
                  return (
                    <label
                      key={role}
                      className={`flex items-center gap-2 rounded px-2 py-1.5 text-sm ${
                        blocked
                          ? 'cursor-not-allowed text-gray-400'
                          : 'cursor-pointer text-gray-800 hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving || blocked}
                        onChange={() => toggleEmploymentArea(role)}
                        className="rounded border-gray-400"
                      />
                      {role}
                    </label>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setEmploymentOpen(false)}
                  className="mt-1 w-full rounded bg-gray-100 px-2 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-200"
                >
                  Done
                </button>
              </div>
            ) : null}
          </div>
          <div className="md:col-span-2">
            <label htmlFor="staff-sports" className="mb-1 block text-sm font-medium text-gray-700">
              Main sports
            </label>
            <ProfileSportsMultiSelect
              id="staff-sports"
              value={form.mainSports}
              onChange={(mainSports) => setForm((f) => ({ ...f, mainSports }))}
              disabled={saving}
            />
          </div>

              <div className="md:col-span-2">
                <div className="mb-2 border border-[#c9bd7a] bg-[#efe7b3] px-4 py-2 text-sm font-semibold text-gray-900">
                  References of the staff
                </div>
                <div className="border border-gray-300 bg-white p-3">
                  <CKEditorComponent
                    value={form.referencesHtml}
                    onChange={(html) => setForm((f) => ({ ...f, referencesHtml: html }))}
                    minHeightPx={220}
                    placeholder=""
                  />
                  <div className="mt-3 grid max-w-md grid-cols-[160px_1fr] items-center gap-2 text-sm">
                    <label className="text-gray-800">References level</label>
                    <select
                      value={form.referencesLevel}
                      onChange={(e) => setForm((f) => ({ ...f, referencesLevel: e.target.value }))}
                      className="w-24 rounded border border-gray-400 bg-gray-100 px-2 py-1.5"
                    >
                      {['1', '2', '3', '4', '5', '6'].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="md:col-span-2">
                <ClubAdminInfoFields
                  value={adminInfo}
                  onChange={setAdminInfo}
                  disabled={saving}
                  title="Club Staff Information"
                  showVisibilityCheckboxes={false}
                />
              </div>

              <StaffCertificationsFields value={details} onChange={patchDetails} disabled={saving} />
          </>
          ) : null}

          {showClubSections && clubSubTab === 'company-role' ? (
            <div className="md:col-span-2 space-y-4">
              <Field label="Type of staff" htmlFor="staff-type" required>
                <select
                  id="staff-type"
                  value={form.staffType}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, staffType: e.target.value as ClubStaffType | '' }))
                  }
                  className={inputClass}
                  required
                >
                  <option value="">— Select —</option>
                  {CLUB_STAFF_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </Field>
              <StaffCompanyRoleFields value={details} onChange={patchDetails} disabled={saving} />
            </div>
          ) : null}

          {showClubSections && clubSubTab === 'groups' ? (
            <div className="md:col-span-2">
              <StaffGroupRoles staffId={mode === 'edit' ? staffId : undefined} disabled={saving} />
            </div>
          ) : null}

          {showClubSections && clubSubTab === 'contract' ? (
            <div className="md:col-span-2">
              <StaffContractSection
                mode="contract"
                value={details}
                onChange={patchDetails}
                staffId={mode === 'edit' ? staffId : undefined}
                disabled={saving}
              />
            </div>
          ) : null}

          {showClubSections && clubSubTab === 'remunerations' ? (
            <div className="md:col-span-2">
              <StaffContractSection
                mode="remunerations"
                value={details}
                onChange={patchDetails}
                staffId={mode === 'edit' ? staffId : undefined}
                disabled={saving}
              />
            </div>
          ) : null}

          {showClubSections && clubSubTab === 'level-settings' ? (
            <div className="md:col-span-2">
              <p className="mb-2 text-sm font-semibold text-sky-800">User level</p>
              <p className="mb-3 text-xs text-gray-500">
                Permissions for this employee in {clubLabel} only. They can differ in another club.
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {CLUB_STAFF_USER_LEVELS.map((level) => (
                  <label key={level.value} className="flex items-center gap-2 text-sm text-gray-800">
                    <input
                      type="checkbox"
                      checked={form.userLevels.includes(level.value)}
                      onChange={() => toggleLevel(level.value)}
                      className="rounded border-gray-400"
                    />
                    {level.label}
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {(error || message) && (
            <div className="md:col-span-2">
              {error ? <p className="text-sm text-red-600">{error}</p> : null}
              {message ? <p className="text-sm text-green-700">{message}</p> : null}
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-3 md:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save profile'}
            </button>
            <Link href="/club/staff" className="text-sm text-gray-600 hover:text-gray-900">
              Cancel
            </Link>
          </div>
        </form>
      </section>

      <ClubStaffSetPasswordModal
        isOpen={passwordModalOpen}
        mode={mode}
        onClose={() => setPasswordModalOpen(false)}
        onSave={handlePasswordSave}
      />
    </div>
  );
}

const inputClass =
  'w-full rounded-lg border border-gray-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500';
const readOnlyClass =
  'w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-gray-500';

function Field({
  label,
  htmlFor,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium text-gray-700">
        {label}
        {required ? <span> *</span> : null}
      </label>
      {children}
    </div>
  );
}
