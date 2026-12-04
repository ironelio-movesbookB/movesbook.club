import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';

function parseByteRange(value: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match || (!match[1] && !match[2]) || !size) return null;

  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

export async function tacticalActionMediaResponse(request: Request, file: { path: string; mime: string }) {
  const handle = await open(file.path, 'r').catch(() => null);
  if (!handle) return new Response(null, { status: 404 });

  try {
    const { size } = await handle.stat();
    const headers = new Headers({
      'Content-Type': file.mime,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Accept-Ranges': 'bytes',
    });
    const rangeHeader = request.headers.get('range');
    const range = rangeHeader ? parseByteRange(rangeHeader, size) : null;
    if (rangeHeader && !range) {
      await handle.close();
      headers.set('Content-Range', `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }

    if (range) headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    headers.set('Content-Length', String(range ? range.end - range.start + 1 : size));
    const status = range ? 206 : 200;
    if (request.method === 'HEAD' || !size) {
      await handle.close();
      return new Response(null, { status, headers });
    }

    const stream = handle.createReadStream(range ?? undefined);
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status, headers });
  } catch (error) {
    await handle.close().catch(() => {});
    throw error;
  }
}
