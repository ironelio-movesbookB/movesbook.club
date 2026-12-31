'use client';

import { useState, useMemo, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import Image from 'next/image';
import { Search, ArrowDownAZ, Clock, Plus, Pencil, Eye, EyeOff, Link, User, Settings, PlayCircle, Trash2, X, Tag, ThumbsUp, Share2, List, Music2, Disc3, Heart, Globe, Megaphone, ImagePlus, Library, RotateCcw, type LucideIcon } from 'lucide-react';
import { isClubAccountUserType } from '@/utils/dashboardRouting';
import type { OGPData } from './OGPForm';
import type { NewsTopic } from './NewsTopicBar';
import { ALL_TOPICS, ALL_USER_SECTORS, ALL_SUPER_ADMIN, NEWS_TOPIC_KEYS, NEWS_TOPICS } from './NewsTopicBar';
import { ALL_LANGUAGES } from '@/constants/language.constants';
import {
  ALL_MUSICAL_GENRES,
  MUSICAL_GENRES,
} from '@/constants/musicGenres.constants';
import {
  EXERCISE_EQUIPMENT_TYPES,
  isExerciseOgpPlaylistTypology,
} from '@/constants/exerciseLibrary.constants';
import ExerciseOgpPreviewModal from '@/components/exercises/ExerciseOgpPreviewModal';
import { equipmentLabel } from '@/constants/exerciseEquipmentLabels';
import type { ExerciseMediaDetails } from '@/lib/exercises/exerciseMedia';
import { pickExerciseText } from '@/lib/exercises/exerciseTexts';
import NewsSettingModal, { type OgpVisibilitySettings, defaultSettings } from './NewsSettingModal';
import OgpShareModal from './OgpShareModal';
import CreateOgpNewsGroupModal from './CreateOgpNewsGroupModal';
import { useLanguage } from '@/contexts/LanguageContext';
import { useProfileLanguage, allowedFilterLanguageCodes } from '@/hooks/useProfileLanguage';
import { getOgpGroupShareUrl } from '@/lib/ogpGroupShareUrl';
import { matchesOgpAudience } from '@/lib/ogpAudienceMatch';
import OgpRichDescription, {
  ogpDescriptionPlainText,
} from '@/components/shared/OgpRichDescription';
import { ShareInMyClubsButtonIfClub } from '@/components/club/ShareInMyClubsButton';
import type { ClubShareChange } from '@/components/club/ShareInMyClubsModal';
import MovesbookShareButton from '@/components/club/MovesbookShareButton';
import { backdropClose } from '@/lib/ui/backdropClose';
import {
  getGlobalGlobeLook,
  GLOBAL_GLOBE_CARD_CLASS,
  type MovesbookShareFields,
  type MovesbookSharePatch,
} from '@/lib/news/movesbookShare';
import RichTextEditor from '@/components/settings/RichTextEditor';
import FeaturedNewsCard from './FeaturedNewsCard';
import NewsHeadlinesPanel from './NewsHeadlinesPanel';
import NewsHeadlinesExpandedView from './NewsHeadlinesExpandedView';
import OgpArticleActionBar from './OgpArticleActionBar';
import OgpSponsoredCard from './OgpSponsoredCard';
import OgpSponsorsSettingsModal from './OgpSponsorsSettingsModal';
import {
  OGP_CARDS_PER_ROW,
  activeSponsorGroups,
  maxSponsorCols,
  paginateWithSponsors,
  type OgpSponsorSettings,
  type OgpSponsorSourceArticle,
  type SponsoredPageCell,
} from '@/lib/news/ogpSponsors';
import { TOP_STORIES_COUNT } from '@/lib/news/headlines';
import { EVENTS_API_BASE, type EventDetails } from '@/constants/events.constants';
import EventMedia from '@/components/events/EventMedia';
import EventDetailsList from '@/components/events/EventDetailsList';
import YouTubePlaylistCountBadge from '@/components/music/YouTubePlaylistCountBadge';
import { languageCodesInclude } from '@/lib/ogpLanguageCodes';

type MusicLibraryNavKey = 'recent' | 'playlist' | 'songs' | 'albums' | 'favourites';

/** Mutually exclusive poster filter (radio). `'none'` = no poster filter. */
type PostedByFilter = 'none' | 'movesbook' | 'myCountry' | 'me' | 'clubGlobalNews';

/**
 * Super-admin OGP Exercises “Visible by user” audience scope:
 * - movesbook → created by super-admin
 * - users → created by users and approved as Global (`inGlobalNews`)
 * - all → Movesbook + Users
 */
export type OgpAudienceScope = 'all' | 'movesbook' | 'users';

function matchesOgpAudienceScope(
  a: { createdBySuperAdmin?: boolean; inGlobalNews?: boolean },
  scope: OgpAudienceScope
): boolean {
  if (scope === 'movesbook') return a.createdBySuperAdmin === true;
  if (scope === 'users') return a.createdBySuperAdmin !== true && a.inGlobalNews === true;
  return a.createdBySuperAdmin === true || a.inGlobalNews === true;
}

const MUSIC_LIBRARY_NAV: { key: MusicLibraryNavKey; label: string; icon: LucideIcon }[] = [
  { key: 'recent', label: 'Recent', icon: Clock },
  { key: 'playlist', label: 'Playlist', icon: List },
  { key: 'songs', label: 'Songs', icon: Music2 },
  { key: 'albums', label: 'Albums', icon: Disc3 },
  { key: 'favourites', label: 'Favourites', icon: Heart },
];

/** Card header label + style for Music OGP registrationType. */
function musicRegistrationTypeHeader(registrationType: string | null | undefined): {
  label: string;
  className: string;
} | null {
  const t = (registrationType ?? '').trim().toLowerCase();
  if (t === 'album') {
    return { label: 'Album', className: 'font-bold text-blue-600' };
  }
  if (t === 'song') {
    return { label: 'Songs', className: 'font-normal text-black' };
  }
  if (t === 'playlist') {
    return { label: 'Playlist', className: 'font-bold text-green-800' };
  }
  return null;
}

export type ArticlePasted = OGPData & MovesbookShareFields & {
  customDescription?: string;
  id: string;
  userId?: string;
  /** Username of the creator (for inline "by <username>" display on cards). */
  creatorUsername?: string | null;
  /** Creator's country from users_new.country (for "Show posted by my country" filter). */
  creatorCountry?: string | null;
  savedAt?: string;
  topic?: NewsTopic;
  languageCode?: string | null;
  /** Set when soft-deleted by creator; admin/super_admin see these. */
  deletedAt?: string;
  deletedByUserId?: string;
  deletedByName?: string;
  /** Visibility settings for News Setting modal (creator / admin / super admin only). */
  visibility?: OgpVisibilitySettings;
  /** When true, article was created by the current super admin (enables Pencil/settings as creator). */
  createdByCurrentUser?: boolean;
  /** When true, article was posted by a Super Admin account (used for filtering; action icon is always trash). */
  createdBySuperAdmin?: boolean;
  /** Musical genre (Music OGP only). */
  genre?: string | null;
  /** Artist name entered in Add Music (Music OGP only). */
  artist?: string | null;
  /** Song / Album / Playlist selected in Add Music (Music OGP only). */
  registrationType?: string | null;
  /** Exercise OGP: "Single exercises" | "Playlist of exercises". */
  typology?: string | null;
  /** Exercise OGP: type of equipment. */
  sportEquipment?: string | null;
  /** Exercise OGP: video source, pictures, info page. */
  exercise?: ExerciseMediaDetails | null;
  /** True when the creator saved this entry with "Put in my favourites" checked. */
  isFavourite?: boolean;
  /** When true, this card represents an OGP News group (preview = first member). */
  isOgpGroup?: boolean;
  /** Club OGP News: false = shared only in Club Global News, not in the club's OGP News. */
  inClubFeed?: boolean;
  /** Club admin creator: shared into the Movesbook exercise library. */
  sharedInMovesbookLibrary?: boolean;
  /** Super admin: promoted to the featured News Card (hero). */
  isFeatured?: boolean;
  /** Super admin: show in featured News Card when isFeatured (default true). */
  displayInEvidence?: boolean;
  /** Times this OGP News was opened (News Headlines / Top Stories ranking). */
  viewCount?: number;
  /** Club admin: promoted into this club's Club Global News feed. */
  inClubGlobalNews?: boolean;
  /** Club OGP News audience mode from club_shared_ogp_articles.audienceMode. */
  clubAudienceMode?: OgpVisibilitySettings['clubAudienceMode'];
  /** Club admin: club ids this OGP article has been shared to. */
  sharedClubIds?: string[];
  /** Club id this feed row was shared into (Club OGP / Global / other club). */
  sharedClubId?: string | null;
  /** Username (or name) of the club this OGP was shared into. */
  sharedClubUsername?: string | null;
  /** True when this row comes from another club (not the club being viewed). */
  isFromOtherClub?: boolean;
  groupName?: string;
  memberCount?: number;
  memberIds?: string[];
  /** Display name of the user who created the group (e.g. "roberto zang"). */
  creatorName?: string | null;
  /** Events Archive: event-specific fields (date, location, sport, …). */
  event?: EventDetails | null;
};

/** Texts of an exercise in the given language (title and description of the post when not written). */
function exerciseCardTexts(a: ArticlePasted, language: string): { title: string; description?: string } {
  return {
    title: pickExerciseText(a.exercise?.translations, 'title', language)?.text ?? (a.title || a.url),
    description: pickExerciseText(a.exercise?.translations, 'description', language)?.text ?? a.customDescription,
  };
}

/** Exercise with an uploaded / embedded video: it plays in the panel instead of opening a page. */
function playsInPanel(a: ArticlePasted): boolean {
  return a.exercise?.mediaType === 'local' || a.exercise?.mediaType === 'embed';
}

/** API/list shape for a saved OGP News group. */
export type OgpNewsGroupCard = MovesbookShareFields & {
  id: string;
  name: string;
  topic: string;
  savedAt: string;
  memberCount: number;
  memberIds: string[];
  userId?: string;
  creatorUsername?: string | null;
  /** Full display name of the group creator. */
  creatorName?: string | null;
  creatorCountry?: string | null;
  createdByCurrentUser?: boolean;
  /** When true, group was created by a Super Admin account. */
  createdBySuperAdmin?: boolean;
  title?: string | null;
  image?: string | null;
  /** Custom group cover when set; otherwise `image` falls back to 1st member. */
  coverImage?: string | null;
  /** OG Music groups: "Put in my favourites". */
  isFavourite?: boolean;
  /** OG Music groups: musical genre. */
  genre?: string | null;
  /** OG Music groups are always "Playlist". */
  registrationType?: string | null;
  description?: string | null;
  url: string;
  siteName?: string | null;
  type?: string | null;
  customDescription?: string | null;
  deletedAt?: string | null;
  visibility?: OgpVisibilitySettings;
  /** Club OGP News audience mode. */
  clubAudienceMode?: OgpVisibilitySettings['clubAudienceMode'];
  /** Club admin: club ids this group has been shared to. */
  sharedClubIds?: string[];
  /** Club admin: promoted into this club's Club Global News feed. */
  inClubGlobalNews?: boolean;
  /** Club OGP News: false = shared only in Club Global News, not in the club's OGP News. */
  inClubFeed?: boolean;
  sharedClubId?: string | null;
  sharedClubUsername?: string | null;
  isFromOtherClub?: boolean;
  previewTopic?: string;
  previewCreatorUsername?: string | null;
};

export type ArticleTyped = {
  id: string;
  description: string;
  artist?: string | null;
  title?: string | null;
  registrationType?: string | null;
  isFavourite?: boolean;
};

const FALLBACK_NEWS_TOPICS_LIST = [
  'News',
  'Sport',
  'Events',
  'Nutrition',
  'Training',
  'Medicine',
  'Equipments',
  'Lounge music',
] as const;

/** Stable empty defaults — inline `= []` in props recreates a new array every render and can loop effects. */
const EMPTY_TOPICS: string[] = [];
const EMPTY_TOPIC_NAMES: string[] = [];
const EMPTY_GROUPS: OgpNewsGroupCard[] = [];

function hasAnyVisibilitySettings(a: ArticlePasted): boolean {
  const v = a.visibility;
  if (!v) return false;
  const hasSelections =
    (v.userTypes?.length ?? 0) > 0 ||
    (v.countries?.length ?? 0) > 0 ||
    (v.languages?.length ?? 0) > 0 ||
    (v.sports?.length ?? 0) > 0;
  const hasDuration = v.expiresAt != null && String(v.expiresAt).trim() !== '';
  return hasSelections || hasDuration;
}

function getExpiresAtMs(a: Pick<ArticlePasted, 'visibility'>): number | null {
  const exp = a.visibility?.expiresAt;
  if (exp == null || String(exp).trim() === '') return null;
  try {
    const t = new Date(exp).getTime();
    return Number.isNaN(t) ? null : t;
  } catch {
    return null;
  }
}

/** No Duration (= null/empty) means unlimited — not expired. */
export function isNotExpired(a: Pick<ArticlePasted, 'visibility'>): boolean {
  const expMs = getExpiresAtMs(a);
  if (expMs == null) return true;
  return expMs >= Date.now();
}

function hasExpirationDateSet(a: ArticlePasted): boolean {
  return getExpiresAtMs(a) != null;
}

/** True only when an expiration date is set and that date is in the past. */
function isPastExpired(a: ArticlePasted): boolean {
  return hasExpirationDateSet(a) && !isNotExpired(a);
}

/**
 * Active for normal viewers: has News Settings, not deleted, and not past expiry (unlimited OK).
 * Events need no settings: the API returns only the Global ones this user may see.
 */
function isActiveForNormalUser(a: ArticlePasted, isEvents: boolean): boolean {
  return isNotExpired(a) && !a.deletedAt && (isEvents || hasAnyVisibilitySettings(a));
}

/** Simulated viewer profile for “visible by this user” preview (no creator bypass). */
export type OgpSimulationViewer = {
  userTypes: string[];
  countries: string[];
  languages: string[];
  sports: string[];
};

/**
 * Whether an OGP would be visible to a simulated viewer (type / country / language / sports).
 * Same rule as real users (see ogpAudienceMatch.ts):
 *   Users Type AND Country AND (Language OR Users Sports).
 * Within a field, any overlap matches. A field left empty in the simulation means the
 * simulated user has no value for it, so an OGP restricted on that field fails it.
 */
function isVisibleToSimulatedViewer(a: ArticlePasted, viewer: OgpSimulationViewer): boolean {
  if (a.deletedAt) return false;
  if (!isNotExpired(a)) return false;

  const v = a.visibility;
  return matchesOgpAudience(
    {
      userTypes: v?.userTypes ?? [],
      countries: v?.countries ?? [],
      languages: v?.languages ?? [],
      sports: v?.sports ?? [],
    },
    viewer,
  );
}

function groupToFeedItem(g: OgpNewsGroupCard): ArticlePasted {
  return {
    id: g.id,
    isOgpGroup: true,
    groupName: g.name,
    memberCount: g.memberCount,
    memberIds: g.memberIds,
    userId: g.userId,
    creatorUsername: g.creatorUsername ?? null,
    creatorName: g.creatorName ?? g.creatorUsername ?? null,
    creatorCountry: g.creatorCountry ?? null,
    createdByCurrentUser: g.createdByCurrentUser === true,
    createdBySuperAdmin: g.createdBySuperAdmin === true,
    title: g.title ?? g.name,
    image: g.image ?? null,
    description: g.description ?? null,
    url: g.url || '#',
    siteName: g.siteName ?? null,
    type: g.type ?? null,
    customDescription: g.customDescription ?? undefined,
    topic: g.topic,
    savedAt: g.savedAt,
    deletedAt: g.deletedAt ?? undefined,
    visibility: g.visibility,
    clubAudienceMode: g.clubAudienceMode ?? null,
    sharedClubIds: g.sharedClubIds,
    inClubGlobalNews: g.inClubGlobalNews === true,
    inClubFeed: g.inClubFeed,
    inGlobalNews: g.inGlobalNews === true,
    globalShareStatus: g.globalShareStatus ?? null,
    globalSharedById: g.globalSharedById ?? null,
    fromMovesbookGlobal: g.fromMovesbookGlobal === true,
    sharedClubId: g.sharedClubId ?? null,
    sharedClubUsername: g.sharedClubUsername ?? null,
    isFromOtherClub: g.isFromOtherClub === true,
    isFavourite: g.isFavourite === true,
    genre: g.genre ?? null,
    registrationType: g.registrationType ?? null,
  };
}

/** Number of OGP cards per row (each row = 6 OGPs). */
const OGPS_PER_ROW = OGP_CARDS_PER_ROW;
/** Dropdown options: number of rows to display per page. Items per page = rows × cardsPerRow. */
const ROWS_PER_PAGE_OPTIONS = [3, 5, 10, 15, 20];
/** OGP Exercises display modes: cards per row. */
const EXERCISE_CARDS_PER_ROW_OPTIONS = [6, 3, 2, 1] as const;
type ExerciseCardsPerRow = (typeof EXERCISE_CARDS_PER_ROW_OPTIONS)[number];
const EXERCISE_CARDS_PER_ROW_STORAGE_KEY = 'ogpExerciseCardsPerRow';
const MAX_PAGE_BUTTONS = 9;

function parseExerciseCardsPerRow(value: unknown): ExerciseCardsPerRow {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  return (EXERCISE_CARDS_PER_ROW_OPTIONS as readonly number[]).includes(n)
    ? (n as ExerciseCardsPerRow)
    : 6;
}

function exerciseOgpGridClass(cardsPerRow: ExerciseCardsPerRow): string {
  switch (cardsPerRow) {
    case 1:
      return 'grid-cols-1';
    case 2:
      return 'grid-cols-1 sm:grid-cols-2';
    case 3:
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
    case 6:
    default:
      return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6';
  }
}

/** Thumbnail height scales with cards-per-row so 1/2-per-row modes show a larger preview. */
function exerciseOgpImageHeightClass(cardsPerRow: ExerciseCardsPerRow): string {
  switch (cardsPerRow) {
    case 1:
      return 'h-64 sm:h-80';
    case 2:
      return 'h-48';
    case 3:
      return 'h-36';
    case 6:
    default:
      return 'h-28';
  }
}

function exerciseOgpImageSizes(cardsPerRow: ExerciseCardsPerRow): string {
  switch (cardsPerRow) {
    case 1:
      return '100vw';
    case 2:
      return '(max-width: 640px) 100vw, 50vw';
    case 3:
      return '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw';
    case 6:
    default:
      return '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 16vw';
  }
}

export type SortOrder = 'date-desc' | 'date-asc' | 'alpha-asc' | 'alpha-desc';

function formatDate(iso?: string) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return '';
  }
}

/** Share/copy URL: group → public Movesbook group page; single → external OGP URL. */
function getArticleShareUrl(a: ArticlePasted, kind: 'news' | 'music' = 'news'): string {
  if (a.isOgpGroup) return getOgpGroupShareUrl(a.id, undefined, kind);
  const url = a.url || '';
  // Uploaded exercise videos have a site path: other people need the full address.
  return url.startsWith('/') && typeof window !== 'undefined' ? `${window.location.origin}${url}` : url;
}

/** URL shown as text when there is no description (never the file path of an uploaded video). */
function urlAsText(a: ArticlePasted): string {
  return a.url && a.url !== a.exercise?.videoUrl ? a.url : '';
}

/** Wraps case-insensitive matches of `query` in `text` with <mark>. */
function highlightText(text: string, query: string): React.ReactNode {
  if (!text) return '';
  if (!query || !query.trim()) return text;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(re);
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="bg-amber-200 rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

interface NewsArticlesListProps {
  pasted: ArticlePasted[];
  typed?: ArticleTyped[];
  activeTopic: NewsTopic | null;
  onRemovePasted?: (id: string) => void;
  onRemoveTyped?: (id: string) => void;
  /** When true, current user is admin or super admin (can delete any OGP). Creator can always delete their own. */
  canDeleteOgp?: boolean;
  /** Current user id – used to allow creator to delete their own OGP. */
  currentUserId?: string | null;
  /** Current user's country (users_new.country) – used by "Show posted by my country". */
  currentUserCountry?: string | null;
  /** Called when the "+" button is clicked to show the OGP input form. Rendered below pagination when provided. */
  onAddClick?: () => void;
  /** When true, the "+" button is disabled (e.g. when "All" is selected) */
  addButtonDisabled?: boolean;
  /** Called when saving visibility settings from the gear modal (creator / admin / super admin only). */
  onUpdatePastedSettings?: (id: string, settings: OgpVisibilitySettings) => void | Promise<void>;
  /** Topic names for the change-topic modal (Events, Nutrition, Sport, etc.). */
  topics?: string[];
  /** Called when creator changes an OGP's topic and/or description (Pencil button). */
  onUpdatePastedTopic?: (id: string, topic: string, customDescription?: string) => void | Promise<void>;
  /** Music / Events: pencil opens the full edit form instead of Change topic. */
  onEditPasted?: (article: ArticlePasted) => void;
  /** When true, use adminToken for API calls (e.g. creator fetch) so super admin can use User button. */
  adminContext?: boolean;
  /** When true (super admin), show all OGPs for the selected topic including expired, no News Setting, and deleted. */
  isSuperAdmin?: boolean;
  /** When activeTopic is ALL_USER_SECTORS, filter to articles whose topic is in this list (super admin). */
  topicNamesCreatedByNormalUsers?: string[];
  /** Super admin: user-inserted topics with creator username (shown next to topic title in headers). */
  userInsertedTopics?: { name: string; creatorUsername: string | null }[];
  /** When set (e.g. super admin), overrides the "All" topic display name (e.g. "All defaults") */
  allTopicLabel?: string;
  /** Super admin: clicking the pink creator username in the topic heading opens “see as user” mode. */
  onSuperAdminViewAsUser?: (username: string) => void;
  /** When true, topic heading omits “( username )” (e.g. “see as user” mode already shows name in page title). */
  hideCreatorUsernameInHeading?: boolean;
  /** When true, OGP card actions (edit, share, link, …) and the add (+) button are disabled. */
  superAdminReadOnlyOgpActions?: boolean;
  /**
   * Super Admin: a deleted OGP item / group was restored (Restore button on deleted cards).
   * The parent should reload its list. Without it the Restore button is not shown.
   */
  onOgpRestored?: (id: string, isGroup: boolean) => void;
  /** When set, checkbox reads “Show only posted by {name}” instead of “posted by me”. */
  showOnlyMyOgNewsLabelUsername?: string | null;
  /** When true, `pasted` is already limited to what a viewer may see (e.g. super admin view-as-user API); do not apply extra client visibility filtering. */
  viewerScopedOgpList?: boolean;
  /** API prefix for OGP endpoints. Defaults to `/api/news`; Music section uses `/api/music`. */
  apiBase?: string;
  /** Music: genres available for the active topic (excluding "All"). */
  musicalGenresForFilter?: string[];
  /** Music: selected musical genre; null/undefined means "All". */
  activeMusicalGenre?: string | null;
  /** Music: called when the musical genre dropdown changes. Pass null for "All". */
  onMusicalGenreSelect?: (genre: string | null) => void;
  /** Saved OGP News/Music groups. */
  ogpNewsGroups?: OgpNewsGroupCard[];
  /** Persist a new/merged OGP News/Music group. */
  onSaveOgpNewsGroup?: (payload: {
    name: string;
    topic: string;
    articleIds: string[];
    confirmExisting?: boolean;
    coverImage?: string | null;
    isFavourite?: boolean;
    genre?: string | null;
    customDescription?: string | null;
  }) => Promise<{ merged: boolean; group: OgpNewsGroupCard }>;
  /** Create a new topic from the create-group modal. */
  onCreateTopic?: (name: string) => void | Promise<void>;
  /** Delete an OGP News group. */
  onRemoveOgpNewsGroup?: (id: string) => void | Promise<void>;
  /** Update group topic, description, name, and/or cover (pencil). */
  onUpdateOgpNewsGroup?: (
    id: string,
    topic: string,
    customDescription?: string,
    extras?: { name?: string; coverImage?: string | null; isFavourite?: boolean; genre?: string | null }
  ) => void | Promise<void>;
  /** Update group visibility settings (gear). */
  onUpdateOgpNewsGroupSettings?: (id: string, settings: OgpVisibilitySettings) => void | Promise<void>;
  /** Super admin: show "Share in Global News" on OGP News cards (news section only). */
  showGlobalNewsButton?: boolean;
  /** Super admin: toggle Global News flag for an OGP article. */
  onToggleGlobalNews?: (id: string, inGlobalNews: boolean) => void | Promise<void>;
  /** Super admin “Put in Global” view: list only items in the global feed, as users get it. */
  globalNewsOnly?: boolean;
  /** Super admin “OG News shared and pending Global” view: only items shared by users to approve. */
  pendingGlobalOnly?: boolean;
  /** Copy of the Remove confirmation, when the trash icon does not delete the item. */
  removeConfirmCopy?: { title: string; message: string } | null;
  /** Club admin creator: toggle Share in Movesbook library on an OGP exercise. */
  onToggleSharedInMovesbookLibrary?: (
    id: string,
    sharedInMovesbookLibrary: boolean,
  ) => void | Promise<void>;
  /** Super admin: show featured News Card controls on OGP News cards. */
  showFeaturedControls?: boolean;
  /** Super admin: toggle featured / display-in-evidence flags. */
  onToggleOgpFeatured?: (
    id: string,
    patch: { isFeatured?: boolean; displayInEvidence?: boolean },
  ) => void | Promise<void>;
  /** Club whose shared OGP News are listed (club OGP News); enables its audience settings. */
  sharedFeedClubId?: string | null;
  /** Club admin: show the "Shared in Global News" filter (items shared in Club Global News). */
  showClubGlobalNewsFilter?: boolean;
  /** Show "Share in Movesbook for all" on every OGP News, or only on the user's own ones. */
  movesbookShareFor?: 'all' | 'own' | null;
  onMovesbookShareChange?: (id: string, patch: MovesbookSharePatch) => void;
  /** Club admin: show "Share in My Clubs" on OGP News cards. */
  showShareInMyClubsButton?: boolean;
  /** Current user type (for club share button). */
  currentUserType?: string | null;
  /** Club admin username for password confirm copy. */
  clubAdminUsername?: string | null;
  /** Called after share/unshare to update local sharedClubIds on an article. */
  onArticleSharedClubIdsChange?: (articleId: string, clubIds: string[]) => void;
  /** Changes made in Share in My Clubs, by club id (called when the dialog closes). */
  onArticleClubShareChanges?: (
    articleId: string,
    changes: Record<string, ClubShareChange>,
  ) => void;
  /** Called after Club OGP audience mode is saved. */
  onArticleClubAudienceModeChange?: (
    articleId: string,
    mode: NonNullable<OgpVisibilitySettings['clubAudienceMode']>,
  ) => void;
  /** Club shared OGP News: force single articles only; hide Groups UI. */
  hideOgpGroups?: boolean;
  /** Normal user / club member: checkbox reads "Show deleted by me" (own deleted only). */
  showDeletedByMeLabel?: boolean;
  /** Hide the "Show deleted" checkbox (club Events Archive: users never see deleted events). */
  hideDeletedFilter?: boolean;
  /**
   * Club OGP News: checkbox to show/hide Club Global News shares and OGPs
   * shared into the admin's other clubs (not the current one).
   */
  enableClubGlobalAndOtherClubsToggle?: boolean;
  /**
   * When true, hide the inline “visible by this user” radio (parent hosts a
   * header checkbox instead — used by OGP Exercises super-admin).
   */
  hideVisibleByThisUserControl?: boolean;
  /** Called whenever the effective visible-by-user active state changes. */
  onVisibleByThisUserActiveChange?: (active: boolean) => void;
  /** Parent registers the toggle used by the header “Visible by user” checkbox. */
  onRegisterVisibleByThisUserToggle?: (toggle: (checked: boolean) => void) => void;
  /**
   * Super-admin OGP Exercises: All OGPs / Movesbook / Users scope while
   * “Visible by user” is active. Ignored when unset.
   */
  ogpAudienceScope?: OgpAudienceScope;
  /** OGP Exercises: language in which the exercise panel shows the name of the exercise. */
  displayLanguage?: string;
}

export default function NewsArticlesList({
  pasted,
  activeTopic,
  onRemovePasted,
  canDeleteOgp = false,
  currentUserId = null,
  currentUserCountry = null,
  onAddClick,
  addButtonDisabled = false,
  onUpdatePastedSettings,
  topics: topicsProp = EMPTY_TOPICS,
  onUpdatePastedTopic,
  onEditPasted,
  adminContext = false,
  isSuperAdmin = false,
  topicNamesCreatedByNormalUsers = EMPTY_TOPIC_NAMES,
  userInsertedTopics,
  allTopicLabel,
  onSuperAdminViewAsUser,
  hideCreatorUsernameInHeading = false,
  superAdminReadOnlyOgpActions = false,
  onOgpRestored,
  showOnlyMyOgNewsLabelUsername = null,
  viewerScopedOgpList = false,
  apiBase = '/api/news',
  musicalGenresForFilter = EMPTY_TOPIC_NAMES,
  activeMusicalGenre = null,
  onMusicalGenreSelect,
  ogpNewsGroups = EMPTY_GROUPS,
  onSaveOgpNewsGroup,
  onCreateTopic,
  onRemoveOgpNewsGroup,
  onUpdateOgpNewsGroup,
  onUpdateOgpNewsGroupSettings,
  showGlobalNewsButton = false,
  onToggleGlobalNews,
  globalNewsOnly = false,
  pendingGlobalOnly = false,
  removeConfirmCopy = null,
  onToggleSharedInMovesbookLibrary,
  showFeaturedControls = false,
  onToggleOgpFeatured,
  sharedFeedClubId = null,
  showClubGlobalNewsFilter = false,
  movesbookShareFor = null,
  onMovesbookShareChange,
  showShareInMyClubsButton = false,
  currentUserType = null,
  clubAdminUsername = null,
  onArticleSharedClubIdsChange,
  onArticleClubShareChanges,
  onArticleClubAudienceModeChange,
  hideOgpGroups = false,
  showDeletedByMeLabel = false,
  hideDeletedFilter = false,
  enableClubGlobalAndOtherClubsToggle = false,
  hideVisibleByThisUserControl = false,
  onVisibleByThisUserActiveChange,
  onRegisterVisibleByThisUserToggle,
  ogpAudienceScope,
  displayLanguage,
}: NewsArticlesListProps) {
  const { t, currentLanguage } = useLanguage();
  /** Personal profile language (site language as fallback) — limits the language filter. */
  const profileLanguage = useProfileLanguage();
  const isMusic = apiBase === '/api/music';
  const isExercise = apiBase === '/api/exercises';
  const cardTexts = (a: ArticlePasted) => exerciseCardTexts(a, displayLanguage || currentLanguage);
  const isEvents = apiBase === EVENTS_API_BASE;
  /**
   * Music / Events / Exercises / OGP News: the pencil opens the parent's full edit form
   * (when the parent passes `onEditPasted`; otherwise the Change topic modal).
   */
  const usesFullEdit = isMusic || isEvents || isExercise || apiBase === '/api/news';
  const fullEditTitle = isEvents
    ? 'Edit event (creator only)'
    : isMusic
      ? 'Edit music (creator only)'
      : isExercise
        ? 'Edit exercise (creator only)'
        : 'Edit article (creator only)';
  const fullEditAriaLabel = isEvents ? 'Edit event' : isMusic ? 'Edit music' : isExercise ? 'Edit exercise' : 'Edit article';
  const ogpLabel = isMusic ? 'OGP Music' : isExercise ? 'OGP Exercises' : isEvents ? 'Events' : 'OGP News';
  const singleLabel = isMusic ? 'Single Music' : isExercise ? 'Single Exercise' : isEvents ? 'Single Events' : 'Single News';
  const groupsLabel = isMusic ? 'Music Folders' : isExercise ? 'Groups of Exercises' : isEvents ? 'Groups of Events' : 'Groups of News';
  const globalFeedLabel = isExercise ? 'Global Exercises' : isEvents ? 'Global Events' : 'Global News';
  const topicsList = useMemo(
    () => (topicsProp.length > 0 ? topicsProp : [...FALLBACK_NEWS_TOPICS_LIST]),
    [topicsProp]
  );
  const canEditAsCreator = useCallback(
    (a: ArticlePasted) => a.userId === currentUserId || a.createdByCurrentUser === true,
    [currentUserId]
  );

  const translateTopic = useCallback((topic: string) => {
    // Superadmin OGP News section: show "OGP News" instead of the default topic label "News".
    if (isSuperAdmin && topic === 'News') return 'OGP News';
    const key = NEWS_TOPIC_KEYS[topic];
    return key ? t(key) : topic;
  }, [t, isSuperAdmin]);

  const renderActiveTopicHeading = useCallback(
    (variant: 'light' | 'dark') => {
      const topicCls = variant === 'light' ? 'text-blue-700' : 'text-blue-300';
      const userCls = variant === 'light' ? 'text-pink-600' : 'text-pink-300';

      if (activeTopic === ALL_TOPICS) {
        return <span className={topicCls}>{allTopicLabel ?? t('news_all_ogp')}</span>;
      }
      if (activeTopic === ALL_USER_SECTORS) {
        return <span className={topicCls}>All users&apos; topics</span>;
      }
      if (activeTopic === ALL_SUPER_ADMIN) {
        return <span className={topicCls}>All</span>;
      }
      if (!activeTopic) return null;
      const translated = translateTopic(activeTopic);
      const row =
        userInsertedTopics?.find((x) => x.name === activeTopic) ??
        userInsertedTopics?.find(
          (x) => activeTopic != null && x.name.toLowerCase() === activeTopic.toLowerCase()
        );
      let un = row?.creatorUsername ?? null;
      if ((un == null || un === '') && activeTopic != null && topicNamesCreatedByNormalUsers.includes(activeTopic)) {
        const fromArticle = pasted.find((a) => (a.topic ?? 'News') === activeTopic);
        un = fromArticle?.creatorUsername ?? null;
      }
      if (un != null && un !== '' && !hideCreatorUsernameInHeading) {
        return (
          <>
            <span className={topicCls}>{translated}</span>
            {onSuperAdminViewAsUser ? (
              <a
                href="#view-as-user"
                className={`${userCls} underline cursor-pointer hover:opacity-80 mx-0.5 text-xl font-normal inline align-baseline relative z-[60] select-none`}
                title={`View all OGPs visible to ${un}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSuperAdminViewAsUser(un);
                }}
              >
                ( {un} )
              </a>
            ) : (
              <span className={userCls}> ( {un} )</span>
            )}
          </>
        );
      }
      return <span className={topicCls}>{translated}</span>;
    },
    [
      activeTopic,
      allTopicLabel,
      t,
      translateTopic,
      userInsertedTopics,
      topicNamesCreatedByNormalUsers,
      pasted,
      hideCreatorUsernameInHeading,
      onSuperAdminViewAsUser,
    ]
  );

  const sortedTopics = useMemo(() => [...topicsList].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })), [topicsList]);
  /**
   * Language filter options. Super admin: every language. All other users: only
   * their profile language and English (just English when the profile language is English).
   */
  const sortedLanguages = useMemo(() => {
    const all = [...ALL_LANGUAGES].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    if (isSuperAdmin) return all;
    return allowedFilterLanguageCodes(profileLanguage)
      .map((code) => all.find((l) => l.code === code))
      .filter((l): l is (typeof all)[number] => Boolean(l));
  }, [isSuperAdmin, profileLanguage]);
  const [search, setSearch] = useState('');
  const [highlightMatches, setHighlightMatches] = useState(false);
  const [postedByFilter, setPostedByFilter] = useState<PostedByFilter>('none');
  const [excludeExpiredAndDeleted, setExcludeExpiredAndDeleted] = useState(false);
  const [showExpired, setShowExpired] = useState(false);
  const [showDeletedTemporarily, setShowDeletedTemporarily] = useState(false);
  const [showClubGlobalAndOtherClubs, setShowClubGlobalAndOtherClubs] = useState(false);
  const [showOnlyLiked, setShowOnlyLiked] = useState(false);
  /**
   * Show / hide checkboxes for each item type: checked = shown, unchecked = hidden.
   * All start checked, so by default Single News and Groups of News are both displayed.
   */
  const [showSingleNews, setShowSingleNews] = useState(true);
  /** Exercise OGP: show / hide Typology = "Playlist of exercises". */
  const [showPlaylistExercises, setShowPlaylistExercises] = useState(true);
  /**
   * Super admin (News / Music / Exercises): when on, hide poster filters
   * (View selected / posted by Movesbook / country / me). Also forced on in view-as-user mode.
   */
  const [visibleByThisUser, setVisibleByThisUser] = useState(false);
  /** Super admin simulation modal + applied viewer profile for “visible by this user”. */
  const [showSimulationModal, setShowSimulationModal] = useState(false);
  const [simulationViewer, setSimulationViewer] = useState<OgpSimulationViewer | null>(null);
  /** Skip cancel-clear in simulation onClose when closing right after Apply (onSave → onClose). */
  const simulationJustAppliedRef = useRef(false);
  const [showGroupsOfNews, setShowGroupsOfNews] = useState(true);
  const [isAddingToGroup, setIsAddingToGroup] = useState(false);
  const [viewSelectedOnly, setViewSelectedOnly] = useState(false);
  const [selectedForGroupIds, setSelectedForGroupIds] = useState<string[]>([]);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [groupSaveError, setGroupSaveError] = useState<string | null>(null);
  const [groupNameConflict, setGroupNameConflict] = useState(false);
  const [groupSaving, setGroupSaving] = useState(false);
  /** When set, list shows only OGP News belonging to this group ("GROUP of …" session). */
  const [viewingOgpGroup, setViewingOgpGroup] = useState<OgpNewsGroupCard | null>(null);
  const [musicLibraryNav, setMusicLibraryNav] = useState<MusicLibraryNavKey | null>(null);
  const musicalGenreOptions = useMemo(
    () => [ALL_MUSICAL_GENRES, ...musicalGenresForFilter],
    [musicalGenresForFilter]
  );
  const selectedMusicalGenre = activeMusicalGenre ?? ALL_MUSICAL_GENRES;
  const [selectedSport, setSelectedSport] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState('');
  /** OGP Exercises: type of equipment (red toolbar). */
  const [selectedEquipment, setSelectedEquipment] = useState('');
  /** Clear a language choice that is no longer offered (e.g. profile language changed). */
  useEffect(() => {
    if (selectedLanguage && !sortedLanguages.some((l) => l.code === selectedLanguage)) {
      setSelectedLanguage('');
    }
  }, [sortedLanguages, selectedLanguage]);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(5);
  /** OGP Exercises: 6 / 3 / 2 / 1 cards per row display mode. */
  const [cardsPerRow, setCardsPerRow] = useState<ExerciseCardsPerRow>(6);
  // Items per page follow the selector (rows × cards per row).
  // The visual height of the list is still limited to 3 rows using `ogpListMaxHeight`,
  // so when rowsPerPage > 3 the extra rows are reachable via scrolling.
  const effectiveCardsPerRow = isExercise ? cardsPerRow : OGPS_PER_ROW;
  const itemsPerPage = rowsPerPage * effectiveCardsPerRow;
  const [sortOrder, setSortOrder] = useState<SortOrder>('alpha-asc');
  const [settingsArticleId, setSettingsArticleId] = useState<string | null>(null);
  const [settingsOptions, setSettingsOptions] = useState<{
    userTypes: { value: string; label: string }[];
    countries: string[];
    languages: { value: string; label: string }[];
    sports: { value: string; label: string }[];
  } | null>(null);
  const [creatorModalArticleId, setCreatorModalArticleId] = useState<string | null>(null);
  const [creatorInfo, setCreatorInfo] = useState<{
    name: string | null;
    email: string | null;
    username: string | null;
    gender: string | null;
    country: string | null;
    telegramAccount: string | null;
    image: string | null;
  } | null>(null);
  const [creatorLoading, setCreatorLoading] = useState(false);
  const [creatorError, setCreatorError] = useState<string | null>(null);
  const [copiedArticleId, setCopiedArticleId] = useState<string | null>(null);
  const [editTopicArticleId, setEditTopicArticleId] = useState<string | null>(null);
  const [editTopicValue, setEditTopicValue] = useState<string>('News');
  const [editTopicDescription, setEditTopicDescription] = useState<string>('');
  const [editTopicGroupName, setEditTopicGroupName] = useState('');
  /** Existing cover/first-member image URL shown in Change group topic. */
  const [editTopicGroupImage, setEditTopicGroupImage] = useState<string | null>(null);
  /** Music group edit: "Put in my favourites". */
  const [editTopicGroupFavourite, setEditTopicGroupFavourite] = useState(false);
  /** Music group edit: musical genre (type is always Playlist). */
  const [editTopicGroupGenre, setEditTopicGroupGenre] = useState('');
  const [editTopicCoverFile, setEditTopicCoverFile] = useState<File | null>(null);
  const [editTopicCoverPreview, setEditTopicCoverPreview] = useState<string | null>(null);
  const [editTopicCoverUploading, setEditTopicCoverUploading] = useState(false);
  const editTopicCoverInputRef = useRef<HTMLInputElement>(null);
  const [expandedArticleIds, setExpandedArticleIds] = useState<Set<string>>(new Set());
  const [removeConfirmArticleId, setRemoveConfirmArticleId] = useState<string | null>(null);
  /** Super Admin: OGP item (deleted by its creator) waiting for "Restore" confirmation. */
  const [restoreConfirm, setRestoreConfirm] = useState<{
    id: string;
    isGroup: boolean;
    title: string;
  } | null>(null);
  const [restoringOgp, setRestoringOgp] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [previewArticleId, setPreviewArticleId] = useState<string | null>(null);
  /** Creator username for the article currently shown in the preview modal ("by <username>"). */
  const [previewCreatorUsername, setPreviewCreatorUsername] = useState<string | null>(null);
  const [likesMap, setLikesMap] = useState<Record<string, { count: number; likedByMe: boolean }>>({});
  const [likeLoadingId, setLikeLoadingId] = useState<string | null>(null);
  const [globalNewsLoadingId, setGlobalNewsLoadingId] = useState<string | null>(null);
  const [sharedLibraryLoadingId, setSharedLibraryLoadingId] = useState<string | null>(null);
  /** Super admin (Exercises): show only OGPs shared into the Movesbook library by club admins. */
  const [showSharedInMovesbookLibraryOnly, setShowSharedInMovesbookLibraryOnly] = useState(false);
  const [featuredLoadingId, setFeaturedLoadingId] = useState<string | null>(null);
  const [showFeaturedInEvidence, setShowFeaturedInEvidence] = useState(true);
  const [showNewsHeadlines, setShowNewsHeadlines] = useState(true);
  const [viewingHeadlines, setViewingHeadlines] = useState(false);
  const [headlinesDisplayPicture, setHeadlinesDisplayPicture] = useState(true);
  const [viewCountOverrides, setViewCountOverrides] = useState<Record<string, number>>({});
  const [shareModalArticle, setShareModalArticle] = useState<ArticlePasted | null>(null);
  const ogpGridRef = useRef<HTMLDivElement>(null);
  const [ogpListMaxHeight, setOgpListMaxHeight] = useState<number | null>(null);
  const [sponsorSettings, setSponsorSettings] = useState<OgpSponsorSettings | null>(null);
  const [showSponsorsModal, setShowSponsorsModal] = useState(false);

  const sponsorOgpArticles = useMemo((): OgpSponsorSourceArticle[] => {
    const seen = new Set<string>();
    const list: OgpSponsorSourceArticle[] = [];
    for (const a of pasted) {
      if (a.isOgpGroup || a.deletedAt || !a.image || seen.has(a.id)) continue;
      seen.add(a.id);
      list.push({
        id: a.id,
        title: a.title || a.url || 'OGP News',
        image: a.image,
        url: a.url || '',
      });
    }
    return list.sort((x, y) => x.title.localeCompare(y.title, undefined, { sensitivity: 'base' }));
  }, [pasted]);

  const isNewsOgp = apiBase === '/api/news';

  useEffect(() => {
    if (typeof window === 'undefined' || !isNewsOgp) return;
    try {
      const stored = localStorage.getItem('ogpShowFeaturedInEvidence');
      if (stored === 'false') setShowFeaturedInEvidence(false);
      const headlinesStored = localStorage.getItem('ogpShowNewsHeadlines');
      if (headlinesStored === 'false') {
        setShowNewsHeadlines(false);
        setViewingHeadlines(false);
      }
    } catch {
      /* ignore */
    }
  }, [isNewsOgp]);

  useEffect(() => {
    if (typeof window === 'undefined' || !isExercise) return;
    try {
      setCardsPerRow(parseExerciseCardsPerRow(localStorage.getItem(EXERCISE_CARDS_PER_ROW_STORAGE_KEY)));
    } catch {
      /* ignore */
    }
  }, [isExercise]);

  const handleCardsPerRowChange = useCallback(
    (next: ExerciseCardsPerRow) => {
      setCardsPerRow(next);
      setCurrentPage(1);
      try {
        localStorage.setItem(EXERCISE_CARDS_PER_ROW_STORAGE_KEY, String(next));
      } catch {
        /* ignore */
      }
    },
    []
  );

  useEffect(() => {
    if (!isNewsOgp) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/news/ogp-sponsors');
        if (!res.ok) return;
        const data = (await res.json()) as OgpSponsorSettings;
        if (!cancelled && data && Array.isArray(data.groups)) {
          setSponsorSettings(data);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isNewsOgp]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const stored = localStorage.getItem('ogpHeadlinesDisplayPicture');
      if (stored === 'false') setHeadlinesDisplayPicture(false);
    } catch {
      /* ignore */
    }
  }, []);

  const handleHeadlinesDisplayPictureChange = useCallback((next: boolean) => {
    setHeadlinesDisplayPicture(next);
    try {
      localStorage.setItem('ogpHeadlinesDisplayPicture', next ? 'true' : 'false');
    } catch {
      /* ignore */
    }
  }, []);

  const handleShowFeaturedInEvidenceChange = useCallback((checked: boolean) => {
    setShowFeaturedInEvidence(checked);
    try {
      localStorage.setItem('ogpShowFeaturedInEvidence', checked ? 'true' : 'false');
    } catch {
      /* ignore */
    }
  }, []);

  const handleShowNewsHeadlinesChange = useCallback((checked: boolean) => {
    setShowNewsHeadlines(checked);
    if (!checked) setViewingHeadlines(false);
    try {
      localStorage.setItem('ogpShowNewsHeadlines', checked ? 'true' : 'false');
    } catch {
      /* ignore */
    }
  }, []);

  const toggleArticleExpanded = useCallback((articleId: string) => {
    setExpandedArticleIds((prev) => {
      const next = new Set(prev);
      if (next.has(articleId)) next.delete(articleId);
      else next.add(articleId);
      return next;
    });
  }, []);

  useEffect(() => {
    if (editTopicArticleId != null) {
      const article = pasted.find((a) => a.id === editTopicArticleId);
      const group = ogpNewsGroups.find((g) => g.id === editTopicArticleId);
      setEditTopicCoverFile(null);
      if (group) {
        setEditTopicValue(group.topic ?? 'News');
        setEditTopicDescription(group.customDescription ?? '');
        setEditTopicGroupName(group.name ?? '');
        setEditTopicGroupImage(group.coverImage || group.image || null);
        setEditTopicGroupFavourite(group.isFavourite === true);
        setEditTopicGroupGenre(group.genre ?? '');
      } else if (article) {
        setEditTopicValue(article.topic ?? 'News');
        setEditTopicDescription(article.customDescription ?? '');
        if (article.isOgpGroup) {
          setEditTopicGroupName(article.groupName || article.title || '');
          setEditTopicGroupImage(article.image || null);
          setEditTopicGroupFavourite(article.isFavourite === true);
          setEditTopicGroupGenre(article.genre ?? '');
        } else {
          setEditTopicGroupName('');
          setEditTopicGroupImage(null);
          setEditTopicGroupFavourite(false);
        }
      }
    } else {
      setEditTopicGroupName('');
      setEditTopicGroupImage(null);
      setEditTopicCoverFile(null);
      setEditTopicGroupFavourite(false);
      setEditTopicGroupGenre('');
    }
  }, [editTopicArticleId, pasted, ogpNewsGroups]);

  useEffect(() => {
    if (!editTopicCoverFile) {
      setEditTopicCoverPreview(null);
      return;
    }
    const url = URL.createObjectURL(editTopicCoverFile);
    setEditTopicCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [editTopicCoverFile]);

  useEffect(() => {
    if (copiedArticleId == null) return;
    const t = setTimeout(() => setCopiedArticleId(null), 1500);
    return () => clearTimeout(t);
  }, [copiedArticleId]);

  /** Super Admin: bring back an OGP item / group its creator deleted. */
  const confirmRestoreOgp = useCallback(async () => {
    if (!restoreConfirm) return;
    setRestoringOgp(true);
    setRestoreError(null);
    try {
      const token = typeof window !== 'undefined'
        ? (adminContext
            ? localStorage.getItem('adminToken') || localStorage.getItem('token')
            : localStorage.getItem('token'))
        : null;
      const path = restoreConfirm.isGroup
        ? `${apiBase}/ogp-groups/${encodeURIComponent(restoreConfirm.id)}/restore`
        : `${apiBase}/ogp/${encodeURIComponent(restoreConfirm.id)}/restore`;
      const res = await fetch(path, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setRestoreError(data.error || 'Failed to restore.');
        return;
      }
      setRestoreConfirm(null);
      onOgpRestored?.(restoreConfirm.id, restoreConfirm.isGroup);
    } catch {
      setRestoreError('Could not restore. Try again.');
    } finally {
      setRestoringOgp(false);
    }
  }, [restoreConfirm, adminContext, apiBase, onOgpRestored]);

  const fetchCreator = useCallback(async (entityId: string, isGroup: boolean) => {
    setCreatorLoading(true);
    setCreatorError(null);
    setCreatorInfo(null);
    try {
      const token = typeof window !== 'undefined'
        ? (adminContext ? localStorage.getItem('adminToken') : localStorage.getItem('token'))
        : null;
      const headers: HeadersInit = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
      const path = isGroup
        ? `${apiBase}/ogp-groups/${entityId}/creator`
        : `${apiBase}/ogp/${entityId}/creator`;
      const res = await fetch(path, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load creator');
      setCreatorInfo({
        name: data.name ?? null,
        email: data.email ?? null,
        username: data.username ?? null,
        gender: data.gender ?? null,
        country: data.country ?? null,
        telegramAccount: data.telegramAccount ?? null,
        image: data.image ?? null,
      });
    } catch (e) {
      setCreatorError(e instanceof Error ? e.message : 'Failed to load creator');
    } finally {
      setCreatorLoading(false);
    }
  }, [adminContext, apiBase]);

  const handleGlobalNewsToggle = useCallback(
    async (articleId: string, currentlyShared: boolean) => {
      if (!onToggleGlobalNews) return;
      setGlobalNewsLoadingId(articleId);
      try {
        await onToggleGlobalNews(articleId, !currentlyShared);
      } finally {
        setGlobalNewsLoadingId(null);
      }
    },
    [onToggleGlobalNews],
  );

  const handleSharedInMovesbookLibraryToggle = useCallback(
    async (articleId: string, currentlyShared: boolean) => {
      if (!onToggleSharedInMovesbookLibrary) return;
      setSharedLibraryLoadingId(articleId);
      try {
        await onToggleSharedInMovesbookLibrary(articleId, !currentlyShared);
      } finally {
        setSharedLibraryLoadingId(null);
      }
    },
    [onToggleSharedInMovesbookLibrary],
  );

  const canShareInMovesbookLibrary = useCallback(
    (a: ArticlePasted) =>
      isExercise &&
      !a.isOgpGroup &&
      canEditAsCreator(a) &&
      !!onToggleSharedInMovesbookLibrary &&
      isClubAccountUserType(currentUserType ?? ''),
    [isExercise, canEditAsCreator, onToggleSharedInMovesbookLibrary, currentUserType],
  );

  const handleFeaturedToggle = useCallback(
    async (articleId: string, patch: { isFeatured?: boolean; displayInEvidence?: boolean }) => {
      if (!onToggleOgpFeatured) return;
      setFeaturedLoadingId(articleId);
      try {
        await onToggleOgpFeatured(articleId, patch);
      } finally {
        setFeaturedLoadingId(null);
      }
    },
    [onToggleOgpFeatured],
  );

  useEffect(() => {
    if (creatorModalArticleId != null) {
      const isGroup = ogpNewsGroups.some((g) => g.id === creatorModalArticleId);
      fetchCreator(creatorModalArticleId, isGroup);
    }
  }, [creatorModalArticleId, fetchCreator, ogpNewsGroups]);

  // When preview modal opens, fetch creator username for "by <username>" display.
  useEffect(() => {
    if (previewArticleId == null) {
      setPreviewCreatorUsername(null);
      return;
    }
    const isGroup = ogpNewsGroups.some((g) => g.id === previewArticleId);
    const token = typeof window !== 'undefined'
      ? (adminContext ? localStorage.getItem('adminToken') : localStorage.getItem('token'))
      : null;
    const headers: HeadersInit = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    const path = isGroup
      ? `${apiBase}/ogp-groups/${previewArticleId}/creator`
      : `${apiBase}/ogp/${previewArticleId}/creator`;
    fetch(path, { headers })
      .then((res) => {
        if (!res.ok) {
          setPreviewCreatorUsername(null);
          return;
        }
        return res.json();
      })
      .then((data) => {
        if (data && data.username != null && data.username !== '') {
          setPreviewCreatorUsername(data.username);
        } else {
          setPreviewCreatorUsername(null);
        }
      })
      .catch(() => setPreviewCreatorUsername(null));
  }, [previewArticleId, adminContext, apiBase, ogpNewsGroups]);

  useEffect(() => {
    const needsOptions =
      (settingsArticleId != null || showSimulationModal) &&
      (!settingsOptions || !Array.isArray(settingsOptions.sports));
    if (!needsOptions) return;
    const empty = { userTypes: [], countries: [], languages: [], sports: [] };
    const token =
      typeof window !== 'undefined'
        ? adminContext
          ? localStorage.getItem('adminToken')
          : localStorage.getItem('token')
        : null;
    const headers: HeadersInit = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    fetch('/api/news/ogp-settings-options', { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) {
          setSettingsOptions(empty);
          return;
        }
        setSettingsOptions({
          userTypes: data.userTypes ?? [],
          countries: data.countries ?? [],
          languages: data.languages ?? [],
          sports: data.sports ?? [],
        });
      })
      .catch(() => setSettingsOptions(empty));
  }, [settingsArticleId, showSimulationModal, settingsOptions, adminContext]);

  useEffect(() => {
    setCurrentPage(1);
    setPostedByFilter('none');
    setViewingOgpGroup(null);
    // User-inserted topic: default to "All" (no Recent/Playlist/… library filter).
    if (!isMusic) return;
    const isUserInserted =
      activeTopic === ALL_USER_SECTORS ||
      (!!activeTopic &&
        (topicNamesCreatedByNormalUsers.includes(activeTopic) ||
          !!userInsertedTopics?.some((t) => t.name === activeTopic)));
    if (isUserInserted) {
      setMusicLibraryNav(null);
    }
    // Only reset library nav when the selected topic changes, not when topic lists refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- topicNames*/userInsertedTopics used as snapshot for the new activeTopic
  }, [activeTopic, activeMusicalGenre, isMusic, globalNewsOnly, pendingGlobalOnly]);

  /** Keep group session in sync when groups are refreshed from the API. */
  useEffect(() => {
    if (!viewingOgpGroup) return;
    const updated = ogpNewsGroups.find((g) => g.id === viewingOgpGroup.id);
    if (updated) setViewingOgpGroup(updated);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-sync when the groups list changes
  }, [ogpNewsGroups]);

  const exitOgpGroupView = useCallback(() => {
    setViewingOgpGroup(null);
    setCurrentPage(1);
  }, []);

  const openOgpGroupView = useCallback(
    (groupFeed: ArticlePasted) => {
      if (!groupFeed.isOgpGroup) return;
      const fromApi = ogpNewsGroups.find((g) => g.id === groupFeed.id);
      const group: OgpNewsGroupCard = fromApi ?? {
        id: groupFeed.id,
        name: groupFeed.groupName || groupFeed.title || 'Group',
        topic: groupFeed.topic ?? 'News',
        savedAt: groupFeed.savedAt ?? new Date().toISOString(),
        memberCount: groupFeed.memberCount ?? groupFeed.memberIds?.length ?? 0,
        memberIds: groupFeed.memberIds ?? [],
        userId: groupFeed.userId,
        creatorUsername: groupFeed.creatorUsername,
        creatorName: groupFeed.creatorName,
        creatorCountry: groupFeed.creatorCountry,
        createdByCurrentUser: groupFeed.createdByCurrentUser,
        title: groupFeed.title,
        image: groupFeed.image,
        description: groupFeed.description,
        url: groupFeed.url,
        customDescription: groupFeed.customDescription,
        deletedAt: groupFeed.deletedAt,
        visibility: groupFeed.visibility,
      };
      setViewingOgpGroup(group);
      setIsAddingToGroup(false);
      setViewSelectedOnly(false);
      setSelectedForGroupIds([]);
      setCurrentPage(1);
    },
    [ogpNewsGroups]
  );

  useEffect(() => {
    if (!isAddingToGroup && !viewingOgpGroup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (viewingOgpGroup && !showCreateGroupModal) {
        exitOgpGroupView();
        return;
      }
      if (isAddingToGroup && !showCreateGroupModal) {
        setIsAddingToGroup(false);
        setViewSelectedOnly(false);
        setSelectedForGroupIds([]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAddingToGroup, showCreateGroupModal, viewingOgpGroup, exitOgpGroupView]);

  const byTopic = useMemo(() => {
    let base: ArticlePasted[];
    if (activeTopic === ALL_SUPER_ADMIN) {
      // Super admin "All" – show only OGPs created by super admin across all topics.
      base = pasted.filter((a) => a.createdBySuperAdmin);
    } else if (!activeTopic || activeTopic === ALL_TOPICS) {
      base = pasted;
    } else if (activeTopic === ALL_USER_SECTORS && topicNamesCreatedByNormalUsers.length > 0) {
      base = pasted.filter((a) => topicNamesCreatedByNormalUsers.includes(a.topic ?? ''));
    } else {
      base = pasted.filter((a) => (a.topic ?? 'News') === activeTopic);
    }
    if (globalNewsOnly) base = base.filter((a) => a.inGlobalNews === true);
    if (pendingGlobalOnly) base = base.filter((a) => a.globalShareStatus === 'pending');

    const isAllOrDefaultTopic =
      !activeTopic ||
      activeTopic === ALL_TOPICS ||
      (NEWS_TOPICS as readonly string[]).includes(activeTopic);

    if (viewerScopedOgpList) {
      return base;
    }

    // OGP Exercises (non–super-admin): own + Movesbook/super-admin + Global Exercises only.
    // Other users' exercises appear only after super-admin promotes them via Share in Global Exercises.
    if (isExercise && !isSuperAdmin) {
      return base.filter((a) => {
        if (canEditAsCreator(a)) return true;
        if (a.deletedAt) return false;
        if (!isNotExpired(a)) return false;
        return a.createdBySuperAdmin === true || a.inGlobalNews === true;
      });
    }

    // Events: the API already returns only the user's own events and the Global ones they may see.
    if (isEvents && !adminContext) return base;

    // In "All" and 7 default topics:
    // - For the current creator (canEditAsCreator): always show all their own OGPs (including expired / no settings / deleted).
    // - For other users' OGPs: hide those with no News Setting and hide expired ones.
    // - Exception: when isSuperAdmin, show all OGPs (expired, no settings, deleted) for the selected topic.
    if (isAllOrDefaultTopic && !isSuperAdmin) {
      return base.filter((a) => {
        if (canEditAsCreator(a)) return true;
        return hasAnyVisibilitySettings(a) && isNotExpired(a);
      });
    }

    // For other topics (e.g. custom): normal users only see OGPs with settings or their own; admin/creator see all.
    if (!adminContext && !canDeleteOgp) {
      return base.filter((a) => canEditAsCreator(a) || hasAnyVisibilitySettings(a));
    }

    return base;
  }, [
    pasted,
    activeTopic,
    topicNamesCreatedByNormalUsers,
    adminContext,
    canDeleteOgp,
    isSuperAdmin,
    isExercise,
    isEvents,
    viewerScopedOgpList,
    canEditAsCreator,
    globalNewsOnly,
    pendingGlobalOnly,
  ]);

  /**
   * True when the current UI should allow filtering to "my" OGPs.
   * Previously this was limited to "All" and the default topics; now we allow it
   * for any topic whenever we know the current user id.
   */
  const canFilterByMyOgNews = !!currentUserId;
  const deletedFilterLabel = isSuperAdmin
    ? 'Show deleted'
    : showDeletedByMeLabel
      ? 'Show deleted by me'
      : 'Show also deleted';

  /** True when a topic from “Topics inserted by users” (or All users' topics) is selected. */
  const viewingUserInsertedTopic = useMemo(
    () =>
      activeTopic === ALL_USER_SECTORS ||
      (!!activeTopic &&
        (topicNamesCreatedByNormalUsers.includes(activeTopic) ||
          !!userInsertedTopics?.some((t) => t.name === activeTopic))),
    [activeTopic, topicNamesCreatedByNormalUsers, userInsertedTopics]
  );

  /** Super-admin default: "my country". Viewing a user's topic / view-as-user: "user country". */
  const postedByCountryLabel = useMemo(() => {
    const viewingAsUser = !!showOnlyMyOgNewsLabelUsername?.trim();
    return viewingAsUser || viewingUserInsertedTopic
      ? 'posted by user country'
      : 'posted by my country';
  }, [showOnlyMyOgNewsLabelUsername, viewingUserInsertedTopic]);

  /** Simulation (or view-as) is active — radio stays on and poster filters stay hidden. */
  const isVisibleByThisUserActive =
    visibleByThisUser || viewerScopedOgpList || !!simulationViewer;

  const toggleVisibleByThisUser = useCallback(
    (checked: boolean) => {
      // View-as-user mode keeps this on until "Back to Super Admin page".
      if (viewerScopedOgpList) return;
      if (checked) {
        setVisibleByThisUser(true);
        setPostedByFilter('none');
        setViewSelectedOnly(false);
        setCurrentPage(1);
        setShowSimulationModal(true);
        return;
      }
      setVisibleByThisUser(false);
      setSimulationViewer(null);
      setShowSimulationModal(false);
      setCurrentPage(1);
    },
    [viewerScopedOgpList]
  );

  /** Keep parent header checkbox in sync when simulation is applied/cancelled. */
  useEffect(() => {
    onVisibleByThisUserActiveChange?.(isVisibleByThisUserActive);
  }, [isVisibleByThisUserActive, onVisibleByThisUserActiveChange]);

  useEffect(() => {
    onRegisterVisibleByThisUserToggle?.(toggleVisibleByThisUser);
  }, [onRegisterVisibleByThisUserToggle, toggleVisibleByThisUser]);

  const simulationModalTitle = isMusic
    ? 'OGP Music Simulation Setting'
    : isExercise
      ? 'OGP Exercise Simulation Setting'
      : 'OGP News Simulation Setting';
  const simulationSaveLabel = isMusic
    ? 'Show music for these users'
    : isExercise
      ? 'Show exercises for these users'
      : 'Show news for these users';
  /** Hide poster-filter radios/checkboxes when “visible by this user” is on. */
  const hidePosterFiltersWhenVisibleByUser = isVisibleByThisUserActive;
  const showVisibleByThisUserRadio =
    isSuperAdmin && !viewingOgpGroup && !hideVisibleByThisUserControl;

  const filtered = useMemo(() => {
    const applyArticleFilters = (source: ArticlePasted[]) => {
      let list = source;
      // When "Club Global & other clubs" is off, hide other clubs' OGPs only.
      // Do NOT hide this club's own items that are also in Club Global News (inClubGlobalNews) —
      // they must stay in their topic/list position; only-Global ones (inClubFeed false) are hidden.
      if (
        enableClubGlobalAndOtherClubsToggle &&
        !showClubGlobalAndOtherClubs &&
        postedByFilter !== 'clubGlobalNews'
      ) {
        list = list.filter((a) => a.isFromOtherClub !== true && a.inClubFeed !== false);
      }
      if (postedByFilter === 'me' && canFilterByMyOgNews) {
        list = list.filter(canEditAsCreator);
      } else if (postedByFilter === 'movesbook') {
        list = list.filter((a) => a.createdBySuperAdmin === true);
      } else if (postedByFilter === 'myCountry') {
        const myCountry = (currentUserCountry ?? '').trim().toLowerCase();
        list = list.filter((a) => {
          const creatorCountry = (a.creatorCountry ?? '').trim().toLowerCase();
          return !!myCountry && !!creatorCountry && creatorCountry === myCountry;
        });
      } else if (postedByFilter === 'clubGlobalNews') {
        list = list.filter((a) => a.inClubGlobalNews === true);
      }
      // Super-admin OGP Exercises: hide user-created by default; “OGP exercises shared” shows shared ones.
      // While “Visible by user” is on, All OGPs / Movesbook / Users replaces that default.
      if (isExercise && isSuperAdmin && !viewerScopedOgpList) {
        if (showSharedInMovesbookLibraryOnly) {
          list = list.filter((a) => a.sharedInMovesbookLibrary === true);
        } else if (ogpAudienceScope && isVisibleByThisUserActive) {
          list = list.filter((a) => matchesOgpAudienceScope(a, ogpAudienceScope));
        } else if (postedByFilter === 'none') {
          list = list.filter((a) => a.createdBySuperAdmin === true);
        }
      }
      if (isSuperAdmin) {
        if (excludeExpiredAndDeleted) {
          // Hide soft-deleted and past-expiry OGPs (items with no expiry stay visible).
          list = list.filter((a) => !a.deletedAt && isNotExpired(a));
        } else if (showExpired || showDeletedTemporarily) {
          // Each checked box adds its items: Show expired + Show deleted = expired OR deleted.
          list = list.filter(
            (a) =>
              (showExpired && isPastExpired(a) && !a.deletedAt) ||
              (showDeletedTemporarily && !!a.deletedAt)
          );
        } else if (globalNewsOnly || pendingGlobalOnly) {
          // Users never get deleted items in the global feed.
          list = list.filter((a) => !a.deletedAt);
        }
      } else {
        list = list.filter((a) => {
          if (canEditAsCreator(a)) {
            if (a.deletedAt) return showDeletedTemporarily;
            // Creator's own OGPs: hide expired unless "Show also expired" is checked.
            if (!showExpired && hasExpirationDateSet(a) && !isNotExpired(a)) {
              return false;
            }
            return true;
          }
          const isActive = isActiveForNormalUser(a, isEvents);
          const includeExpired = showExpired && isPastExpired(a) && !a.deletedAt;
          const includeDeleted =
            showDeletedTemporarily && !!a.deletedAt && !showDeletedByMeLabel;
          return isActive || includeExpired || includeDeleted;
        });
      }
      if (showOnlyLiked) {
        list = list.filter((a) => (likesMap[a.id]?.count ?? 0) >= 1);
      }
      if (selectedSport) {
        list = list.filter((a) => (a.topic ?? '').toLowerCase() === selectedSport.toLowerCase());
      }
      if (selectedLanguage) {
        // Match "Language used" from Add OGP / Add Music (languageCode),
        // not visibility languages from the Setting modal.
        // Music may list several languages ("en,it") — match any of them.
        list = list.filter((a) => languageCodesInclude(a.languageCode, selectedLanguage));
      }
      if (isExercise && selectedEquipment) {
        list = list.filter((a) => a.sportEquipment === selectedEquipment);
      }
      if (simulationViewer) {
        list = list.filter((a) => isVisibleToSimulatedViewer(a, simulationViewer));
      }
      if (
        isMusic &&
        activeMusicalGenre != null &&
        activeMusicalGenre.trim() !== ''
      ) {
        list = list.filter((a) => (a.genre ?? '').trim() === activeMusicalGenre.trim());
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        list = list.filter(
          (a) =>
            (a.title || '').toLowerCase().includes(q) ||
            (a.exercise?.exerciseName || '').toLowerCase().includes(q) ||
            Object.values(a.exercise?.translations ?? {}).some(
              (text) =>
                text.title.toLowerCase().includes(q) ||
                ogpDescriptionPlainText(text.description).toLowerCase().includes(q)
            ) ||
            ogpDescriptionPlainText(null, a.description).toLowerCase().includes(q) ||
            (a.url || '').toLowerCase().includes(q) ||
            ogpDescriptionPlainText(a.customDescription).toLowerCase().includes(q) ||
            (a.groupName || '').toLowerCase().includes(q)
        );
      }
      return list;
    };

    // Music: apply library-nav filters to the article base (registrationType / favourites / recent).
    let articleBase = byTopic;
    if (isMusic) {
      const registrationTypeByNav: Partial<Record<MusicLibraryNavKey, string>> = {
        playlist: 'Playlist',
        songs: 'Song',
        albums: 'Album',
      };
      if (musicLibraryNav === 'favourites') {
        // Normal users: only their own favourited OGPs.
        // Superadmin (e.g. viewing a user-inserted topic): show all favourited items in scope.
        articleBase = byTopic.filter(
          (a) =>
            a.isFavourite === true &&
            (isSuperAdmin || canEditAsCreator(a))
        );
      } else if (musicLibraryNav === 'recent') {
        const oneMonthAgo = new Date();
        oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);
        const cutoff = oneMonthAgo.getTime();
        articleBase = byTopic.filter((a) => {
          if (!a.savedAt) return false;
          const t = new Date(a.savedAt).getTime();
          return !Number.isNaN(t) && t >= cutoff;
        });
      } else if (musicLibraryNav && registrationTypeByNav[musicLibraryNav]) {
        const wanted = registrationTypeByNav[musicLibraryNav];
        articleBase = byTopic.filter((a) => (a.registrationType ?? '').trim() === wanted);
      }
    }

    // Group session: show only OGP items that belong to the selected group.
    if (viewingOgpGroup) {
      const byId = new Map(pasted.filter((a) => !a.isOgpGroup).map((a) => [a.id, a]));
      const members = viewingOgpGroup.memberIds
        .map((id) => byId.get(id))
        .filter((a): a is ArticlePasted => a != null);
      return applyArticleFilters(members);
    }

    // Add-to-group mode: select singles (across topics when View selected is on).
    if (isAddingToGroup) {
      if (viewSelectedOnly) {
        const selectedSet = new Set(selectedForGroupIds);
        const selectedArticles = pasted.filter((a) => !a.isOgpGroup && selectedSet.has(a.id));
        return applyArticleFilters(selectedArticles);
      }
      return applyArticleFilters(byTopic.filter((a) => !a.isOgpGroup));
    }

    // Show / hide: each checked box shows its type, an unchecked box hides it
    // (Single News, Groups of News; Exercises also Playlist). All unchecked → nothing shown.
    // hideOgpGroups (club shared OGP News): always singles only, never groups.
    const typeTogglesActive = !hideOgpGroups;
    const showSingles = !typeTogglesActive || showSingleNews;
    const showPlaylists = !typeTogglesActive || !isExercise || showPlaylistExercises;
    const showArticles = isExercise ? showSingles || showPlaylists : showSingles;
    const showGroups = typeTogglesActive && showGroupsOfNews;

    let articles: ArticlePasted[] = [];
    if (showArticles) {
      let singles = articleBase.filter((a) => !a.isOgpGroup);
      if (isExercise && !(showSingles && showPlaylists)) {
        singles = singles.filter((a) =>
          isExerciseOgpPlaylistTypology(a.typology) ? showPlaylists : showSingles
        );
      }
      articles = applyArticleFilters(singles);
    }

    let groups: ArticlePasted[] = [];
    if (showGroups) {
      let groupSource = ogpNewsGroups;
      if (activeTopic === ALL_SUPER_ADMIN) {
        groupSource = [];
      } else if (!activeTopic || activeTopic === ALL_TOPICS) {
        // all topics
      } else if (activeTopic === ALL_USER_SECTORS && topicNamesCreatedByNormalUsers.length > 0) {
        groupSource = groupSource.filter((g) => topicNamesCreatedByNormalUsers.includes(g.topic));
      } else if (activeTopic) {
        groupSource = groupSource.filter((g) => g.topic === activeTopic);
      }
      if (selectedSport) {
        groupSource = groupSource.filter((g) => g.topic.toLowerCase() === selectedSport.toLowerCase());
      }
      groups = groupSource.map(groupToFeedItem);
      if (isMusic && musicLibraryNav === 'favourites') {
        // Music → Favourites: favourite groups too (same rule as favourite singles).
        groups = groups.filter((a) => a.isFavourite === true && (isSuperAdmin || canEditAsCreator(a)));
      } else if (isMusic && (musicLibraryNav === 'songs' || musicLibraryNav === 'albums')) {
        // A group of OG Music is always a Playlist → not under Songs / Albums.
        groups = [];
      }
      if (isMusic && activeMusicalGenre != null && activeMusicalGenre.trim() !== '') {
        groups = groups.filter((a) => (a.genre ?? '').trim() === activeMusicalGenre.trim());
      }
      if (isExercise && selectedEquipment) {
        // A group is shown when at least one of its exercises uses the selected equipment.
        const matching = new Set(
          pasted.filter((a) => a.sportEquipment === selectedEquipment).map((a) => a.id)
        );
        groups = groups.filter((a) => a.memberIds?.some((id) => matching.has(id)));
      }
      if (globalNewsOnly) groups = groups.filter((a) => a.inGlobalNews === true);
      if (pendingGlobalOnly) groups = groups.filter((a) => a.globalShareStatus === 'pending');
      if (
        enableClubGlobalAndOtherClubsToggle &&
        !showClubGlobalAndOtherClubs &&
        postedByFilter !== 'clubGlobalNews'
      ) {
        // Same as articles: other-club shares only; keep promoted Club Global items.
        groups = groups.filter((a) => a.isFromOtherClub !== true && a.inClubFeed !== false);
      }
      if (postedByFilter === 'me' && canFilterByMyOgNews) {
        groups = groups.filter(canEditAsCreator);
      } else if (postedByFilter === 'movesbook') {
        // Same rule as single OGPs: groups created by a Super Admin account.
        groups = groups.filter((a) => a.createdBySuperAdmin === true);
      } else if (postedByFilter === 'clubGlobalNews') {
        groups = groups.filter((a) => a.inClubGlobalNews === true);
      }
      // Same All OGPs / Movesbook / Users scope as single exercises while “Visible by user” is on.
      if (
        isExercise &&
        isSuperAdmin &&
        !viewerScopedOgpList &&
        ogpAudienceScope &&
        isVisibleByThisUserActive &&
        !showSharedInMovesbookLibraryOnly
      ) {
        groups = groups.filter((a) => matchesOgpAudienceScope(a, ogpAudienceScope));
      }
      // Mirror article deleted/expired visibility for groups.
      if (isSuperAdmin) {
        if (excludeExpiredAndDeleted) {
          groups = groups.filter((a) => !a.deletedAt && isNotExpired(a));
        } else if (showExpired || showDeletedTemporarily) {
          // Each checked box adds its items: Show expired + Show deleted = expired OR deleted.
          groups = groups.filter(
            (a) =>
              (showExpired && isPastExpired(a) && !a.deletedAt) ||
              (showDeletedTemporarily && !!a.deletedAt)
          );
        } else {
          groups = groups.filter((a) => !a.deletedAt);
        }
      } else {
        groups = groups.filter((a) => {
          if (canEditAsCreator(a)) {
            if (a.deletedAt) return showDeletedTemporarily;
            if (!showExpired && hasExpirationDateSet(a) && !isNotExpired(a)) {
              return false;
            }
            return true;
          }
          const isActive = isActiveForNormalUser(a, isEvents);
          const includeExpired = showExpired && isPastExpired(a) && !a.deletedAt;
          const includeDeleted =
            showDeletedTemporarily && !!a.deletedAt && !showDeletedByMeLabel;
          return isActive || includeExpired || includeDeleted;
        });
      }
      if (showOnlyLiked) {
        groups = groups.filter((a) => (likesMap[a.id]?.count ?? 0) >= 1);
      }
      if (simulationViewer) {
        groups = groups.filter((a) => isVisibleToSimulatedViewer(a, simulationViewer));
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        groups = groups.filter(
          (a) =>
            (a.groupName || '').toLowerCase().includes(q) ||
            (a.title || '').toLowerCase().includes(q) ||
            ogpDescriptionPlainText(null, a.description).toLowerCase().includes(q) ||
            ogpDescriptionPlainText(a.customDescription).toLowerCase().includes(q)
        );
      }
    }

    return [...groups, ...articles];
  }, [
    byTopic,
    pasted,
    ogpNewsGroups,
    isEvents,
    search,
    selectedSport,
    selectedLanguage,
    selectedEquipment,
    postedByFilter,
    currentUserCountry,
    excludeExpiredAndDeleted,
    showExpired,
    showDeletedTemporarily,
    canFilterByMyOgNews,
    showDeletedByMeLabel,
    showOnlyLiked,
    likesMap,
    isSuperAdmin,
    canEditAsCreator,
    isMusic,
    isExercise,
    simulationViewer,
    activeMusicalGenre,
    musicLibraryNav,
    showSingleNews,
    showPlaylistExercises,
    showGroupsOfNews,
    hideOgpGroups,
    isAddingToGroup,
    viewSelectedOnly,
    selectedForGroupIds,
    enableClubGlobalAndOtherClubsToggle,
    showClubGlobalAndOtherClubs,
    viewingOgpGroup,
    activeTopic,
    topicNamesCreatedByNormalUsers,
    viewerScopedOgpList,
    showSharedInMovesbookLibraryOnly,
    ogpAudienceScope,
    isVisibleByThisUserActive,
    globalNewsOnly,
    pendingGlobalOnly,
  ]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    const label = (a: ArticlePasted) =>
      a.isOgpGroup
        ? a.groupName || a.title || a.url || ''
        : exerciseCardTexts(a, displayLanguage || currentLanguage).title || '';

    list.sort((a, b) => {
      // Groups of News always before single NEWS.
      const aGroup = a.isOgpGroup ? 0 : 1;
      const bGroup = b.isOgpGroup ? 0 : 1;
      if (aGroup !== bGroup) return aGroup - bGroup;

      if (showOnlyLiked) {
        return (likesMap[b.id]?.count ?? 0) - (likesMap[a.id]?.count ?? 0);
      }

      // Expired filter: newest expiration date first (then newest savedAt).
      if (showExpired) {
        const expA = getExpiresAtMs(a);
        const expB = getExpiresAtMs(b);
        if (expA != null && expB != null && expA !== expB) return expB - expA;
        if (expA != null && expB == null) return -1;
        if (expA == null && expB != null) return 1;
        return new Date(b.savedAt ?? 0).getTime() - new Date(a.savedAt ?? 0).getTime();
      }

      // Alphabetical within each type (group name / article title).
      const alpha = label(a).localeCompare(label(b), undefined, { sensitivity: 'base' });
      if (sortOrder === 'alpha-desc') return -alpha;
      if (sortOrder === 'date-desc') {
        return new Date(b.savedAt ?? 0).getTime() - new Date(a.savedAt ?? 0).getTime();
      }
      if (sortOrder === 'date-asc') {
        return new Date(a.savedAt ?? 0).getTime() - new Date(b.savedAt ?? 0).getTime();
      }
      // Default and alpha-asc: A–Z
      return alpha;
    });
    return list;
  }, [filtered, sortOrder, showOnlyLiked, likesMap, showExpired, displayLanguage, currentLanguage]);

  const featuredArticles = useMemo(() => {
    if (!isNewsOgp || viewingOgpGroup || isAddingToGroup) return [];
    return sorted.filter(
      (a) =>
        !a.isOgpGroup &&
        a.isFeatured === true &&
        a.displayInEvidence !== false &&
        !a.deletedAt,
    );
  }, [sorted, isNewsOgp, viewingOgpGroup, isAddingToGroup]);

  const featuredIdSet = useMemo(
    () => new Set(featuredArticles.map((a) => a.id)),
    [featuredArticles],
  );

  const showFeaturedHero =
    isNewsOgp &&
    !viewingOgpGroup &&
    !isAddingToGroup &&
    !viewingHeadlines &&
    featuredArticles.length > 0 &&
    showFeaturedInEvidence;

  const headlinesArticles = useMemo(() => {
    if (!isNewsOgp || viewingOgpGroup || isAddingToGroup) return [];
    return sorted.filter((a) => !a.isOgpGroup && !a.deletedAt);
  }, [sorted, isNewsOgp, viewingOgpGroup, isAddingToGroup]);

  const showHeadlinesPanel =
    isNewsOgp &&
    !viewingOgpGroup &&
    !isAddingToGroup &&
    !viewingHeadlines &&
    showNewsHeadlines &&
    headlinesArticles.length > 0;

  const feedSponsorGroups = useMemo(
    () => activeSponsorGroups(sponsorSettings),
    [sponsorSettings],
  );

  const showSponsors =
    isNewsOgp &&
    !viewingOgpGroup &&
    !isAddingToGroup &&
    !viewingHeadlines &&
    feedSponsorGroups.length > 0;

  const getHeadlineViewCount = useCallback(
    (article: ArticlePasted) => viewCountOverrides[article.id] ?? article.viewCount ?? 0,
    [viewCountOverrides],
  );

  const handleRecordOgpView = useCallback(
    async (articleId: string) => {
      const token =
        typeof window !== 'undefined'
          ? adminContext
            ? localStorage.getItem('adminToken')
            : localStorage.getItem('token')
          : null;
      if (!token) return;
      try {
        const res = await fetch(`${apiBase}/ogp/${articleId}/view`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data && typeof data.viewCount === 'number') {
          setViewCountOverrides((prev) => ({ ...prev, [articleId]: data.viewCount }));
        }
      } catch {
        /* ignore */
      }
    },
    [adminContext, apiBase],
  );

  /** Same as OGP News grid: click title/source opens the preview popup (not the external URL). */
  const handleOpenHeadlineArticle = useCallback(
    (article: ArticlePasted) => {
      if (article.isOgpGroup) {
        openOgpGroupView(article);
        return;
      }
      void handleRecordOgpView(article.id);
      setPreviewArticleId(article.id);
    },
    [handleRecordOgpView, openOgpGroupView],
  );

  const gridSorted = useMemo(() => {
    if (!showFeaturedHero) return sorted;
    return sorted.filter((a) => !featuredIdSet.has(a.id));
  }, [sorted, showFeaturedHero, featuredIdSet]);

  const sponsoredPages = useMemo(() => {
    if (!showSponsors || feedSponsorGroups.length === 0) return null;
    return paginateWithSponsors(
      gridSorted,
      rowsPerPage,
      effectiveCardsPerRow,
      feedSponsorGroups.map((g) => ({
        groupId: g.id,
        startRow: g.startRow,
        intervalRows: g.intervalRows,
        sponsorCols: maxSponsorCols(g.sponsors),
      })),
      // Featured News and News Headlines (2 columns each) open every page's first row.
      (showFeaturedHero ? 2 : 0) + (showHeadlinesPanel ? 2 : 0),
    );
  }, [
    showSponsors,
    feedSponsorGroups,
    gridSorted,
    rowsPerPage,
    effectiveCardsPerRow,
    showFeaturedHero,
    showHeadlinesPanel,
  ]);

  // Headlines expanded view: Top Stories stay fixed; toolbar paginates the list below.
  const headlinesListCount = Math.max(0, headlinesArticles.length - TOP_STORIES_COUNT);
  const totalPages = Math.max(
    1,
    viewingHeadlines
      ? Math.ceil(headlinesListCount / Math.max(1, rowsPerPage))
      : sponsoredPages
        ? sponsoredPages.length
        : Math.ceil(gridSorted.length / itemsPerPage),
  );
  const start = (currentPage - 1) * itemsPerPage;

  // Clamp current page when total pages shrinks (e.g. after filter or items-per-page change)
  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [totalPages, currentPage]);

  const paginated = useMemo(
    () => gridSorted.slice(start, start + itemsPerPage),
    [gridSorted, start, itemsPerPage]
  );

  const pageCells: SponsoredPageCell<ArticlePasted>[] = useMemo(() => {
    if (sponsoredPages) {
      return sponsoredPages[currentPage - 1] ?? [];
    }
    return paginated.map((item) => ({ kind: 'news' as const, item }));
  }, [sponsoredPages, currentPage, paginated]);

  // OGP list height = row1 + row2 + row3 (measure first element of row 4 relative to grid)
  const updateOgpListMaxHeight = useCallback(() => {
    const grid = ogpGridRef.current;
    if (!grid || typeof document === 'undefined') return;
    const count = grid.children.length;
    if (count === 0) {
      setOgpListMaxHeight(null);
      return;
    }
    const computed = getComputedStyle(grid);
    const colCount = computed.gridTemplateColumns.split(' ').filter(Boolean).length || 1;
    const firstOfRow4Index = colCount * 3;
    if (count <= firstOfRow4Index) {
      setOgpListMaxHeight(null);
      return;
    }
    const firstOfRow4 = grid.children[firstOfRow4Index];
    if (firstOfRow4 && firstOfRow4 instanceof HTMLElement) {
      // Measure relative to the grid so we get true "height of 3 rows" regardless of offsetParent
      const gridRect = grid.getBoundingClientRect();
      const row4Rect = firstOfRow4.getBoundingClientRect();
      const heightOfThreeRows = row4Rect.top - gridRect.top;
      setOgpListMaxHeight(Math.max(1, heightOfThreeRows));
    }
  }, []);

  useLayoutEffect(() => {
    updateOgpListMaxHeight();
  }, [paginated.length, effectiveCardsPerRow, updateOgpListMaxHeight]);

  useEffect(() => {
    const grid = ogpGridRef.current;
    if (!grid) return;
    const ro = new ResizeObserver(updateOgpListMaxHeight);
    ro.observe(grid);
    // When card content (e.g. images) loads, row heights can change; observe first child to re-measure
    if (grid.firstElementChild) ro.observe(grid.firstElementChild);
    return () => ro.disconnect();
  }, [updateOgpListMaxHeight]);

  const pageNumbers = useMemo(() => {
    let from = Math.max(1, currentPage - Math.floor(MAX_PAGE_BUTTONS / 2));
    let to = Math.min(totalPages, from + MAX_PAGE_BUTTONS - 1);
    if (to - from + 1 < MAX_PAGE_BUTTONS) from = Math.max(1, to - MAX_PAGE_BUTTONS + 1);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  }, [currentPage, totalPages]);

  const allArticleIdsKey = useMemo(() => byTopic.map((a) => a.id).join(','), [byTopic]);
  const allGroupIdsKey = useMemo(
    () => ogpNewsGroups.map((g) => g.id).join(','),
    [ogpNewsGroups]
  );

  useEffect(() => {
    if (!allArticleIdsKey && !allGroupIdsKey) {
      setLikesMap({});
      return;
    }
    const token = typeof window !== 'undefined'
      ? (adminContext ? localStorage.getItem('adminToken') : localStorage.getItem('token'))
      : null;
    const headers: HeadersInit = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    const controller = new AbortController();
    const fetches: Promise<Record<string, { count: number; likedByMe: boolean }>>[] = [];
    if (allArticleIdsKey) {
      fetches.push(
        fetch(`${apiBase}/ogp/likes?ids=${allArticleIdsKey}`, { headers, signal: controller.signal })
          .then((r) => r.json())
          .then((data) => (data && typeof data === 'object' && !data.error ? data : {}))
      );
    }
    if (allGroupIdsKey) {
      fetches.push(
        fetch(`${apiBase}/ogp-groups/likes?ids=${allGroupIdsKey}`, {
          headers,
          signal: controller.signal,
        })
          .then((r) => r.json())
          .then((data) => (data && typeof data === 'object' && !data.error ? data : {}))
      );
    }
    Promise.all(fetches)
      .then((parts) => {
        const merged: Record<string, { count: number; likedByMe: boolean }> = {};
        for (const part of parts) Object.assign(merged, part);
        setLikesMap(merged);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLikesMap({});
      });
    return () => controller.abort();
  }, [allArticleIdsKey, allGroupIdsKey, adminContext, apiBase]);

  const handleLikeClick = useCallback(async (entityId: string, isGroup = false) => {
    const token = typeof window !== 'undefined'
      ? (adminContext ? localStorage.getItem('adminToken') : localStorage.getItem('token'))
      : null;
    if (!token) return;
    setLikeLoadingId(entityId);
    try {
      const headers: HeadersInit = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      const path = isGroup
        ? `${apiBase}/ogp-groups/${entityId}/like`
        : `${apiBase}/ogp/${entityId}/like`;
      const res = await fetch(path, { method: 'POST', headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update like');
      setLikesMap((prev) => ({
        ...prev,
        [entityId]: { count: data.count ?? 0, likedByMe: data.liked ?? false },
      }));
    } catch {
      // keep previous state on error
    } finally {
      setLikeLoadingId(null);
    }
  }, [adminContext, apiBase]);

  const hasOgpAuthToken =
    typeof window !== 'undefined' &&
    !!(adminContext ? localStorage.getItem('adminToken') : localStorage.getItem('token'));

  /** Share in My Clubs + Share in Movesbook for all. */
  const renderUserShareButtons = useCallback(
    (a: ArticlePasted) => {
      if (isMusic || isExercise) return null;
      const clubShareKind = a.isOgpGroup ? 'ogp-group' : 'ogp';
      const movesbookShareKind = isEvents ? (a.isOgpGroup ? 'event-group' : 'event') : clubShareKind;
      return (
        <>
          {showShareInMyClubsButton ? (
            <ShareInMyClubsButtonIfClub
              userType={currentUserType}
              kind={clubShareKind}
              itemId={a.id}
              itemTitle={
                a.isOgpGroup
                  ? (a.groupName ?? a.title ?? null)
                  : (a.title ?? a.customDescription ?? null)
              }
              adminUsername={clubAdminUsername ?? undefined}
              sharedClubIds={a.sharedClubIds}
              onSharedChange={(clubIds) => onArticleSharedClubIdsChange?.(a.id, clubIds)}
              onShareChanges={(changes) => onArticleClubShareChanges?.(a.id, changes)}
            />
          ) : null}
          {movesbookShareFor === 'all' || (movesbookShareFor === 'own' && canEditAsCreator(a)) ? (
            <MovesbookShareButton
              kind={movesbookShareKind}
              itemId={a.id}
              item={a}
              authorId={a.userId}
              viewerId={currentUserId}
              onChanged={(patch) => onMovesbookShareChange?.(a.id, patch)}
            />
          ) : null}
        </>
      );
    },
    [
      isMusic,
      isExercise,
      isEvents,
      showShareInMyClubsButton,
      currentUserType,
      clubAdminUsername,
      onArticleSharedClubIdsChange,
      onArticleClubShareChanges,
      movesbookShareFor,
      canEditAsCreator,
      currentUserId,
      onMovesbookShareChange,
    ],
  );

  const renderArticleActions = useCallback(
    (a: ArticlePasted, opts?: { dense?: boolean; singleRow?: boolean }) => {
      const canEdit = canEditAsCreator(a);
      const canManage = canDeleteOgp || canEdit;
      return (
        <OgpArticleActionBar
          article={a}
          likes={likesMap[a.id]}
          likeLoading={likeLoadingId === a.id}
          likeDisabled={!hasOgpAuthToken}
          onLike={() => handleLikeClick(a.id, !!a.isOgpGroup)}
          onShare={() => setShareModalArticle(a)}
          viewCount={a.isOgpGroup ? 0 : getHeadlineViewCount(a)}
          showGlobalNewsButton={
            showGlobalNewsButton && !isMusic && !!onToggleGlobalNews
          }
          globalNewsLoading={globalNewsLoadingId === a.id}
          onToggleGlobalNews={() => void handleGlobalNewsToggle(a.id, a.inGlobalNews === true)}
          globalFeedLabel={globalFeedLabel}
          showShareInMovesbookLibraryButton={canShareInMovesbookLibrary(a)}
          shareInMovesbookLibraryLoading={sharedLibraryLoadingId === a.id}
          onToggleShareInMovesbookLibrary={() =>
            void handleSharedInMovesbookLibraryToggle(
              a.id,
              a.sharedInMovesbookLibrary === true,
            )
          }
          extraSocialButtons={renderUserShareButtons(a)}
          canEditAsCreator={canEdit}
          canManage={canManage}
          readOnly={superAdminReadOnlyOgpActions}
          isExpanded={expandedArticleIds.has(a.id)}
          onToggleExpand={() => toggleArticleExpanded(a.id)}
          onEdit={() => {
            if (!canEdit) return;
            if (usesFullEdit && onEditPasted && !a.isOgpGroup) {
              onEditPasted(a);
              return;
            }
            setEditTopicArticleId(a.id);
          }}
          editDisabled={
            !canEdit ||
            (usesFullEdit && onEditPasted && !a.isOgpGroup
              ? false
              : a.isOgpGroup
                ? !onUpdateOgpNewsGroup
                : !onUpdatePastedTopic)
          }
          editTitle={
            canEdit
              ? usesFullEdit && onEditPasted && !a.isOgpGroup
                ? fullEditTitle
                : a.isOgpGroup
                  ? 'Change group topic (creator only)'
                  : 'Change topic (creator only)'
              : 'Only the creator can change this'
          }
          onCopyLink={() => {
            const shareUrl = getArticleShareUrl(a, isMusic ? 'music' : 'news');
            if (shareUrl) {
              navigator.clipboard?.writeText(shareUrl).then(() => setCopiedArticleId(a.id));
            }
          }}
          linkCopied={copiedArticleId === a.id}
          onViewCreator={() => setCreatorModalArticleId(a.id)}
          showMbOnUserButton={isSuperAdmin && !!a.createdBySuperAdmin}
          onSettings={() => {
            if (canManage) setSettingsArticleId(a.id);
          }}
          settingsDisabled={
            (a.isOgpGroup ? !onUpdateOgpNewsGroupSettings : !onUpdatePastedSettings) || !canManage
          }
          onDelete={() => {
            if (canManage) setRemoveConfirmArticleId(a.id);
          }}
          deleteDisabled={
            (a.isOgpGroup ? !onRemoveOgpNewsGroup : !onRemovePasted) || !canManage
          }
          showMbInsteadOfDelete={!!a.createdBySuperAdmin && !canManage}
          dense={opts?.dense}
          singleRow={opts?.singleRow}
        />
      );
    },
    [
      canEditAsCreator,
      canDeleteOgp,
      likesMap,
      likeLoadingId,
      hasOgpAuthToken,
      handleLikeClick,
      getHeadlineViewCount,
      showGlobalNewsButton,
      isMusic,
      onToggleGlobalNews,
      globalNewsLoadingId,
      handleGlobalNewsToggle,
      canShareInMovesbookLibrary,
      sharedLibraryLoadingId,
      handleSharedInMovesbookLibraryToggle,
      renderUserShareButtons,
      superAdminReadOnlyOgpActions,
      expandedArticleIds,
      toggleArticleExpanded,
      usesFullEdit,
      fullEditTitle,
      globalFeedLabel,
      onEditPasted,
      onUpdateOgpNewsGroup,
      onUpdatePastedTopic,
      copiedArticleId,
      isSuperAdmin,
      onUpdateOgpNewsGroupSettings,
      onUpdatePastedSettings,
      onRemoveOgpNewsGroup,
      onRemovePasted,
    ],
  );

  return (
    <div className="mt-6 min-w-0 w-full">
      {/* Toolbar - Search, Filter, Pagination (red area from second picture) */}
      <div className="rounded-xl border border-gray-200 overflow-hidden mb-4 min-w-0">
        {/* Row 1: Search, Highlight, next, prev, Select Sport, Language, Show */}
        <div className="bg-red-800 flex flex-wrap items-center gap-2 p-3">
          <div className="flex items-center bg-gray-700 rounded border border-gray-600 flex-1 min-w-[140px] max-w-[200px]">
            <Search className="w-4 h-4 text-gray-400 ml-2 flex-shrink-0" />
            <input
              type="text"
              placeholder={t('news_search_placeholder_ogp')}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
              }}
              onKeyDown={(e) => e.key === 'Enter' && setCurrentPage(1)}
              className="bg-transparent text-white placeholder-gray-400 px-2 py-1.5 text-sm w-full outline-none"
              aria-label="Search OGP articles"
            />
          </div>
          <button
            type="button"
            onClick={() => setHighlightMatches((m) => !m)}
            className={`px-3 py-1.5 rounded text-sm font-medium ${
              highlightMatches
                ? 'bg-amber-400 text-amber-900 hover:bg-amber-500'
                : 'bg-white text-gray-800 hover:bg-gray-100'
            }`}
            title={highlightMatches ? 'Hide highlights' : 'Highlight search matches in results'}
            aria-pressed={highlightMatches}
          >
            {t('news_highlight')}
          </button>
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            className="px-3 py-1.5 bg-white text-gray-800 rounded text-sm font-medium hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('news_next_ogp')}
          </button>
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            className="px-3 py-1.5 bg-white text-gray-800 rounded text-sm font-medium hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('news_prev')}
          </button>
          <select
            value={selectedSport}
            onChange={(e) => {
              setSelectedSport(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-1.5 bg-white text-gray-800 rounded text-sm border border-gray-300"
            aria-label={t('news_select')}
          >
            <option value="">{t('news_select')}</option>
            {sortedTopics.map((topic) => (
              <option key={topic} value={topic}>
                {translateTopic(topic)}
              </option>
            ))}
          </select>
          <select
            value={selectedLanguage}
            onChange={(e) => {
              setSelectedLanguage(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-1.5 bg-white text-gray-800 rounded text-sm border border-gray-300"
            aria-label={t('news_language_ogp')}
          >
            <option value="">{t('news_language')}</option>
            {sortedLanguages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name}
              </option>
            ))}
          </select>
          {isExercise && (
            <select
              value={selectedEquipment}
              onChange={(e) => {
                setSelectedEquipment(e.target.value);
                setCurrentPage(1);
              }}
              className="px-3 py-1.5 bg-white text-gray-800 rounded text-sm border border-gray-300"
              aria-label="Type of equipments"
            >
              <option value="">Type of equipments</option>
              {EXERCISE_EQUIPMENT_TYPES.map((equipment) => (
                <option key={equipment} value={equipment}>
                  {equipmentLabel(equipment, currentLanguage)}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setCurrentPage(1)}
            className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded text-sm font-medium"
            title={t('news_show')}
          >
            {t('news_show')}
          </button>
        </div>
        {/* Row 2: Rows per page (+ Exercises cards/row display mode), Prev, page numbers, Next */}
        <div className="bg-gray-100 flex flex-wrap items-center gap-2 p-3 border-t border-gray-200">
          <select
            value={rowsPerPage}
            onChange={(e) => {
              setRowsPerPage(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="px-2 py-1.5 bg-white text-gray-800 rounded text-sm border border-gray-300"
            aria-label={t('news_rows')}
          >
            {ROWS_PER_PAGE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <span className="text-xs text-gray-500 hidden sm:inline">{t('news_rows')}</span>
          {isExercise && (
            <>
              <select
                value={cardsPerRow}
                onChange={(e) => handleCardsPerRowChange(parseExerciseCardsPerRow(e.target.value))}
                className="px-2 py-1.5 bg-white text-gray-800 rounded text-sm border border-gray-300"
                aria-label="OGP exercises per row"
                title="Display mode: cards per row"
              >
                {EXERCISE_CARDS_PER_ROW_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n} / row
                  </option>
                ))}
              </select>
              <span className="text-xs text-gray-500 hidden sm:inline">per row</span>
            </>
          )}
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            className="px-3 py-1.5 bg-amber-100 text-amber-900 rounded text-sm font-medium hover:bg-amber-200 disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label={t('btn_previous')}
          >
            {t('news_prev')}
          </button>
          {pageNumbers.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setCurrentPage(n)}
              className={`min-w-[32px] px-2 py-1.5 rounded text-sm font-medium ${
                currentPage === n
                  ? 'bg-gray-800 text-white'
                  : 'bg-white text-gray-800 border border-gray-300 hover:bg-gray-100'
              }`}
              aria-label={currentPage === n ? `Page ${n} (current)` : `Page ${n}`}
              aria-current={currentPage === n ? 'page' : undefined}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage >= totalPages}
            className="px-3 py-1.5 bg-amber-100 text-amber-900 rounded text-sm font-medium hover:bg-amber-200 disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label={t('btn_next')}
          >
            {t('news_next_ogp')}
          </button>
          {/* Single / Playlist / Groups — after pagination, before topic title */}
          {!viewingOgpGroup && (
            <div className="flex items-center gap-3 flex-shrink-0 ml-1">
              <label
                className={`flex items-center gap-1.5 select-none ${
                  isAddingToGroup || hideOgpGroups
                    ? 'cursor-not-allowed opacity-80'
                    : 'cursor-pointer'
                }`}
              >
                <input
                  type="checkbox"
                  checked={hideOgpGroups || isAddingToGroup ? true : showSingleNews}
                  disabled={isAddingToGroup || hideOgpGroups}
                  onChange={(e) => {
                    if (isAddingToGroup || hideOgpGroups) return;
                    setShowSingleNews(e.target.checked);
                    setCurrentPage(1);
                  }}
                  className="w-4 h-4 rounded border-gray-400 accent-green-600 disabled:cursor-not-allowed"
                  title={`Show or hide ${singleLabel}`}
                  aria-label={singleLabel}
                />
                <span className="text-sm text-gray-900 whitespace-nowrap">{singleLabel}</span>
              </label>
              {isExercise && !isAddingToGroup && !hideOgpGroups && (
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showPlaylistExercises}
                    onChange={(e) => {
                      setShowPlaylistExercises(e.target.checked);
                      setCurrentPage(1);
                    }}
                    className="w-4 h-4 rounded border-gray-400 accent-green-600"
                    title="Show or hide Playlist"
                    aria-label="Playlist"
                  />
                  <span className="text-sm text-gray-900 whitespace-nowrap">Playlist</span>
                </label>
              )}
              {!isAddingToGroup && !hideOgpGroups && (
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showGroupsOfNews}
                    onChange={(e) => {
                      setShowGroupsOfNews(e.target.checked);
                      setCurrentPage(1);
                    }}
                    className="w-4 h-4 rounded border-gray-400 accent-green-600"
                    title={`Show or hide ${groupsLabel}`}
                    aria-label={groupsLabel}
                  />
                  <span className="text-sm text-gray-900 whitespace-nowrap">{groupsLabel}</span>
                </label>
              )}
            </div>
          )}
          {/* OGP topic name - centered; z-index + overflow so the username link stays above siblings and receives clicks */}
          <div className="flex-1 flex justify-center items-center min-w-0 px-2 relative z-[1] overflow-visible">
            <div className="font-normal text-xl text-center inline-flex flex-wrap items-baseline justify-center gap-x-0.5 min-w-0 max-w-full relative overflow-visible">
              {renderActiveTopicHeading('light')}
            </div>
          </div>
          {isMusic && (
            <div className="flex items-center gap-2 flex-shrink-0">
              <label
                htmlFor="musical-genre-select"
                className="text-sm font-medium text-blue-700 whitespace-nowrap"
              >
                Musical genre
              </label>
              <select
                id="musical-genre-select"
                value={selectedMusicalGenre}
                onChange={(e) => {
                  const value = e.target.value;
                  onMusicalGenreSelect?.(value === ALL_MUSICAL_GENRES ? null : value);
                  setCurrentPage(1);
                }}
                className="px-2 py-1.5 bg-white text-gray-800 rounded text-sm border border-gray-300 min-w-[7.5rem]"
                aria-label="Musical genre"
              >
                {musicalGenreOptions.map((genre) => (
                  <option key={genre} value={genre}>
                    {genre}
                  </option>
                ))}
              </select>
            </div>
          )}
          {/* Group session: Exit returns to all OGP items. Music places Exit on the dark header. */}
          {viewingOgpGroup && !isMusic ? (
            <button
              type="button"
              onClick={exitOgpGroupView}
              className="ml-auto flex-shrink-0 px-6 py-2 rounded-md border border-gray-400 bg-gradient-to-b from-gray-100 to-gray-300 text-sm font-semibold text-gray-900 hover:from-gray-200 hover:to-gray-400 shadow-sm"
              title={`Exit group and show all ${ogpLabel}`}
              aria-label="Exit group view"
            >
              Exit
            </button>
          ) : viewingHeadlines ? (
            <button
              type="button"
              onClick={() => setViewingHeadlines(false)}
              className="ml-auto flex-shrink-0 px-6 py-2 rounded-md border border-gray-400 bg-gradient-to-b from-gray-100 to-gray-300 text-sm font-semibold text-gray-900 hover:from-gray-200 hover:to-gray-400 shadow-sm"
              title="Back to OGP News"
              aria-label="Exit news headlines"
            >
              Exit
            </button>
          ) : onAddClick != null && !superAdminReadOnlyOgpActions ? (
              <div className="flex items-end gap-3 flex-shrink-0 ml-auto">
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-sm text-gray-900 leading-tight">Single</span>
                  <button
                    type="button"
                    onClick={onAddClick}
                    disabled={addButtonDisabled}
                    className={`flex items-center justify-center w-10 h-10 rounded-lg border transition-colors ${
                      addButtonDisabled
                        ? 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
                        : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
                    }`}
                    title={
                      addButtonDisabled
                        ? isExercise &&
                          (currentUserType ?? '').toUpperCase() === 'ATHLETE'
                          ? 'Athletes cannot create OGP exercises'
                          : 'Select a topic to add an article'
                        : 'Add single article'
                    }
                    aria-label="Add single article"
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                </div>
                {!hideOgpGroups && (
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-sm text-gray-900 leading-tight whitespace-nowrap">
                    {isAddingToGroup ? 'Add to a group' : 'Add to a group'}
                  </span>
                  {isAddingToGroup ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const minForGroup = isMusic ? 2 : 1;
                          if (selectedForGroupIds.length < minForGroup) {
                            window.alert(
                              isMusic
                                ? `Select at least two ${ogpLabel} items to save a group.`
                                : `Select at least one ${ogpLabel} to save a group.`
                            );
                            return;
                          }
                          setGroupSaveError(null);
                          setGroupNameConflict(false);
                          setShowCreateGroupModal(true);
                        }}
                        className="flex items-center justify-center min-w-[3.25rem] h-10 px-3 rounded-lg border border-gray-300 bg-white text-red-600 text-sm font-semibold hover:bg-gray-50"
                        title={
                          isMusic
                            ? `Select at least two ${ogpLabel} items to save as a group`
                            : `Save selected ${ogpLabel} as a group`
                        }
                        aria-label="Save group"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingToGroup(false);
                          setViewSelectedOnly(false);
                          setSelectedForGroupIds([]);
                          setShowCreateGroupModal(false);
                          setGroupSaveError(null);
                          setGroupNameConflict(false);
                          setCurrentPage(1);
                        }}
                        className="flex items-center justify-center min-w-[3.25rem] h-10 px-3 rounded-lg border border-gray-400 bg-gradient-to-b from-gray-100 to-gray-300 text-sm font-semibold text-gray-900 hover:from-gray-200 hover:to-gray-400 shadow-sm"
                        title="Exit and abort group creation"
                        aria-label="Exit group creation"
                      >
                        Exit
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        // Add-to-group mode lists singles on its own path; keep the user's
                        // Single / Groups show-hide choices for when they exit.
                        setIsAddingToGroup(true);
                        setViewSelectedOnly(false);
                        setSelectedForGroupIds([]);
                        setViewingOgpGroup(null);
                        setCurrentPage(1);
                      }}
                      disabled={
                        superAdminReadOnlyOgpActions ||
                        (isExercise &&
                          (currentUserType ?? '').toUpperCase() === 'ATHLETE')
                      }
                      className={`flex items-center justify-center gap-0.5 min-w-[3.25rem] h-10 px-2 rounded-lg border transition-colors ${
                        superAdminReadOnlyOgpActions ||
                        (isExercise &&
                          (currentUserType ?? '').toUpperCase() === 'ATHLETE')
                          ? 'border-gray-200 bg-gray-100 text-gray-400 cursor-not-allowed'
                          : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
                      }`}
                      title={
                        isExercise &&
                        (currentUserType ?? '').toUpperCase() === 'ATHLETE'
                          ? 'Athletes cannot create OGP exercises'
                          : 'Add to a group'
                      }
                      aria-label="Add to a group"
                    >
                      <Plus className="w-4 h-4" strokeWidth={2.5} />
                      <Plus className="w-4 h-4" strokeWidth={2.5} />
                      <Plus className="w-4 h-4" strokeWidth={2.5} />
                    </button>
                  )}
                </div>
                )}
                {isExercise && isSuperAdmin && !viewerScopedOgpList ? (
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-sm text-gray-900 leading-tight whitespace-nowrap">
                      OGP exercises shared
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSharedInMovesbookLibraryOnly((prev) => {
                          const next = !prev;
                          if (next) setPostedByFilter('none');
                          return next;
                        });
                        setCurrentPage(1);
                      }}
                      className={`flex items-center justify-center min-w-[3.25rem] h-10 px-3 rounded-lg border transition-colors ${
                        showSharedInMovesbookLibraryOnly
                          ? 'border-teal-500 bg-teal-50 text-teal-700 hover:bg-teal-100'
                          : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
                      }`}
                      title={
                        showSharedInMovesbookLibraryOnly
                          ? 'Showing OGP exercises shared in Movesbook library (click to clear)'
                          : 'Show only OGP exercises shared in Movesbook library'
                      }
                      aria-label="OGP exercises shared"
                      aria-pressed={showSharedInMovesbookLibraryOnly}
                    >
                      <Library className="w-5 h-5" />
                    </button>
                  </div>
                ) : null}
              </div>
          ) : null}
        </div>
      </div>

      {/* Pasted - OGP cards in a grid (multiple per row); max 3 rows visible, scroll when more */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden min-w-0 w-full">
        <div
          className={`bg-gray-800 text-white px-3 sm:px-4 py-2 ${
            apiBase === '/api/music'
              ? 'flex flex-col-reverse gap-2'
              : 'flex flex-wrap items-center gap-x-3 gap-y-2'
          }`}
        >
          {isMusic ? (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center w-full gap-2 min-h-[36px]">
              <div className="justify-self-start font-semibold inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                {viewingOgpGroup ? (
                  <>
                    <button
                      type="button"
                      onClick={exitOgpGroupView}
                      className="flex-shrink-0 px-3 py-1 rounded-md border border-gray-400 bg-gradient-to-b from-gray-100 to-gray-300 text-sm font-semibold text-gray-900 hover:from-gray-200 hover:to-gray-400 shadow-sm"
                      title={`Exit group and show all ${ogpLabel}`}
                      aria-label="Exit group view"
                    >
                      Exit
                    </button>
                    <span className="text-white truncate">
                      GROUP of{' '}
                      <span className="text-lime-300 uppercase tracking-wide">
                        {viewingOgpGroup.name}
                      </span>
                    </span>
                  </>
                ) : (
                  renderActiveTopicHeading('dark')
                )}
              </div>
              <nav
                className="flex items-center justify-center gap-x-2 sm:gap-x-3 gap-y-1 flex-nowrap"
                aria-label="Music library views"
              >
                {/* "All" (no library filter) — shown for every account, super admin included. */}
                <button
                  type="button"
                  onClick={() => {
                    setMusicLibraryNav(null);
                    setCurrentPage(1);
                  }}
                  className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-1 rounded text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                    musicLibraryNav === null
                      ? 'bg-white/20 text-white'
                      : 'text-white/90 hover:text-white hover:bg-white/10'
                  }`}
                  aria-pressed={musicLibraryNav === null}
                  aria-label="All"
                  title={
                    viewingUserInsertedTopic
                      ? 'Show all OGPs for this user topic'
                      : 'Show all OGPs'
                  }
                >
                  <span>All</span>
                </button>
                {MUSIC_LIBRARY_NAV.map(({ key, label, icon: Icon }) => {
                  const isActive = musicLibraryNav === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setMusicLibraryNav((prev) => (prev === key ? null : key));
                        setCurrentPage(1);
                      }}
                      className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 py-1 rounded text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'text-white/90 hover:text-white hover:bg-white/10'
                      }`}
                      aria-pressed={isActive}
                      aria-label={label}
                    >
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" strokeWidth={1.75} aria-hidden />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>
              <div className="justify-self-end flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSortOrder((s) => (s === 'alpha-asc' ? 'alpha-desc' : 'alpha-asc'))}
                  className={`p-2 rounded-lg transition-colors ${
                    !showOnlyLiked && (sortOrder === 'alpha-asc' || sortOrder === 'alpha-desc')
                      ? 'bg-amber-500 text-amber-900'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                  title={sortOrder === 'alpha-asc' ? 'Sort A–Z (click for Z–A)' : sortOrder === 'alpha-desc' ? 'Sort Z–A (click for A–Z)' : 'Sort by title'}
                  aria-label="Sort alphabetically"
                >
                  <ArrowDownAZ className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder((s) => (s === 'date-desc' ? 'date-asc' : 'date-desc'))}
                  className={`p-2 rounded-lg transition-colors ${
                    !showOnlyLiked && (sortOrder === 'date-desc' || sortOrder === 'date-asc')
                      ? 'bg-amber-500 text-amber-900'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                  title={sortOrder === 'date-desc' ? 'Newest first (click for oldest)' : 'Oldest first (click for newest)'}
                  aria-label="Sort by date"
                >
                  <Clock className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowOnlyLiked((v) => !v);
                    setCurrentPage(1);
                  }}
                  className={`p-2 rounded-lg transition-colors ${
                    showOnlyLiked
                      ? 'bg-amber-500 text-amber-900'
                      : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                  }`}
                  title={showOnlyLiked ? 'Show all articles' : 'Show only OGPs with ≥1 like, sorted most liked first'}
                  aria-pressed={showOnlyLiked}
                  aria-label="Show only OGPs with at least one like, sorted by most liked"
                >
                  <ThumbsUp className="w-5 h-5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="font-semibold inline-flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0 shrink-0">
              {viewingOgpGroup ? (
                <>
                  <span className="text-white">GROUP of</span>
                  <span className="text-lime-300 uppercase tracking-wide">
                    {viewingOgpGroup.name}
                  </span>
                </>
              ) : viewingHeadlines ? (
                <span className="text-white">News Headlines</span>
              ) : (
                renderActiveTopicHeading('dark')
              )}
              {isSuperAdmin && !viewingOgpGroup && (
                <label className="flex items-center gap-2 cursor-pointer select-none font-normal">
                  <input
                    type="radio"
                    name="exclude-expired-deleted"
                    checked={excludeExpiredAndDeleted}
                    onChange={() => {
                      setExcludeExpiredAndDeleted(true);
                      setCurrentPage(1);
                    }}
                    onClick={() => {
                      if (excludeExpiredAndDeleted) {
                        setExcludeExpiredAndDeleted(false);
                        setCurrentPage(1);
                      }
                    }}
                    className="w-4 h-4 border-gray-300 text-cyan-600 focus:ring-cyan-500"
                    aria-label="Exclude expired & deleted"
                  />
                  <span className="text-white text-sm whitespace-nowrap">
                    Exclude expired & deleted
                  </span>
                </label>
              )}
            </div>
          )}
          <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0 ${apiBase === '/api/music' ? 'w-full justify-center' : 'ml-auto'}`}>
            {apiBase === '/api/music' && isSuperAdmin && (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="radio"
                  name="exclude-expired-deleted"
                  checked={excludeExpiredAndDeleted}
                  onChange={() => {
                    setExcludeExpiredAndDeleted(true);
                    setCurrentPage(1);
                  }}
                  onClick={() => {
                    if (excludeExpiredAndDeleted) {
                      setExcludeExpiredAndDeleted(false);
                      setCurrentPage(1);
                    }
                  }}
                  className="w-4 h-4 border-gray-300 text-cyan-600 focus:ring-cyan-500"
                  aria-label="Exclude expired & deleted"
                />
                <span className="text-white text-sm whitespace-nowrap">
                  Exclude expired & deleted
                </span>
              </label>
            )}
            {showVisibleByThisUserRadio && (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="radio"
                  name="visible-by-this-user"
                  checked={isVisibleByThisUserActive}
                  onChange={() => toggleVisibleByThisUser(true)}
                  onClick={() => {
                    // Disable → exit simulation and restore the original OGP list.
                    if (isVisibleByThisUserActive) {
                      toggleVisibleByThisUser(false);
                    }
                  }}
                  className="w-4 h-4 border-gray-300 text-cyan-600 focus:ring-cyan-500"
                  aria-label="visible by this user"
                />
                <span className="text-white text-sm whitespace-nowrap">
                  visible by this user
                </span>
              </label>
            )}
            {!hidePosterFiltersWhenVisibleByUser && isAddingToGroup && !viewingOgpGroup && (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={viewSelectedOnly}
                  onChange={(e) => {
                    setViewSelectedOnly(e.target.checked);
                    setCurrentPage(1);
                  }}
                  className="w-4 h-4 rounded border-gray-300 accent-green-600"
                  aria-label="View selected"
                />
                <span className="text-green-300 text-sm whitespace-nowrap font-medium">
                  View selected
                </span>
              </label>
            )}
            {!hidePosterFiltersWhenVisibleByUser && showClubGlobalNewsFilter && sharedFeedClubId ? (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="radio"
                  name="posted-by-filter"
                  checked={postedByFilter === 'clubGlobalNews'}
                  onChange={() => {
                    setPostedByFilter('clubGlobalNews');
                    setCurrentPage(1);
                  }}
                  onClick={() => {
                    if (postedByFilter === 'clubGlobalNews') {
                      setPostedByFilter('none');
                      setCurrentPage(1);
                    }
                  }}
                  className="w-4 h-4 border-gray-300 text-cyan-600 focus:ring-cyan-500"
                  aria-label="Shared in Global News"
                />
                <span className="text-white text-sm whitespace-nowrap">
                  Shared in Global News
                </span>
              </label>
            ) : null}
            {!hidePosterFiltersWhenVisibleByUser && (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="radio"
                name="posted-by-filter"
                checked={postedByFilter === 'movesbook'}
                onChange={() => {
                  setPostedByFilter('movesbook');
                  setCurrentPage(1);
                }}
                onClick={() => {
                  // Allow clearing the radio group (back to "show all").
                  if (postedByFilter === 'movesbook') {
                    setPostedByFilter('none');
                    setCurrentPage(1);
                  }
                }}
                className="w-4 h-4 border-gray-300 text-cyan-600 focus:ring-cyan-500"
                aria-label="posted by Movesbook"
              />
              <span className="text-white text-sm whitespace-nowrap">
                posted by Movesbook
              </span>
            </label>
            )}
            {!hidePosterFiltersWhenVisibleByUser && (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="radio"
                name="posted-by-filter"
                checked={postedByFilter === 'myCountry'}
                onChange={() => {
                  setPostedByFilter('myCountry');
                  setCurrentPage(1);
                }}
                onClick={() => {
                  if (postedByFilter === 'myCountry') {
                    setPostedByFilter('none');
                    setCurrentPage(1);
                  }
                }}
                className="w-4 h-4 border-gray-300 text-cyan-600 focus:ring-cyan-500"
                aria-label={postedByCountryLabel}
              />
              <span className="text-white text-sm whitespace-nowrap">
                {postedByCountryLabel}
              </span>
            </label>
            )}
            {!hidePosterFiltersWhenVisibleByUser && canFilterByMyOgNews && (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="radio"
                  name="posted-by-filter"
                  checked={postedByFilter === 'me'}
                  onChange={() => {
                    setPostedByFilter('me');
                    setCurrentPage(1);
                  }}
                  onClick={() => {
                    if (postedByFilter === 'me') {
                      setPostedByFilter('none');
                      setCurrentPage(1);
                    }
                  }}
                  className="w-4 h-4 border-gray-300 text-cyan-600 focus:ring-cyan-500"
                  aria-label={
                    showOnlyMyOgNewsLabelUsername
                      ? `only posted by ${showOnlyMyOgNewsLabelUsername}`
                      : t('news_show_only_my_ogp')
                  }
                />
                <span className="text-white text-sm whitespace-nowrap">
                  {showOnlyMyOgNewsLabelUsername
                    ? `only posted by ${showOnlyMyOgNewsLabelUsername}`
                    : t('news_show_only_my_ogp')}
                </span>
              </label>
            )}
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showExpired}
                onChange={(e) => {
                  setShowExpired(e.target.checked);
                  setCurrentPage(1);
                }}
                className="w-4 h-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
                aria-label={isSuperAdmin ? 'Show expired' : 'Show also expired'}
              />
              <span className="text-yellow-300 text-sm whitespace-nowrap">
                {isSuperAdmin ? 'Show expired' : 'Show also expired'}
              </span>
            </label>
            {!hideDeletedFilter && (
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showDeletedTemporarily}
                onChange={(e) => {
                  setShowDeletedTemporarily(e.target.checked);
                  setCurrentPage(1);
                }}
                className="w-4 h-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
                aria-label={deletedFilterLabel}
              />
              <span className="text-yellow-300 text-sm whitespace-nowrap">
                {deletedFilterLabel}
              </span>
            </label>
            )}
            {isNewsOgp && (
              <>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showFeaturedInEvidence}
                    onChange={(e) => handleShowFeaturedInEvidenceChange(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-lime-400 focus:ring-lime-500"
                    aria-label="Display card"
                  />
                  <span className="text-lime-300 text-sm whitespace-nowrap font-medium">
                    Display card
                  </span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showNewsHeadlines}
                    onChange={(e) => handleShowNewsHeadlinesChange(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-lime-400 focus:ring-lime-500"
                    aria-label="Display headlines"
                  />
                  <span className="text-lime-300 text-sm whitespace-nowrap font-medium">
                    Display headlines
                  </span>
                </label>
              </>
            )}
            {enableClubGlobalAndOtherClubsToggle && (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showClubGlobalAndOtherClubs}
                  onChange={(e) => {
                    setShowClubGlobalAndOtherClubs(e.target.checked);
                    setCurrentPage(1);
                  }}
                  className="w-4 h-4 rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
                  aria-label="Show Club Global News and other clubs"
                  title="Show OGPs shared in Club Global News and in your other clubs"
                />
                <span
                  className="text-cyan-200 text-sm whitespace-nowrap font-medium"
                  title="Show OGPs shared in Club Global News and in your other clubs"
                >
                  Club Global &amp; other clubs
                </span>
              </label>
            )}
            {isSuperAdmin && isNewsOgp && !superAdminReadOnlyOgpActions && (
              <button
                type="button"
                onClick={() => setShowSponsorsModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500 text-amber-950 text-sm font-medium hover:bg-amber-400"
                title="Configure sponsored news"
              >
                <Megaphone className="w-4 h-4" />
                Sponsors
              </button>
            )}
            {apiBase !== '/api/music' && (
            <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSortOrder((s) => (s === 'alpha-asc' ? 'alpha-desc' : 'alpha-asc'))}
              className={`p-2 rounded-lg transition-colors ${
                !showOnlyLiked && (sortOrder === 'alpha-asc' || sortOrder === 'alpha-desc')
                  ? 'bg-amber-500 text-amber-900'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title={sortOrder === 'alpha-asc' ? 'Sort A–Z (click for Z–A)' : sortOrder === 'alpha-desc' ? 'Sort Z–A (click for A–Z)' : 'Sort by title'}
              aria-label="Sort alphabetically"
            >
              <ArrowDownAZ className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setSortOrder((s) => (s === 'date-desc' ? 'date-asc' : 'date-desc'))}
              className={`p-2 rounded-lg transition-colors ${
                !showOnlyLiked && (sortOrder === 'date-desc' || sortOrder === 'date-asc')
                  ? 'bg-amber-500 text-amber-900'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title={sortOrder === 'date-desc' ? 'Newest first (click for oldest)' : 'Oldest first (click for newest)'}
              aria-label="Sort by date"
            >
              <Clock className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowOnlyLiked((v) => !v);
                setCurrentPage(1);
              }}
              className={`p-2 rounded-lg transition-colors ${
                showOnlyLiked
                  ? 'bg-amber-500 text-amber-900'
                  : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
              }`}
              title={showOnlyLiked ? 'Show all articles' : 'Show only OGPs with ≥1 like, sorted most liked first'}
              aria-pressed={showOnlyLiked}
              aria-label="Show only OGPs with at least one like, sorted by most liked"
            >
              <ThumbsUp className="w-5 h-5" />
            </button>
            </div>
            )}
          </div>
        </div>
        <div className="p-4 min-h-0 flex flex-col">
          {filtered.length === 0 && !showFeaturedHero && !showHeadlinesPanel && !viewingHeadlines && !showSponsors ? (
            <p className="text-sm text-gray-500">
              {!viewingOgpGroup &&
              !isAddingToGroup &&
              !hideOgpGroups &&
              !showSingleNews &&
              !showGroupsOfNews &&
              !(isExercise && showPlaylistExercises)
                ? `${singleLabel} and ${groupsLabel} are hidden. Tick one of them to show it.`
                : viewingOgpGroup
                ? `No ${ogpLabel} in group "${viewingOgpGroup.name}".`
                : globalNewsOnly
                ? `No ${ogpLabel} put in Global here. Use the globe icon on an item to add it.`
                : pendingGlobalOnly
                ? `No ${ogpLabel} shared by the users waiting for Global here.`
                : activeTopic === ALL_TOPICS
                ? t('news_no_articles_all')
                : activeTopic === ALL_USER_SECTORS
                  ? "No articles in users' sectors."
                  : activeTopic === ALL_SUPER_ADMIN
                    ? 'No articles created by super admin.'
                    : activeTopic
                      ? t('news_no_articles_for_topic').replace('{topic}', translateTopic(activeTopic))
                      : t('news_no_articles_default')}
            </p>
          ) : viewingHeadlines ? (
            <div
              className="min-h-0 overflow-y-auto overscroll-contain"
              role="region"
              aria-label="News headlines"
            >
              <NewsHeadlinesExpandedView
                articles={headlinesArticles}
                getViewCount={getHeadlineViewCount}
                onOpenArticle={handleOpenHeadlineArticle}
                displayPicture={headlinesDisplayPicture}
                onDisplayPictureChange={handleHeadlinesDisplayPictureChange}
                renderActions={renderArticleActions}
                isArticleExpanded={(id) => expandedArticleIds.has(id)}
                page={currentPage}
                pageSize={rowsPerPage}
              />
            </div>
          ) : (
            <div
              className="min-h-0 overflow-y-auto overscroll-contain"
              style={ogpListMaxHeight != null ? { height: ogpListMaxHeight, maxHeight: ogpListMaxHeight, minHeight: ogpListMaxHeight } : undefined}
              role="region"
              aria-label="OGP articles list"
            >
              <div
                ref={ogpGridRef}
                className={`grid gap-4 w-full min-w-0 min-h-min ${
                  isExercise
                    ? exerciseOgpGridClass(cardsPerRow)
                    : 'grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]'
                }`}
              >
                {showFeaturedHero && (
                  <FeaturedNewsCard
                    articles={featuredArticles}
                    onPreview={(id) => setPreviewArticleId(id)}
                    onView={(id) => void handleRecordOgpView(id)}
                  />
                )}
                {showHeadlinesPanel && (
                  <NewsHeadlinesPanel
                    articles={headlinesArticles}
                    getViewCount={getHeadlineViewCount}
                    onViewMore={() => {
                      setCurrentPage(1);
                      setViewingHeadlines(true);
                    }}
                    onOpenArticle={handleOpenHeadlineArticle}
                    renderActions={renderArticleActions}
                    isArticleExpanded={(id) => expandedArticleIds.has(id)}
                  />
                )}
                {pageCells.map((cell, cellIndex) =>
                cell.kind === 'sponsor' ? ((groupId: string) => {
                  const group = feedSponsorGroups.find((g) => g.id === groupId);
                  if (!group) return null;
                  return (
                  <OgpSponsoredCard
                    key={`sponsor-${group.id}-${currentPage}-${cellIndex}`}
                    sponsors={group.sponsors}
                    delayMs={group.delayMs}
                  />
                  );
                })(cell.groupId) : cell.kind === 'news' ? ((a: ArticlePasted) => (
                <article
                  key={a.isOgpGroup ? `group-${a.id}` : a.id}
                  className={`border rounded-lg p-3 group flex flex-col min-w-0 relative h-full min-h-0 ${
                    a.isOgpGroup
                      ? 'border-2 border-blue-500 bg-sky-100 hover:bg-sky-100/90'
                      : a.deletedAt
                      ? 'border-amber-400 bg-amber-200 hover:bg-amber-300'
                      : isPastExpired(a)
                        ? 'border-[rgb(255,38,0)] bg-[rgb(255,38,0)]/10 hover:bg-[rgb(255,38,0)]/15'
                      : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <div className="relative z-10 flex-1 min-h-0 flex flex-col">
                    {isMusic && (() => {
                      // Music groups are always "Playlist" (registrationType from the API).
                      const typeHeader = musicRegistrationTypeHeader(a.registrationType);
                      if (!typeHeader && !a.isFavourite) return null;
                      return (
                        <div className="flex items-center justify-between gap-1.5 mb-1.5 flex-shrink-0 min-h-[1.25rem]">
                          {typeHeader ? (
                            <span className={`text-xs leading-none ${typeHeader.className}`}>
                              {typeHeader.label}
                            </span>
                          ) : (
                            <span />
                          )}
                          {a.isFavourite ? (
                            <Heart
                              className="w-3.5 h-3.5 text-red-500 fill-red-500 shrink-0 ml-auto"
                              aria-label="Favourite"
                            />
                          ) : null}
                        </div>
                      );
                    })()}
                    {isEvents && !a.isOgpGroup ? (
                      <a
                        href={a.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block w-full flex-shrink-0 pointer-events-auto rounded mb-2 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-inset"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRecordOgpView(a.id);
                        }}
                        aria-label={`Open event link: ${a.title || a.url}`}
                        title="Open the event link in a new tab"
                      >
                        <EventMedia
                          media={a.image}
                          className={`h-28 w-full rounded ${a.deletedAt ? 'opacity-75' : ''}`}
                        />
                      </a>
                    ) : playsInPanel(a) ? (
                      <button
                        type="button"
                        className="block w-full flex-shrink-0 pointer-events-auto rounded mb-2 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-inset"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRecordOgpView(a.id);
                          setPreviewArticleId(a.id);
                        }}
                        aria-label={`Play video: ${a.title || a.url}`}
                      >
                        <span
                          className={`relative block w-full rounded overflow-hidden bg-gray-800 ${exerciseOgpImageHeightClass(cardsPerRow)} ${a.deletedAt ? 'opacity-75' : ''}`}
                        >
                          {a.image ? (
                            <Image
                              src={a.image}
                              alt=""
                              fill
                              className="object-cover"
                              sizes={exerciseOgpImageSizes(cardsPerRow)}
                              unoptimized
                            />
                          ) : null}
                          <PlayCircle className="absolute inset-0 m-auto h-9 w-9 text-white/90 drop-shadow" aria-hidden />
                        </span>
                      </button>
                    ) : a.image && (
                      a.isOgpGroup ? (
                        <button
                          type="button"
                          className="block w-full flex-shrink-0 pointer-events-auto rounded mb-2 text-left focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-inset"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openOgpGroupView(a);
                          }}
                          aria-label={`Open group: ${a.groupName || a.title || 'Group'}`}
                        >
                          <span
                            className={`relative block w-full rounded overflow-hidden ${
                              isExercise ? exerciseOgpImageHeightClass(cardsPerRow) : 'h-28'
                            } ${a.deletedAt ? 'opacity-75' : ''}`}
                          >
                            <Image
                              src={a.image}
                              alt=""
                              fill
                              className="object-cover"
                              sizes={
                                isExercise
                                  ? exerciseOgpImageSizes(cardsPerRow)
                                  : '(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 16vw'
                              }
                              unoptimized
                            />
                          </span>
                        </button>
                      ) : (
                        <a
                          href={a.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block w-full flex-shrink-0 pointer-events-auto rounded mb-2 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-inset"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!a.isOgpGroup) void handleRecordOgpView(a.id);
                          }}
                          aria-label={`Open article: ${a.title || a.url}`}
                        >
                          <span
                            className={`relative block w-full rounded overflow-hidden ${
                              isExercise ? exerciseOgpImageHeightClass(cardsPerRow) : 'h-28'
                            } ${a.deletedAt ? 'opacity-75' : ''}`}
                          >
                            <Image
                              src={a.image}
                              alt=""
                              fill
                              className="object-cover"
                              sizes={
                                isExercise
                                  ? exerciseOgpImageSizes(cardsPerRow)
                                  : '(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 16vw'
                              }
                              unoptimized
                            />
                            {isMusic ? <YouTubePlaylistCountBadge url={a.url} /> : null}
                          </span>
                        </a>
                      )
                    )}
                    {/* OGP topic name + creator; for groups: topic on top, group name below */}
                    <div className="flex items-center gap-1 mb-1.5 flex-shrink-0">
                      <span
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-700 border border-gray-200 max-w-[70%] min-w-0"
                        title="Topic"
                      >
                        <Tag className="w-3 h-3 shrink-0" aria-hidden />
                        <span className="truncate">
                          {translateTopic(a.topic ?? 'News')}
                        </span>
                      </span>
                      <span className="ml-auto flex items-center gap-1.5 min-w-0 max-w-[55%] justify-end">
                        {(a.inClubGlobalNews === true || a.isFromOtherClub === true) &&
                          a.sharedClubUsername && (
                            <span
                              className="text-[11px] text-teal-700 font-medium whitespace-nowrap truncate"
                              title={
                                a.isFromOtherClub
                                  ? `Shared in club ${a.sharedClubUsername}`
                                  : `Shared in Club Global News · ${a.sharedClubUsername}`
                              }
                            >
                              {a.sharedClubUsername}
                            </span>
                          )}
                        {(a.isOgpGroup ? a.creatorUsername || a.creatorName : a.creatorUsername) && (
                          <span
                            className="text-[11px] text-blue-600 whitespace-nowrap truncate"
                            title={
                              a.isOgpGroup
                                ? (a.creatorUsername || a.creatorName || undefined)
                                : (a.creatorUsername || undefined)
                            }
                          >
                            by {a.isOgpGroup ? a.creatorUsername || a.creatorName : a.creatorUsername}
                          </span>
                        )}
                      </span>
                    </div>
                    {a.isOgpGroup && (
                      <button
                        type="button"
                        className="block w-full text-left text-xs font-semibold text-sky-800 truncate mb-1 flex-shrink-0 hover:underline cursor-pointer"
                        title={`Open ${ogpLabel} group. Here you can see all the most recent articles related to '${a.groupName || a.title || 'Group'}'`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openOgpGroupView(a);
                        }}
                      >
                        {a.groupName || a.title || 'Group'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="relative z-10 text-left pointer-events-auto flex-1 min-h-0 flex flex-col group/text"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (a.isOgpGroup) {
                          openOgpGroupView(a);
                        } else {
                          void handleRecordOgpView(a.id);
                          setPreviewArticleId(a.id);
                        }
                      }}
                    >
                      <h4 className={`font-medium text-sm line-clamp-2 ${a.deletedAt ? 'text-gray-600' : 'text-gray-900'} group-hover/text:underline`}>
                        {highlightMatches && search.trim()
                          ? highlightText(cardTexts(a).title, search)
                          : cardTexts(a).title}
                      </h4>
                      {a.artist ? (
                        <p className="text-xs text-gray-500 mt-0.5 truncate" title={a.artist}>
                          {a.artist}
                        </p>
                      ) : null}
                      <div
                        className={`text-xs text-gray-600 mt-1 flex-1 min-h-0 ${
                          expandedArticleIds.has(a.id)
                            ? 'max-h-28 overflow-y-auto overflow-x-hidden pointer-events-auto'
                            : 'line-clamp-2'
                        }`}
                        onClick={(e) => {
                          if (expandedArticleIds.has(a.id)) {
                            e.stopPropagation();
                          } else {
                            e.preventDefault();
                            e.stopPropagation();
                            if (a.isOgpGroup) {
                              openOgpGroupView(a);
                            } else {
                              void handleRecordOgpView(a.id);
                              setPreviewArticleId(a.id);
                            }
                          }
                        }}
                        onMouseDown={(e) => expandedArticleIds.has(a.id) && e.stopPropagation()}
                      >
                        {highlightMatches && search.trim()
                          ? highlightText(
                              ogpDescriptionPlainText(
                                cardTexts(a).description,
                                a.description,
                                urlAsText(a)
                              ),
                              search
                            )
                          : expandedArticleIds.has(a.id)
                            ? (
                              <OgpRichDescription
                                html={
                                  cardTexts(a).description || a.description || urlAsText(a)
                                }
                                className="text-xs text-gray-600"
                              />
                              )
                            : ogpDescriptionPlainText(
                                cardTexts(a).description,
                                a.description,
                                urlAsText(a)
                              )}
                      </div>
                    </button>
                    {isEvents && !a.isOgpGroup ? <EventDetailsList event={a.event} /> : null}
                    <div className="relative z-10 text-sm text-gray-600 mt-2 flex items-center gap-2 flex-shrink-0">
                      <span className="flex-1 min-w-0">
                        {formatDate(a.savedAt ?? new Date().toISOString())}
                      </span>
                      {isAddingToGroup && !a.isOgpGroup && (
                        <input
                          type="checkbox"
                          checked={selectedForGroupIds.includes(a.id)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setSelectedForGroupIds((prev) =>
                              checked
                                ? prev.includes(a.id)
                                  ? prev
                                  : [...prev, a.id]
                                : prev.filter((id) => id !== a.id)
                            );
                          }}
                          className="w-4 h-4 rounded border-gray-400 accent-green-600 flex-shrink-0"
                          aria-label={`Select ${a.title || ogpLabel} for group`}
                        />
                      )}
                    </div>
                    {/* I likes section: like button, count, share (copy link) - like the red marked area in reference */}
                    <div className="relative z-10 flex items-center gap-2 mt-2 flex-shrink-0 flex-wrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handleLikeClick(a.id, !!a.isOgpGroup);
                        }}
                        disabled={
                          superAdminReadOnlyOgpActions ||
                          !!likeLoadingId ||
                          (typeof window !== 'undefined' && !(adminContext ? localStorage.getItem('adminToken') : localStorage.getItem('token')))
                        }
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                          likesMap[a.id]?.likedByMe
                            ? 'border-cyan-500 bg-cyan-50 text-cyan-700 hover:bg-cyan-100'
                            : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300'
                        }`}
                        title={likesMap[a.id]?.likedByMe ? 'Unlike' : 'Like'}
                        aria-label={likesMap[a.id]?.likedByMe ? 'Unlike' : 'Like'}
                      >
                        <ThumbsUp className={`w-3.5 h-3.5 ${likesMap[a.id]?.likedByMe ? 'fill-current' : ''}`} />
                        <span className="min-w-[1.5rem] text-right tabular-nums">
                          {likesMap[a.id]?.count ?? 0}
                        </span>
                      </button>
                      {!a.isOgpGroup && (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs font-medium text-gray-600 shrink-0 select-none"
                          title={
                            getHeadlineViewCount(a) === 1
                              ? '1 view'
                              : `${getHeadlineViewCount(a)} views`
                          }
                          aria-label={
                            getHeadlineViewCount(a) === 1
                              ? '1 view'
                              : `${getHeadlineViewCount(a)} views`
                          }
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden />
                          <span className="min-w-[1.5rem] text-right tabular-nums">
                            {getHeadlineViewCount(a)}
                          </span>
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setShareModalArticle(a);
                        }}
                        disabled={superAdminReadOnlyOgpActions}
                        className="inline-flex items-center justify-center rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-gray-600 hover:bg-gray-100 hover:border-gray-300 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                        title="Share"
                        aria-label="Share"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                      {canShareInMovesbookLibrary(a) ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void handleSharedInMovesbookLibraryToggle(
                              a.id,
                              a.sharedInMovesbookLibrary === true,
                            );
                          }}
                          disabled={
                            superAdminReadOnlyOgpActions ||
                            sharedLibraryLoadingId === a.id
                          }
                          className={`inline-flex items-center justify-center rounded-md border px-2 py-1 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                            a.sharedInMovesbookLibrary
                              ? 'border-teal-500 bg-teal-50 text-teal-700 hover:bg-teal-100'
                              : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300'
                          }`}
                          title={
                            a.sharedInMovesbookLibrary
                              ? 'Shared in Movesbook library (click to remove)'
                              : 'Share in Movesbook library'
                          }
                          aria-label={
                            a.sharedInMovesbookLibrary
                              ? 'Remove from Movesbook library'
                              : 'Share in Movesbook library'
                          }
                        >
                          <Library className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                      {showGlobalNewsButton && !isMusic && onToggleGlobalNews ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void handleGlobalNewsToggle(a.id, a.inGlobalNews === true);
                          }}
                          disabled={
                            superAdminReadOnlyOgpActions ||
                            globalNewsLoadingId === a.id ||
                            getGlobalGlobeLook(a, globalFeedLabel).disabled
                          }
                          className={`inline-flex items-center justify-center rounded-md border px-2 py-1 transition-colors shrink-0 disabled:cursor-not-allowed ${
                            getGlobalGlobeLook(a, globalFeedLabel).disabled ? '' : 'disabled:opacity-50'
                          } ${GLOBAL_GLOBE_CARD_CLASS[getGlobalGlobeLook(a, globalFeedLabel).tone]}`}
                          title={getGlobalGlobeLook(a, globalFeedLabel).title}
                          aria-label={getGlobalGlobeLook(a, globalFeedLabel).title}
                        >
                          <Globe className="w-3.5 h-3.5" />
                          {isEvents && a.globalShareStatus === 'pending' ? (
                            <span className="ml-1 whitespace-nowrap text-[11px] font-medium">Put in Global</span>
                          ) : null}
                        </button>
                      ) : null}
                      {renderUserShareButtons(a)}
                      {a.isOgpGroup && (
                        <span
                          className="inline-flex items-center justify-center min-w-[1.5rem] h-7 px-1.5 rounded border border-gray-300 bg-white text-gray-800 text-sm font-semibold tabular-nums"
                          title={`${a.memberCount ?? 0} ${ogpLabel} in this group`}
                          aria-label={`${a.memberCount ?? 0} ${ogpLabel} in this group`}
                        >
                          {a.memberCount ?? 0}
                        </span>
                      )}
                    </div>
                    {a.deletedAt && (
                      <p className="relative z-10 pointer-events-none text-xs text-amber-800 mt-1 font-medium">
                        Deleted on {formatDate(a.deletedAt)}
                        {a.deletedByName ? ` by ${a.deletedByName}` : ' by creator'}
                      </p>
                    )}
                    {a.deletedAt && isSuperAdmin && onOgpRestored && !superAdminReadOnlyOgpActions && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setRestoreError(null);
                          setRestoreConfirm({
                            id: a.id,
                            isGroup: a.isOgpGroup === true,
                            title:
                              (a.isOgpGroup ? (a.groupName ?? a.title) : (a.title ?? a.customDescription)) ||
                              'this item',
                          });
                        }}
                        className="relative z-20 pointer-events-auto mt-1.5 inline-flex items-center gap-1 self-start rounded-md border border-green-600 bg-green-50 px-2 py-1 text-xs font-semibold text-green-800 hover:bg-green-100"
                        title="Super Admin: restore the item deleted by its creator"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                    )}
                    {!a.deletedAt && isPastExpired(a) && (
                      <p className="relative z-10 pointer-events-none text-xs text-amber-800 mt-1 font-medium">
                        Expired on {formatDate(a.visibility?.expiresAt ?? undefined)}
                      </p>
                    )}
                    {showFeaturedControls && isNewsOgp && !a.isOgpGroup && onToggleOgpFeatured && (
                      <div className="relative z-10 mt-2 pt-2 border-t border-gray-100 flex flex-col gap-1.5 flex-shrink-0">
                        <label className="inline-flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={a.isFeatured === true}
                            disabled={superAdminReadOnlyOgpActions || featuredLoadingId === a.id}
                            onChange={(e) => {
                              void handleFeaturedToggle(a.id, { isFeatured: e.target.checked });
                            }}
                            className="w-3.5 h-3.5 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                            aria-label="Featured News Card"
                          />
                          <span>Featured News Card</span>
                        </label>
                      </div>
                    )}
                  </div>
                  {/* Action icons row below each OGP - compact so 6 fit within narrow cards */}
                  <div className="relative z-20 pointer-events-auto mt-auto pt-2 border-t border-gray-100 flex items-center justify-between gap-0.5 min-w-0 flex-shrink-0">
                    <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!canEditAsCreator(a)) return;
                          if (usesFullEdit && onEditPasted && !a.isOgpGroup) {
                            onEditPasted(a);
                            return;
                          }
                          setEditTopicArticleId(a.id);
                        }}
                        disabled={
                          superAdminReadOnlyOgpActions ||
                          !canEditAsCreator(a) ||
                          (usesFullEdit && onEditPasted && !a.isOgpGroup
                            ? false
                            : a.isOgpGroup
                              ? !onUpdateOgpNewsGroup
                              : !onUpdatePastedTopic)
                        }
                        className="flex items-center justify-center w-6 h-6 min-w-[24px] rounded border border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-gray-50"
                        title={
                          canEditAsCreator(a)
                            ? usesFullEdit && onEditPasted && !a.isOgpGroup
                              ? fullEditTitle
                              : a.isOgpGroup
                                ? 'Change group topic (creator only)'
                                : 'Change topic (creator only)'
                            : "Only the creator can change this"
                        }
                        aria-label={
                          usesFullEdit && onEditPasted && !a.isOgpGroup
                            ? fullEditAriaLabel
                            : 'Change topic'
                        }
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          toggleArticleExpanded(a.id);
                        }}
                        disabled={superAdminReadOnlyOgpActions}
                        className="flex items-center justify-center w-6 h-6 min-w-[24px] rounded border border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                        title={
                          expandedArticleIds.has(a.id)
                            ? 'Full description shown (scroll). Click to show 2 rows'
                            : 'Short description (2 rows). Click to show the full description'
                        }
                        aria-label={expandedArticleIds.has(a.id) ? 'Collapse text' : 'Expand to full text'}
                      >
                        {/* Icon shows the current state: eye-off = short (default), eye = full description. */}
                        {expandedArticleIds.has(a.id) ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const shareUrl = getArticleShareUrl(a, isMusic ? 'music' : 'news');
                          if (shareUrl) {
                            navigator.clipboard?.writeText(shareUrl).then(() => setCopiedArticleId(a.id));
                          }
                        }}
                        disabled={superAdminReadOnlyOgpActions}
                        className="flex items-center justify-center w-6 h-6 min-w-[24px] rounded border border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                        title={
                          copiedArticleId === a.id
                            ? 'Copied!'
                            : a.isOgpGroup
                              ? 'Copy group link to clipboard'
                              : 'Copy OGP URL to clipboard'
                        }
                        aria-label={copiedArticleId === a.id ? 'Copied!' : 'Copy link'}
                      >
                        <Link className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setCreatorModalArticleId(a.id);
                        }}
                        disabled={superAdminReadOnlyOgpActions}
                        className={`flex items-center justify-center w-6 h-6 min-w-[24px] rounded border transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                          currentUserId != null && !canEditAsCreator(a)
                            ? 'border-amber-200 bg-amber-200 text-gray-600 hover:bg-amber-400 hover:border-amber-300'
                            : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300'
                        }`}
                        title={a.isOgpGroup ? 'View creator of this group' : 'View creator of this article'}
                        aria-label="View creator"
                      >
                        {isSuperAdmin && a.createdBySuperAdmin ? (
                          <span
                            className="flex items-center justify-center w-6 h-6 min-w-[24px] rounded bg-red-600 text-white border border-yellow-300 shrink-0 select-none"
                            style={{
                              fontFamily: "'Comic Sans MS', 'Comic Sans', cursive",
                              fontSize: 11,
                              fontWeight: 700,
                              lineHeight: 1,
                            }}
                            title="Posted by Movesbook (Super Admin)"
                          >
                            MB
                          </span>
                        ) : (
                          <User className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (canDeleteOgp || canEditAsCreator(a)) setSettingsArticleId(a.id);
                        }}
                        disabled={
                          superAdminReadOnlyOgpActions ||
                          (a.isOgpGroup ? !onUpdateOgpNewsGroupSettings : !onUpdatePastedSettings) ||
                          (!canDeleteOgp && !canEditAsCreator(a))
                        }
                        className="flex items-center justify-center w-6 h-6 min-w-[24px] rounded border border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 hover:border-gray-300 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-gray-50"
                        title={
                          canDeleteOgp || canEditAsCreator(a)
                            ? a.isOgpGroup
                              ? 'Group settings (visibility)'
                              : 'News settings (visibility)'
                            : 'Only creator, admin, or super admin can edit settings'
                        }
                        aria-label="News settings"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>
                      {a.createdBySuperAdmin && !canDeleteOgp && !canEditAsCreator(a) ? (
                        <span
                          className="flex items-center justify-center w-6 h-6 min-w-[24px] rounded bg-red-600 text-white border border-yellow-300 shrink-0 select-none"
                          style={{ fontFamily: "'Comic Sans MS', 'Comic Sans', cursive", fontSize: 11, fontWeight: 700, lineHeight: 1 }}
                          title="Posted by Movesbook (Super Admin)"
                          aria-label="Posted by Movesbook (Super Admin)"
                        >
                          MB
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (canDeleteOgp || canEditAsCreator(a)) setRemoveConfirmArticleId(a.id);
                          }}
                          disabled={
                            superAdminReadOnlyOgpActions ||
                            (a.isOgpGroup ? !onRemoveOgpNewsGroup : !onRemovePasted) ||
                            (!canDeleteOgp && !canEditAsCreator(a))
                          }
                          className="flex items-center justify-center w-6 h-6 min-w-[24px] rounded border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 hover:border-red-300 transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                          title={
                            canDeleteOgp || canEditAsCreator(a)
                              ? a.isOgpGroup
                                ? 'Delete group'
                                : 'Delete'
                              : 'Only super admin, admin, or creator can delete'
                          }
                          aria-label={a.isOgpGroup ? 'Delete group' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                  </div>
                </article>
                ))(cell.item) : null)}
              </div>
            </div>
          )}
        </div>
      </div>

      <OgpSponsorsSettingsModal
        isOpen={showSponsorsModal}
        onClose={() => setShowSponsorsModal(false)}
        initial={sponsorSettings}
        ogpArticles={sponsorOgpArticles}
        onSaved={(next) => {
          setSponsorSettings(next);
          setCurrentPage(1);
        }}
      />

      {settingsArticleId != null && (
        <NewsSettingModal
          isOpen={true}
          onClose={() => setSettingsArticleId(null)}
          initialSettings={(() => {
            const fromPasted = pasted.find((a) => a.id === settingsArticleId);
            const fromGroup = ogpNewsGroups.find((g) => g.id === settingsArticleId);
            const visibility =
              fromPasted?.visibility ?? fromGroup?.visibility ?? defaultSettings;
            const clubAudienceMode =
              fromPasted?.clubAudienceMode ?? fromGroup?.clubAudienceMode ?? null;
            return {
              ...visibility,
              ...(sharedFeedClubId ? { clubAudienceMode } : {}),
            };
          })()}
          onSave={async (settings) => {
            const isGroup = ogpNewsGroups.some((g) => g.id === settingsArticleId);
            if (isGroup) {
              await onUpdateOgpNewsGroupSettings?.(settingsArticleId, settings);
              if (settings.clubAudienceMode) {
                onArticleClubAudienceModeChange?.(
                  settingsArticleId,
                  settings.clubAudienceMode,
                );
              }
            } else {
              onUpdatePastedSettings?.(settingsArticleId, settings);
              if (sharedFeedClubId && settings.clubAudienceMode) {
                try {
                  const token = localStorage.getItem('token');
                  await fetch(
                    `/api/clubs/shared-news/ogp/${encodeURIComponent(settingsArticleId)}`,
                    {
                      method: 'PATCH',
                      headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json',
                      },
                      body: JSON.stringify({
                        clubId: sharedFeedClubId,
                        audienceMode: settings.clubAudienceMode,
                      }),
                    },
                  );
                  onArticleClubAudienceModeChange?.(
                    settingsArticleId,
                    settings.clubAudienceMode,
                  );
                } catch (e) {
                  console.error('Failed to save club audience mode', e);
                }
              }
            }
            setSettingsArticleId(null);
          }}
          onDeleteSettings={() => {
            const isGroup = ogpNewsGroups.some((g) => g.id === settingsArticleId);
            const cleared = {
              ...defaultSettings,
              ...(sharedFeedClubId
                ? { clubAudienceMode: 'me-and-club-members' as const }
                : {}),
            };
            if (isGroup) onUpdateOgpNewsGroupSettings?.(settingsArticleId, cleared);
            else onUpdatePastedSettings?.(settingsArticleId, cleared);
          }}
          options={settingsOptions}
          title={
            ogpNewsGroups.some((g) => g.id === settingsArticleId)
              ? 'Group Setting'
              : apiBase === '/api/music'
                ? 'Music Setting'
                : apiBase === '/api/exercises'
                  ? 'OGP Exercise Setting'
                  : isEvents
                    ? 'Event Setting'
                    : 'OGP News Setting'
          }
          showClubAudienceRadios={Boolean(sharedFeedClubId)}
        />
      )}

      <NewsSettingModal
        isOpen={showSimulationModal}
        onClose={() => {
          setShowSimulationModal(false);
          // onSave also calls onClose — don't clear the just-applied simulation.
          if (simulationJustAppliedRef.current) {
            simulationJustAppliedRef.current = false;
            return;
          }
          // Back as before with no active simulation → turn radio off.
          if (!simulationViewer) {
            setVisibleByThisUser(false);
          }
        }}
        initialSettings={
          simulationViewer
            ? {
                userTypes: simulationViewer.userTypes,
                countries: simulationViewer.countries,
                languages: simulationViewer.languages,
                sports: simulationViewer.sports,
                expiresAt: null,
              }
            : defaultSettings
        }
        onSave={(settings) => {
          simulationJustAppliedRef.current = true;
          setSimulationViewer({
            userTypes: settings.userTypes ?? [],
            countries: settings.countries ?? [],
            languages: settings.languages ?? [],
            sports: settings.sports ?? [],
          });
          setVisibleByThisUser(true);
          setPostedByFilter('none');
          setViewSelectedOnly(false);
          setShowSimulationModal(false);
          setCurrentPage(1);
        }}
        options={settingsOptions}
        title={simulationModalTitle}
        hideWhoCanSeeDuration
        saveButtonLabel={simulationSaveLabel}
      />

      <OgpShareModal
        isOpen={shareModalArticle != null}
        onClose={() => setShareModalArticle(null)}
        article={
          shareModalArticle
            ? {
                url: getArticleShareUrl(shareModalArticle, isMusic ? 'music' : 'news'),
                title: shareModalArticle.isOgpGroup
                  ? shareModalArticle.groupName || shareModalArticle.title
                  : shareModalArticle.title,
              }
            : null
        }
        onCopyLink={() => shareModalArticle && setCopiedArticleId(shareModalArticle.id)}
      />

      {creatorModalArticleId != null && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4"
          {...backdropClose(() => setCreatorModalArticleId(null))}
          role="dialog"
          aria-modal="true"
          aria-labelledby="creator-modal-title"
        >
          <div
            className="bg-white rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center p-4 border-b border-gray-200">
              <h2 id="creator-modal-title" className="text-lg font-semibold text-gray-900">
                {apiBase === '/api/music' ? 'Music creator' : apiBase === '/api/exercises' ? 'Exercise creator' : 'OGP creator'}
              </h2>
              <button
                type="button"
                onClick={() => setCreatorModalArticleId(null)}
                className="p-1 rounded-lg text-gray-500 hover:bg-gray-100"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto">
              {creatorLoading && (
                <p className="text-sm text-gray-500">Loading creator info…</p>
              )}
              {creatorError && (
                <p className="text-sm text-red-600">{creatorError}</p>
              )}
              {!creatorLoading && !creatorError && creatorInfo && (
                <div className="flex gap-4 items-start">
                  <dl className="space-y-3 text-sm flex-1 min-w-0">
                    {creatorInfo.name != null && creatorInfo.name !== '' && (
                      <div>
                        <dt className="text-gray-500 font-medium">Name</dt>
                        <dd className="text-gray-900 mt-0.5">{creatorInfo.name}</dd>
                      </div>
                    )}
                    {creatorInfo.username != null && creatorInfo.username !== '' && (
                      <div>
                        <dt className="text-gray-500 font-medium">Username</dt>
                        <dd className="text-gray-900 mt-0.5">{creatorInfo.username}</dd>
                      </div>
                    )}
                    {creatorInfo.email != null && creatorInfo.email !== '' && (
                      <div>
                        <dt className="text-gray-500 font-medium">Email</dt>
                        <dd className="text-gray-900 mt-0.5">{creatorInfo.email}</dd>
                      </div>
                    )}
                    {creatorInfo.gender != null && creatorInfo.gender !== '' && (
                      <div>
                        <dt className="text-gray-500 font-medium">Gender</dt>
                        <dd className="text-gray-900 mt-0.5">{creatorInfo.gender}</dd>
                      </div>
                    )}
                    {creatorInfo.country != null && creatorInfo.country !== '' && (
                      <div>
                        <dt className="text-gray-500 font-medium">Country</dt>
                        <dd className="text-gray-900 mt-0.5">{creatorInfo.country}</dd>
                      </div>
                    )}
                    {creatorInfo.telegramAccount != null && creatorInfo.telegramAccount !== '' && (
                      <div>
                        <dt className="text-gray-500 font-medium">Telegram</dt>
                        <dd className="text-gray-900 mt-0.5">{creatorInfo.telegramAccount}</dd>
                      </div>
                    )}
                    {[
                      creatorInfo.name,
                      creatorInfo.username,
                      creatorInfo.email,
                      creatorInfo.gender,
                      creatorInfo.country,
                      creatorInfo.telegramAccount,
                    ].every((v) => v == null || v === '') && (
                      <p className="text-gray-500">No creator details available.</p>
                    )}
                  </dl>
                  <div className="flex-shrink-0 relative w-24 h-24 bg-gray-200 border border-gray-300 overflow-hidden">
                    <Image
                      src={
                        creatorInfo.image && creatorInfo.image.trim() !== ''
                          ? creatorInfo.image
                          : creatorInfo.gender?.toLowerCase() === 'female'
                            ? '/female_default.jpg'
                            : '/male_default.jpg'
                      }
                      alt=""
                      fill
                      className="object-cover"
                      sizes="96px"
                      unoptimized
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {previewArticleId != null && (() => {
        const article =
          pasted.find((x) => x.id === previewArticleId) ??
          (() => {
            const g = ogpNewsGroups.find((x) => x.id === previewArticleId);
            return g ? groupToFeedItem(g) : null;
          })();
        if (!article) return null;
        if (isExercise && !article.isOgpGroup) {
          return (
            <ExerciseOgpPreviewModal
              key={article.id}
              item={article}
              muscularArea={translateTopic(article.topic ?? '')}
              date={formatDate(article.savedAt ?? new Date().toISOString())}
              creatorUsername={previewCreatorUsername}
              displayLanguage={displayLanguage || currentLanguage}
              onClose={() => setPreviewArticleId(null)}
              onOpenLink={() => void handleRecordOgpView(article.id)}
            />
          );
        }
        return (
          <div
            className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4"
            {...backdropClose(() => setPreviewArticleId(null))}
            role="dialog"
            aria-modal="true"
            aria-labelledby="ogp-preview-modal-title"
          >
            <div
              className="bg-white rounded-xl shadow-xl border border-gray-300 max-w-lg w-full max-h-[90vh] overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-gray-800 text-white px-4 py-3 flex items-center justify-between flex-shrink-0">
                <span className="font-semibold" id="ogp-preview-modal-title">
                  {article.isOgpGroup
                    ? article.groupName || 'Group'
                    : translateTopic(article.topic ?? 'News')}
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewArticleId(null)}
                  className="p-1 rounded text-gray-300 hover:text-white hover:bg-gray-700"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto">
                {isEvents && !article.isOgpGroup ? (
                  <EventMedia media={article.image} mode="player" className="h-64 max-h-64" />
                ) : article.image && (
                  article.url ? (
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-full focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-inset cursor-pointer"
                      aria-label={`Open article: ${article.title || article.url}`}
                      onClick={() => {
                        if (!article.isOgpGroup) void handleRecordOgpView(article.id);
                      }}
                    >
                      <span className="relative block w-full h-64 max-h-64">
                        <Image
                          src={article.image}
                          alt=""
                          fill
                          className="object-cover"
                          sizes="(max-width: 512px) 100vw, 512px"
                          unoptimized
                        />
                      </span>
                    </a>
                  ) : (
                    <span className="relative block w-full h-64 max-h-64">
                      <Image
                        src={article.image}
                        alt=""
                        fill
                        className="object-cover"
                        sizes="(max-width: 512px) 100vw, 512px"
                        unoptimized
                      />
                    </span>
                  )
                )}
                <div className="p-4">
                  <h3 className="text-lg font-bold text-gray-900">
                    {article.title || article.url}
                  </h3>
                  <div className="text-sm text-gray-500 mt-1 w-full flex items-center justify-between gap-2 flex-nowrap">
                    <span className="flex-shrink-0">{formatDate(article.savedAt ?? new Date().toISOString())}</span>
                    {previewCreatorUsername && (
                      <span className="text-blue-600 flex-shrink-0 ml-auto">by {previewCreatorUsername}</span>
                    )}
                  </div>
                  {isEvents && !article.isOgpGroup ? (
                    <>
                      <EventDetailsList event={article.event} variant="full" className="mt-3" />
                      {article.url ? (
                        <a
                          href={article.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-900 hover:underline break-all"
                          onClick={() => void handleRecordOgpView(article.id)}
                        >
                          {article.url}
                        </a>
                      ) : null}
                    </>
                  ) : null}
                  <div className="mt-3 text-sm text-gray-700 max-h-60 overflow-y-auto overflow-x-hidden pr-2 border border-gray-200 rounded-lg p-3">
                    <OgpRichDescription
                      html={
                        article.customDescription || article.description || article.url || ''
                      }
                      className="text-sm text-gray-700"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {removeConfirmArticleId != null && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4"
          onClick={() => setRemoveConfirmArticleId(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-confirm-modal-title"
        >
          <div
            className="bg-white rounded-xl shadow-xl max-w-sm w-full p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="remove-confirm-modal-title" className="text-lg font-semibold text-gray-900 mb-3">
              {removeConfirmCopy
                ? removeConfirmCopy.title
                : ogpNewsGroups.some((g) => g.id === removeConfirmArticleId)
                  ? `Remove ${ogpLabel} group`
                  : 'Remove OGP'}
            </h2>
            <p className="text-sm text-gray-600 mb-4">
              {removeConfirmCopy
                ? removeConfirmCopy.message
                : ogpNewsGroups.some((g) => g.id === removeConfirmArticleId)
                ? `Are you sure you want to remove this group? The individual ${ogpLabel} items will not be deleted.`
                : 'Are you sure you want to remove this article? This action cannot be undone.'}
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setRemoveConfirmArticleId(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (ogpNewsGroups.some((g) => g.id === removeConfirmArticleId)) {
                    void onRemoveOgpNewsGroup?.(removeConfirmArticleId);
                  } else {
                    onRemovePasted?.(removeConfirmArticleId);
                  }
                  setRemoveConfirmArticleId(null);
                }}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {restoreConfirm != null && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4"
          onClick={() => {
            if (!restoringOgp) setRestoreConfirm(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-confirm-modal-title"
        >
          <div
            className="bg-white rounded-xl shadow-xl max-w-sm w-full p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="restore-confirm-modal-title" className="text-lg font-semibold text-gray-900 mb-3">
              {restoreConfirm.isGroup ? `Restore ${ogpLabel} group` : `Restore ${ogpLabel}`}
            </h2>
            <p className="text-sm text-gray-600 mb-4">
              Restore <span className="font-medium">&quot;{restoreConfirm.title}&quot;</span>? It was deleted by its
              creator; once restored it is active again and visible as before.
            </p>
            {restoreError ? <p className="text-sm text-red-600 mb-3">{restoreError}</p> : null}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                disabled={restoringOgp}
                onClick={() => setRestoreConfirm(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoringOgp}
                onClick={() => void confirmRestoreOgp()}
                className="px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white font-medium disabled:opacity-60"
              >
                {restoringOgp ? 'Restoring…' : 'Restore'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editTopicArticleId != null && (() => {
        const isEditingGroup =
          ogpNewsGroups.some((g) => g.id === editTopicArticleId) ||
          pasted.some((a) => a.id === editTopicArticleId && a.isOgpGroup);
        const groupPictureSrc = editTopicCoverPreview || editTopicGroupImage;
        return (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4"
          {...backdropClose(() => setEditTopicArticleId(null))}
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-topic-modal-title"
        >
          <div
            className="bg-white rounded-xl shadow-xl max-w-5xl w-full p-4 sm:p-6 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="edit-topic-modal-title" className="text-lg font-semibold text-gray-900 mb-3">
              {isEditingGroup
                ? 'Change group topic'
                : apiBase === '/api/music'
                  ? 'Change Music topic'
                  : apiBase === '/api/exercises'
                    ? 'Change OGP Exercise topic'
                    : isEvents
                      ? 'Change type of event'
                      : 'Change OGP topic'}
            </h2>
            <p className="text-sm text-gray-600 mb-3">
              {isEditingGroup
                ? 'Move this group to another topic (e.g. Events, Nutrition, Sport).'
                : 'Move this article to another topic (e.g. Events, Nutrition, Sport).'}
            </p>
            {isEditingGroup && (
              <>
                <div className="flex items-center justify-between gap-3 mb-1">
                  <label htmlFor="edit-group-name" className="block text-sm font-medium text-gray-700">
                    Give a name to the group
                  </label>
                  {isMusic && (
                    <label className="flex items-center gap-2 text-sm text-gray-800 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editTopicGroupFavourite}
                        onChange={(e) => setEditTopicGroupFavourite(e.target.checked)}
                        disabled={editTopicCoverUploading}
                        className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                      />
                      Put in my favourites
                    </label>
                  )}
                </div>
                <input
                  id="edit-group-name"
                  type="text"
                  value={editTopicGroupName}
                  onChange={(e) => setEditTopicGroupName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 mb-4"
                  disabled={editTopicCoverUploading}
                />
                <p className="block text-sm font-medium text-gray-700 mb-1">Group picture</p>
                <p className="text-xs text-gray-500 mb-2">
                  Optional. If not set, the first {isMusic ? 'OGP Music' : 'OGP News'} picture/video of
                  this group is shown.
                </p>
                <input
                  ref={editTopicCoverInputRef}
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/gif,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    e.target.value = '';
                    if (!file) return;
                    if (!file.type.startsWith('image/')) return;
                    if (file.size > 5 * 1024 * 1024) return;
                    setEditTopicCoverFile(file);
                  }}
                  disabled={editTopicCoverUploading}
                />
                {groupPictureSrc ? (
                  <div className="relative w-full h-36 rounded-lg overflow-hidden border border-gray-300 bg-gray-100 mb-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={groupPictureSrc}
                      alt="Group cover"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setEditTopicCoverFile(null);
                        editTopicCoverInputRef.current?.click();
                      }}
                      disabled={editTopicCoverUploading}
                      className="absolute bottom-2 left-2 px-2 py-1 rounded bg-black/60 text-white text-xs hover:bg-black/80 disabled:opacity-50"
                    >
                      Change picture
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => editTopicCoverInputRef.current?.click()}
                    disabled={editTopicCoverUploading}
                    className="w-full h-28 rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 hover:bg-gray-100 text-gray-600 text-sm font-medium flex flex-col items-center justify-center gap-1.5 transition-colors disabled:opacity-50 mb-4"
                  >
                    <ImagePlus className="w-6 h-6 text-gray-500" />
                    Choose picture
                  </button>
                )}
                {isMusic && (
                  <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="edit-group-genre" className="block text-sm font-medium text-gray-700 mb-1">
                        Musical genre
                      </label>
                      <select
                        id="edit-group-genre"
                        value={editTopicGroupGenre}
                        onChange={(e) => setEditTopicGroupGenre(e.target.value)}
                        disabled={editTopicCoverUploading}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 bg-white"
                      >
                        <option value=""></option>
                        {editTopicGroupGenre &&
                          !(MUSICAL_GENRES as readonly string[]).includes(editTopicGroupGenre) && (
                            <option value={editTopicGroupGenre}>{editTopicGroupGenre}</option>
                          )}
                        {MUSICAL_GENRES.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="edit-group-registration" className="block text-sm font-medium text-gray-700 mb-1">
                        Type of registration
                      </label>
                      <select
                        id="edit-group-registration"
                        value="Playlist"
                        disabled
                        title="A group of music is always a Playlist"
                        className="w-full px-3 py-2 border border-gray-200 rounded-lg text-gray-700 bg-gray-100 cursor-not-allowed"
                      >
                        <option value="Playlist">Playlist</option>
                      </select>
                    </div>
                  </div>
                )}
              </>
            )}
            <label htmlFor="edit-topic-select" className="block text-sm font-medium text-gray-700 mb-1">
              Topic
            </label>
            <select
              id="edit-topic-select"
              value={editTopicValue}
              onChange={(e) => setEditTopicValue(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-gray-900 mb-4"
            >
              {topicsList.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <label htmlFor="edit-topic-description" className="block text-sm font-medium text-gray-700 mb-1">
              Type here a brief description...
            </label>
            <div className="mb-4">
              <RichTextEditor
                value={editTopicDescription}
                onChange={setEditTopicDescription}
                placeholder="Brief description..."
                minHeight="80px"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditTopicArticleId(null)}
                className="px-4 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                disabled={editTopicCoverUploading}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={editTopicCoverUploading || (isEditingGroup && !editTopicGroupName.trim())}
                onClick={() => {
                  void (async () => {
                    if (isEditingGroup) {
                      let coverImage: string | null | undefined;
                      if (editTopicCoverFile) {
                        setEditTopicCoverUploading(true);
                        try {
                          const token =
                            typeof window !== 'undefined'
                              ? localStorage.getItem('token') || localStorage.getItem('adminToken')
                              : null;
                          if (!token) throw new Error('Not authenticated');
                          const formData = new FormData();
                          formData.append('file', editTopicCoverFile);
                          formData.append('type', 'picture');
                          const res = await fetch('/api/news/upload-image', {
                            method: 'POST',
                            headers: { Authorization: `Bearer ${token}` },
                            body: formData,
                          });
                          const data = await res.json().catch(() => ({}));
                          if (!res.ok || !data?.success || !data?.path) {
                            throw new Error(
                              typeof data?.error === 'string'
                                ? data.error
                                : 'Failed to upload group picture'
                            );
                          }
                          coverImage = data.path as string;
                        } catch {
                          setEditTopicCoverUploading(false);
                          return;
                        }
                        setEditTopicCoverUploading(false);
                      }
                      await onUpdateOgpNewsGroup?.(
                        editTopicArticleId,
                        editTopicValue,
                        editTopicDescription,
                        {
                          name: editTopicGroupName.trim(),
                          ...(coverImage !== undefined ? { coverImage } : {}),
                          ...(isMusic
                            ? { isFavourite: editTopicGroupFavourite, genre: editTopicGroupGenre || null }
                            : {}),
                        }
                      );
                    } else {
                      onUpdatePastedTopic?.(editTopicArticleId, editTopicValue, editTopicDescription);
                    }
                    setEditTopicArticleId(null);
                  })();
                }}
                className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-medium disabled:opacity-50"
              >
                {editTopicCoverUploading ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {showCreateGroupModal && (
        <CreateOgpNewsGroupModal
          variant={isMusic ? 'music' : 'news'}
          topics={topicsList.filter(
            (t) => t !== ALL_TOPICS && t !== ALL_USER_SECTORS && t !== ALL_SUPER_ADMIN
          )}
          defaultTopic={
            activeTopic &&
            activeTopic !== ALL_TOPICS &&
            activeTopic !== ALL_USER_SECTORS &&
            activeTopic !== ALL_SUPER_ADMIN
              ? activeTopic
              : topicsList[0] ?? (isMusic ? 'Music' : isExercise ? 'Exercise' : isEvents ? 'Sport event' : 'News')
          }
          selectedCount={selectedForGroupIds.length}
          selectedItems={selectedForGroupIds
            .map((id) => pasted.find((a) => a.id === id && !a.isOgpGroup))
            .filter((a): a is ArticlePasted => a != null)
            .map((a) => ({ title: a.title ?? a.url ?? '', artist: a.artist ?? null }))}
          saving={groupSaving}
          error={groupSaveError}
          existingNameConflict={groupNameConflict}
          onCreateTopic={onCreateTopic}
          onCancel={() => {
            setShowCreateGroupModal(false);
            setGroupSaveError(null);
            setGroupNameConflict(false);
          }}
          onSave={async ({ name, topic, confirmExisting, coverImage, isFavourite, genre, customDescription }) => {
            if (!onSaveOgpNewsGroup) {
              setGroupSaveError('Saving groups is not available');
              return;
            }
            setGroupSaving(true);
            setGroupSaveError(null);
            try {
              await onSaveOgpNewsGroup({
                name,
                topic,
                articleIds: selectedForGroupIds,
                confirmExisting,
                coverImage: coverImage ?? null,
                ...(isMusic
                  ? {
                      isFavourite: isFavourite === true,
                      genre: genre ?? null,
                      customDescription: customDescription ?? null,
                    }
                  : {}),
              });
              setShowCreateGroupModal(false);
              setGroupNameConflict(false);
              setIsAddingToGroup(false);
              setViewSelectedOnly(false);
              setSelectedForGroupIds([]);
              setShowGroupsOfNews(true);
              setShowSingleNews(true);
              setCurrentPage(1);
            } catch (e) {
              const err = e as Error & { exists?: boolean };
              if (err.exists) {
                setGroupNameConflict(true);
                setGroupSaveError(
                  err.message ||
                    'A group with this name already exists. Change the name or confirm to add to it.'
                );
              } else {
                setGroupSaveError(err.message || 'Failed to save group');
              }
            } finally {
              setGroupSaving(false);
            }
          }}
        />
      )}
    </div>
  );
}
