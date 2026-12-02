import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { NextRequest, NextResponse } from 'next/server';
import { findTacticalAction, tacticalActionFile, withTacticalWorkspace } from '@/lib/club/tacticalActions';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest, { params }: { params: { id: string; key: string } }) {
  return withTacticalWorkspace(request, async (workspace) => {
    const action = await findTacticalAction(workspace, params.id);
    const file = tacticalActionFile(action, request.nextUrl.searchParams.get('revision'), params.key);
    const handle = await open(file.path, 'r').catch(() => null);
    if (!handle) return NextResponse.json({ error: 'Media not found' }, { status: 404 });
    const stream = handle.createReadStream();
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers: {
        'Content-Type': file.mime,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}
