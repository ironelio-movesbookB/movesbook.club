import {
  MOVESBOOK_USER_NAME_VISIBILITY_KEY,
  movesbookUserNameVisibilityFromSocialSettings,
} from '@/lib/chat/movesbookUserNameVisibility';

/** "Chat settings" checkboxes, stored in UserSettings.socialSettings. Safe for client bundles. */
export type ChatPrivacySettings = {
  /** Not listed under "Chatting with Movesbook User". */
  hideFromUsers: boolean;
  /** Same setting as the older movesbook-user name visibility. */
  showName: boolean;
  showPhoto: boolean;
  hideOnline: boolean;
};

export const DEFAULT_CHAT_PRIVACY_SETTINGS: ChatPrivacySettings = {
  hideFromUsers: false,
  showName: true,
  showPhoto: true,
  hideOnline: false,
};

export const CHAT_PRIVACY_OPTIONS: { key: keyof ChatPrivacySettings; label: string }[] = [
  { key: 'hideFromUsers', label: 'Hide my profile from the list of users of Movesbook' },
  { key: 'showName', label: 'Display the whole name' },
  { key: 'showPhoto', label: 'Display the photo' },
  { key: 'hideOnline', label: "Don't display my status online" },
];

/** JSON keys inside socialSettings. */
export const CHAT_HIDE_FROM_USERS_KEY = 'chatHideFromUsers';
const SHOW_PHOTO_KEY = 'chatShowPhoto';
const HIDE_ONLINE_KEY = 'chatHideOnline';

export function parseSocialSettings(raw: string | null | undefined): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}') as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    /* fall through to empty */
  }
  return {};
}

export function chatPrivacyFromSocialSettings(raw: string | null | undefined): ChatPrivacySettings {
  const social = parseSocialSettings(raw);
  const read = (key: string, fallback: boolean) =>
    typeof social[key] === 'boolean' ? (social[key] as boolean) : fallback;
  return {
    hideFromUsers: read(CHAT_HIDE_FROM_USERS_KEY, DEFAULT_CHAT_PRIVACY_SETTINGS.hideFromUsers),
    showName: movesbookUserNameVisibilityFromSocialSettings(social) === 'visible',
    showPhoto: read(SHOW_PHOTO_KEY, DEFAULT_CHAT_PRIVACY_SETTINGS.showPhoto),
    hideOnline: read(HIDE_ONLINE_KEY, DEFAULT_CHAT_PRIVACY_SETTINGS.hideOnline),
  };
}

/** Returns the JSON to store, keeping every other social setting. */
export function mergeChatPrivacyIntoSocialSettings(
  raw: string | null | undefined,
  settings: ChatPrivacySettings,
): string {
  return JSON.stringify({
    ...parseSocialSettings(raw),
    [CHAT_HIDE_FROM_USERS_KEY]: settings.hideFromUsers,
    [MOVESBOOK_USER_NAME_VISIBILITY_KEY]: settings.showName ? 'visible' : 'hidden',
    [SHOW_PHOTO_KEY]: settings.showPhoto,
    [HIDE_ONLINE_KEY]: settings.hideOnline,
  });
}
