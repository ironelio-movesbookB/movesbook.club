import { NextRequest } from 'next/server';
import { handleSuperAdminGlobalNewsPatch } from '@/lib/news/movesbookShareServer';

/** PATCH { inGlobalNews } — put a group of events in / remove it from Global Events (super admin only). */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handleSuperAdminGlobalNewsPatch(request, 'event-group', id);
}
