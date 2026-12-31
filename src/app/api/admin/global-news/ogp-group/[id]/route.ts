import { NextRequest } from 'next/server';
import { handleSuperAdminGlobalNewsPatch } from '@/lib/news/movesbookShareServer';

/** PATCH { inGlobalNews } — put in / remove from Global News (super admin only). */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handleSuperAdminGlobalNewsPatch(request, 'ogp-group', id);
}
