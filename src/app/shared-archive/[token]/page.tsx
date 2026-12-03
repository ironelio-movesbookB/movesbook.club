import { getArchiveShare } from '@/lib/club/archives/archiveShares';
import { findPublicOrg } from '@/lib/club/publicOrg';
import SharedArchiveTable from './SharedArchiveTable';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

/** Public read-only copy of the archive records an operator checked and shared. */
export default async function SharedArchivePage({ params }: Props) {
  const { token } = await params;
  const share = await getArchiveShare(token).catch(() => null);

  if (!share) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6">
        <div className="max-w-md rounded-xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-bold text-red-700">Link not valid</h1>
          <p className="mt-2 text-gray-700">This shared archive was not found.</p>
        </div>
      </main>
    );
  }

  const org = await findPublicOrg(share.clubId).catch(() => null);

  return (
    <main className="min-h-screen bg-gray-50 p-4 sm:p-8">
      <div className="mx-auto max-w-6xl rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="rounded-t-xl bg-[#8B0000] px-5 py-4 text-white">
          {org?.name ? <div className="text-sm uppercase tracking-wide text-red-100">{org.name}</div> : null}
          <h1 className="text-2xl font-bold">{share.title}</h1>
          <p className="mt-1 text-xs text-red-100">
            {share.rows.length} record{share.rows.length === 1 ? '' : 's'} · shared on {share.createdAt.slice(0, 10)} ·
            read only
          </p>
        </div>
        <SharedArchiveTable
          columns={share.columns}
          rows={share.rows}
          rowLinks={share.rowLinks}
          rowIds={share.rowIds}
          shareToken={share.token}
        />
      </div>
    </main>
  );
}
