/** A club the logged-in user can pick in the chat: one they own, or one they belong to. */
export type ChatClub = {
  id: string;
  name: string;
  /** The user administers this club. */
  owned: boolean;
  adminId: string | null;
  admin: {
    id: string;
    name: string;
    username: string;
    telegramAccount: string | null;
    lastSeenAt: string | null;
    isOnline: boolean;
  } | null;
};

type ClubRow = {
  id: string;
  name: string;
  adminId?: string | null;
  admin?: ChatClub['admin'];
  hasClubProfile?: boolean;
};

async function fetchClubRows(url: string, headers: HeadersInit): Promise<ClubRow[]> {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${url} failed with status ${res.status}`);
  return (await res.json()).clubs ?? [];
}

/** Browser call: clubs the user owns first, then clubs they are a member or staff of. */
export async function fetchChatClubs(headers: HeadersInit): Promise<ChatClub[]> {
  const [owned, joined] = await Promise.all([
    fetchClubRows('/api/clubs/my-clubs', headers),
    fetchClubRows('/api/athletes/my-clubs', headers),
  ]);
  const ownedIds = new Set(owned.map((c) => c.id));
  return [
    // Same rule as the sidebar's My Companies: hide auto-created placeholder clubs.
    ...owned
      .filter((c) => c.hasClubProfile)
      .map((c) => ({ id: c.id, name: c.name, owned: true, adminId: null, admin: null })),
    ...joined
      .filter((c) => !ownedIds.has(c.id))
      .map((c) => ({
        id: c.id,
        name: c.name,
        owned: false,
        adminId: c.adminId ?? null,
        admin: c.admin ?? null,
      })),
  ];
}
