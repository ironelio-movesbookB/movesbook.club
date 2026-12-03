import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TacticalAction } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { z } from 'zod';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { ClubCoachError, getClubCoach, workspaceFromContext } from './clubCoachService';
import { coachFullName } from './clubCoach.constants';
import { prisma } from '@/lib/prisma';
import { isHttpUrl } from '@/lib/news/ogpSponsors';
import { MAX_ATTACHMENT_BYTES } from '@/lib/periodizationAttachments';

const MiB = 1024 * 1024;
const MAX_PAYLOAD_BYTES = 200 * MiB;
const imageFormats: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
const webUrl = z.string().trim().max(2048).refine((value) => /^https?:\/\//i.test(value) && isHttpUrl(value));

const inputSchema = z.object({
  coachId: z.string().min(1).max(191),
  name: z.string().trim().min(1).max(160),
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(255),
  description: z.string().max(12000),
  revision: z.string().uuid().optional(),
  frames: z.array(z.object({
    timestampMs: z.number().min(0).max(86400000),
    comment: z.string().max(10000),
    attachment: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('image') }),
      z.object({ kind: z.literal('link'), url: webUrl }),
    ]).optional(),
  })).max(100),
});

type StoredFile = { key: string; mime: string; name: string };
type StoredFrame = {
  timestampMs: number;
  comment: string;
  image: StoredFile;
  attachment?: { kind: 'image'; file: StoredFile } | { kind: 'link'; url: string };
};
type StoredMedia = { video: StoredFile; frames: StoredFrame[] };

class TacticalActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function withTacticalWorkspace(
  request: NextRequest,
  run: (workspace: ReturnType<typeof workspaceFromContext>) => Promise<Response>,
) {
  try {
    const auth = await getClubAuthContext(request);
    if ('error' in auth) return auth.error;
    const workspace = workspaceFromContext(auth.ctx);
    const requested = request.nextUrl.searchParams.get('teamId') ?? request.nextUrl.searchParams.get('clubId');
    if (requested && requested !== workspace.id) throw new TacticalActionError('Workspace not found', 404);
    return await run(workspace);
  } catch (error) {
    if (error instanceof TacticalActionError || error instanceof ClubCoachError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Tactical Actions:', error);
    return NextResponse.json({ error: 'Could not complete the Tactical Actions request.' }, { status: 500 });
  }
}

type Workspace = ReturnType<typeof workspaceFromContext>;

function inWorkspace(workspace: Workspace) {
  return { workspaceId: workspace.id, workspaceKind: workspace.kind };
}

export async function findTacticalAction(workspace: Workspace, id: string) {
  const action = await prisma.tacticalAction.findFirst({ where: { id, ...inWorkspace(workspace) } });
  if (!action) throw new TacticalActionError('Tactical Action not found', 404);
  return action;
}

export const summaryFields = {
  id: true, workspaceId: true, workspaceKind: true, coachId: true, coachName: true,
  name: true, title: true, subtitle: true, createdAt: true,
} as const;

export async function listTacticalActions(workspace: Workspace, coachId: string | null) {
  if (coachId !== null) await getClubCoach(workspace, coachId);
  return prisma.tacticalAction.findMany({
    where: { ...inWorkspace(workspace), ...(coachId !== null ? { coachId } : {}) },
    select: summaryFields,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
}

function mediaDirectory(id: string, revision: string) {
  // IDs and revisions come from our database and are generated as UUIDs.
  return join(process.cwd(), 'private_uploads', 'tactical-actions', id, revision);
}

function storedMedia(action: TacticalAction) {
  return action.media as unknown as StoredMedia;
}

export function tacticalActionDetail(action: TacticalAction) {
  const { media, ...fields } = action;
  const stored = media as unknown as StoredMedia;
  const query = new URLSearchParams({
    [action.workspaceKind === 'team' ? 'teamId' : 'clubId']: action.workspaceId,
    revision: action.revision,
  });
  const url = (key: string) => `/api/club/tactical-actions/${action.id}/media/${key}?${query}`;
  return {
    ...fields,
    videoUrl: url(stored.video.key),
    frames: stored.frames.map(({ image, attachment, ...frame }) => ({
      ...frame,
      imageUrl: url(image.key),
      attachment: attachment?.kind === 'image'
        ? { kind: 'image', url: url(attachment.file.key), name: attachment.file.name }
        : attachment,
    })),
  };
}

export function tacticalActionFile(action: TacticalAction, revision: string | null, key: string) {
  const media = storedMedia(action);
  const files = [media.video, ...media.frames.flatMap(({ image, attachment }) =>
    attachment?.kind === 'image' ? [image, attachment.file] : [image])];
  const file = revision === action.revision && files.find((item) => item.key === key);
  if (!file) throw new TacticalActionError('Media not found', 404);
  return { ...file, path: join(mediaDirectory(action.id, action.revision), file.key) };
}

async function clearMedia(id: string, revision: string) {
  try {
    await rm(mediaDirectory(id, revision), { recursive: true, force: true });
  } catch (error) {
    console.error('Tactical Action media cleanup:', error);
  }
}

function fileFrom(form: FormData, key: string, maxBytes: number) {
  const file = form.get(key);
  if (!file || typeof file === 'string' || !file.size || file.size > maxBytes) {
    throw new TacticalActionError('A recording file is missing or exceeds the size limit.', 400);
  }
  return file;
}

async function storeVideo(file: File, directory: string): Promise<StoredFile> {
  const header = Buffer.from(await file.slice(0, 12).arrayBuffer());
  const mime = file.type.split(';')[0];
  const webm = mime === 'video/webm' && header.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  const mp4 = mime === 'video/mp4' && header.toString('ascii', 4, 8) === 'ftyp';
  if (!webm && !mp4) throw new TacticalActionError('Use a WebM or MP4 recording.', 400);
  const key = webm ? 'recording.webm' : 'recording.mp4';
  await writeFile(join(directory, key), Buffer.from(await file.arrayBuffer()));
  return { key, mime, name: key };
}

async function storeImage(file: File, directory: string, key: string): Promise<StoredFile> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const info = await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata().catch(() => null);
  const mime = info?.format && imageFormats[info.format];
  if (!mime || !info?.width || !info.height || info.width * info.height > 40_000_000) {
    throw new TacticalActionError('Use a valid JPEG, PNG, GIF or WebP image.', 400);
  }
  await writeFile(join(directory, key), bytes);
  return { key, mime, name: file.name.slice(0, 255) };
}

export async function saveTacticalAction(request: NextRequest, workspace: Workspace, existing?: TacticalAction) {
  if (Number(request.headers.get('content-length')) > MAX_PAYLOAD_BYTES) {
    throw new TacticalActionError('The recording and attachments exceed 200 MB.', 413);
  }
  const form = await request.formData().catch(() => { throw new TacticalActionError('Invalid recording upload.', 400); });
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get('details')));
  } catch {
    throw new TacticalActionError('Invalid Tactical Action details.', 400);
  }
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) throw new TacticalActionError('Check the name, title, coach and saved frame details.', 400);

  const { frames, revision: expectedRevision, ...fields } = parsed.data;
  if (existing && expectedRevision !== existing.revision) {
    throw new TacticalActionError('This Tactical Action was changed. Reopen it before saving again.', 409);
  }
  const coach = await getClubCoach(workspace, fields.coachId);
  const candidateFiles = Array.from(form.values()).filter((value): value is File => typeof value !== 'string');
  if (candidateFiles.reduce((bytes, file) => bytes + file.size, 0) > MAX_PAYLOAD_BYTES) {
    throw new TacticalActionError('The recording and attachments exceed 200 MB.', 413);
  }
  const id = existing?.id ?? randomUUID();
  const revision = randomUUID();
  const directory = mediaDirectory(id, revision);
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const video = await storeVideo(fileFrom(form, 'video', 150 * MiB), directory);
    const stored: StoredFrame[] = [];
    for (const [index, frame] of frames.entries()) {
      const image = await storeImage(fileFrom(form, `frame-${index}`, MAX_ATTACHMENT_BYTES), directory, `frame-${index}`);
      const attachment = frame.attachment?.kind === 'image'
        ? { kind: 'image' as const, file: await storeImage(fileFrom(form, `attachment-${index}`, MAX_ATTACHMENT_BYTES), directory, `attachment-${index}`) }
        : frame.attachment;
      stored.push({ ...frame, image, ...(attachment ? { attachment } : {}) } as StoredFrame);
    }
    const data = {
      ...fields, ...inWorkspace(workspace), coachName: coachFullName(coach), revision,
      media: { video, frames: stored.sort((a, b) => a.timestampMs - b.timestampMs) },
    };

    if (existing) {
      const result = await prisma.tacticalAction.updateMany({
        where: { id, revision: expectedRevision, ...inWorkspace(workspace) }, data,
      });
      if (!result.count) throw new TacticalActionError('This Tactical Action changed during saving.', 409);
    } else {
      await prisma.tacticalAction.create({ data: { id, ...data } });
    }
  } catch (error) {
    await clearMedia(id, revision);
    throw error;
  }

  if (existing) await clearMedia(id, existing.revision);
  return { id, revision };
}

export async function deleteTacticalAction(workspace: Workspace, id: string) {
  const action = await findTacticalAction(workspace, id);
  const deleted = await prisma.tacticalAction.deleteMany({
    where: { id, revision: action.revision, ...inWorkspace(workspace) },
  });
  if (!deleted.count) throw new TacticalActionError('This Tactical Action changed. Refresh and try again.', 409);
  await clearMedia(id, action.revision);
}
