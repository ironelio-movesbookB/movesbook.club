import { redirect } from 'next/navigation';

/** Legacy alias — keep clubId when sending users to Invites sent. */
export default function ClubPromocodesPromoAllAliasPage({
  searchParams,
}: {
  searchParams?: { clubId?: string };
}) {
  const clubId = typeof searchParams?.clubId === 'string' ? searchParams.clubId.trim() : '';
  redirect(
    clubId
      ? `/club/promocodes/invites?clubId=${encodeURIComponent(clubId)}`
      : '/club/promocodes/invites',
  );
}
