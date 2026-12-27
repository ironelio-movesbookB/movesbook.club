import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  tacticalPlayerPhotoMaxLength, tacticalPlayerRoles, tacticalTeamSize, tacticalPitchTrackLimit,
  type TacticalPitchSettings, type TacticalFramePoint, type TacticalPitchMoment,
} from './tacticalActionTypes';
import type { TacticalAction } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { z } from 'zod';
import { getClubAuthContext } from '@/lib/procedures/clubAuth';
import { ClubCoachError, getClubCoach, listLinkedCoachIds, workspaceFromContext } from './clubCoachService';
import { coachFullName } from './clubCoach.constants';
import { prisma } from '@/lib/prisma';
import { sanitizeRichHtml } from '@/lib/sanitizeRichHtml';
import { isHttpUrl } from '@/lib/news/ogpSponsors';
import { MAX_ATTACHMENT_BYTES } from '@/lib/periodizationAttachments';
import { ensureTacticalActionSchema } from './tacticalActionSchema';

const MiB = 1024 * 1024;
const MAX_PAYLOAD_BYTES = 200 * MiB;
const imageFormats: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
const webUrl = z.string().trim().max(2048).refine((value) => /^https?:\/\//i.test(value) && isHttpUrl(value));

const documentHtmlSchema = z.string().max(1_000_000);

const inputSchema = z.object({
  coachId: z.string().min(1).max(191),
  name: z.string().trim().min(1).max(160),
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(255),
  description: z.string().max(12000),
  documentHtml: documentHtmlSchema.optional(),
  revision: z.string().uuid().optional(),
  pitchSettings: z.object({
    teamCount: z.union([z.literal(1), z.literal(2)]),
    fieldColor: z.enum(['green', 'blue', 'red']),
    leftTeamColor: z.string().regex(/^#[\da-f]{6}$/i),
    rightTeamColor: z.string().regex(/^#[\da-f]{6}$/i),
    players: z.array(z.object({
      number: z.number().int().min(1).max(99),
      role: z.enum(tacticalPlayerRoles),
      color: z.string().regex(/^#[\da-f]{6}$/i).optional(),
      photo: z.string().max(tacticalPlayerPhotoMaxLength).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).optional(),
    })).length(tacticalTeamSize * 2).refine((players) => {
      const countBacks = (team: typeof players) => team.filter(({ role }) => role === 'Back').length;
      return countBacks(players.slice(0, tacticalTeamSize)) <= 1 && countBacks(players.slice(tacticalTeamSize)) <= 1;
    }).optional(),
  }).optional(),
  pitchTrack: z.array(z.object({
    timestampMs: z.number().int().min(0).max(86_400_000),
    positions: z.array(z.tuple([z.number().min(0).max(100), z.number().min(0).max(100)]))
      .refine((positions) => positions.length === tacticalTeamSize || positions.length === tacticalTeamSize * 2),
  })).max(tacticalPitchTrackLimit)
    .refine((track) => track.every(({ timestampMs }, index) => index === 0 || timestampMs > track[index - 1].timestampMs))
    .optional(),
  frames: z.array(z.object({
    timestampMs: z.number().min(0).max(86400000),
    point: z.enum(['freeze', 'capture']).optional(),
    comment: z.string().max(10000),
    attachment: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('image') }),
      z.object({ kind: z.literal('images'), count: z.number().int().positive(), linkUrl: webUrl.optional() }),
      z.object({ kind: z.literal('link'), url: webUrl }),
    ]).optional(),
  })).max(100),
});

type StoredFile = { key: string; mime: string; name: string };
type StoredFrame = {
  timestampMs: number;
  point?: TacticalFramePoint;
  comment: string;
  image: StoredFile;
  attachment?:
    | { kind: 'image'; file: StoredFile }
    | { kind: 'images'; files: StoredFile[]; linkUrl?: string }
    | { kind: 'link'; url: string };
};
type StoredMedia = {
  video: StoredFile;
  frames: StoredFrame[];
  pitchSettings?: TacticalPitchSettings;
  pitchTrack?: TacticalPitchMoment[];
};

export class TacticalActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function withTacticalWorkspace(
  request: NextRequest,
  run: (workspace: Workspace) => Promise<Response>,
) {
  return withTacticalAccess(request, async (access) => {
    if ('coachIds' in access) throw new TacticalActionError('Forbidden', 403);
    await ensureTacticalActionSchema();
    return run(access);
  });
}

async function withTacticalAccess(
  request: NextRequest,
  run: (access: Workspace | { coachIds: string[] }) => Promise<Response>,
  allowCoach = false,
) {
  try {
    const auth = await getClubAuthContext(request, { allowCoach });
    if ('error' in auth) return auth.error;
    if (auth.ctx.workspaceKind === 'coach') {
      return await run({ coachIds: await listLinkedCoachIds(auth.ctx.userId) });
    }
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

export function withTacticalActionAccess(
  request: NextRequest,
  id: string,
  run: (action: TacticalAction, assignedCoach: boolean, workspace: Workspace) => Promise<Response>,
) {
  return withTacticalAccess(request, async (access) => {
    await ensureTacticalActionSchema();
    if (!('coachIds' in access)) return run(await findTacticalAction(access, id), false, access);
    const workspaceId = request.nextUrl.searchParams.get('teamId') ?? request.nextUrl.searchParams.get('clubId');
    const action = await prisma.tacticalAction.findFirst({
      where: { id, coachId: { in: access.coachIds }, ...(workspaceId && { workspaceId }) },
    });
    if (!action || (action.workspaceKind !== 'club' && action.workspaceKind !== 'team')) {
      throw new TacticalActionError('Tactical Action not found', 404);
    }
    return run(action, true, { kind: action.workspaceKind, id: action.workspaceId, name: '' });
  }, true);
}

export function listAccessibleTacticalActions(request: NextRequest) {
  return withTacticalAccess(request, async (access) => {
    const coachId = request.nextUrl.searchParams.get('coachId');
    const assignedCoach = 'coachIds' in access;
    await ensureTacticalActionSchema();
    const items = assignedCoach
      ? await prisma.tacticalAction.findMany({
          where: { coachId: { in: coachId === null ? access.coachIds : access.coachIds.filter((id) => id === coachId) } },
          select: summaryFields,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        })
      : await listTacticalActions(access, coachId);
    return NextResponse.json({ items, assignedCoach }, { headers: { 'Cache-Control': 'private, no-store' } });
  }, true);
}

export async function saveTacticalDocument(request: NextRequest, action: TacticalAction) {
  const input = await request.json().catch(() => null);
  const result = documentHtmlSchema.safeParse(input?.documentHtml);
  if (!result.success) throw new TacticalActionError('Provide document HTML of up to 1,000,000 characters.', 400);

  const documentHtml = sanitizeRichHtml(result.data) || null;
  const updated = await prisma.tacticalAction.updateMany({
    where: { id: action.id, coachId: action.coachId, workspaceId: action.workspaceId, workspaceKind: action.workspaceKind },
    data: { documentHtml },
  });
  if (!updated.count) throw new TacticalActionError('The Tactical Action changed. Reopen it before saving.', 409);
  return { documentHtml };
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

export function tacticalActionDetail(
  action: TacticalAction,
  assignedCoach = false,
  coachImage?: string | null,
  mediaUrl?: (key: string) => string,
) {
  const { media, ...fields } = action;
  const stored = media as unknown as StoredMedia;
  const query = new URLSearchParams({
    [action.workspaceKind === 'team' ? 'teamId' : 'clubId']: action.workspaceId,
    revision: action.revision,
  });
  const url = mediaUrl ?? ((key: string) => `/api/club/tactical-actions/${action.id}/media/${key}?${query}`);
  const imageDetail = (file: StoredFile) => ({ url: url(file.key), name: file.name });
  return {
    ...fields,
    videoUrl: url(stored.video.key),
    pitchSettings: stored.pitchSettings,
    pitchTrack: stored.pitchTrack,
    assignedCoach,
    coachImage,
    frames: stored.frames.map(({ image, attachment, ...frame }) => ({
      ...frame,
      imageUrl: url(image.key),
      attachment: attachment?.kind === 'image'
        ? { kind: 'image' as const, ...imageDetail(attachment.file) }
        : attachment?.kind === 'images'
          ? { kind: 'images' as const, images: attachment.files.map(imageDetail), linkUrl: attachment.linkUrl }
          : attachment,
    })),
  };
}

export function tacticalActionFile(action: TacticalAction, revision: string | null, key: string) {
  const media = storedMedia(action);
  const files = [media.video, ...media.frames.flatMap(({ image, attachment }) => {
    if (attachment?.kind === 'image') return [image, attachment.file];
    if (attachment?.kind === 'images') return [image, ...attachment.files];
    return [image];
  })];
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

export async function saveTacticalAction(
  request: NextRequest,
  workspace: Workspace,
  existing?: TacticalAction,
  requiredCoachId?: string,
) {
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

  const { frames, pitchSettings, pitchTrack, documentHtml, revision: expectedRevision, ...fields } = parsed.data;
  if (existing && expectedRevision !== existing.revision) {
    throw new TacticalActionError('This Tactical Action was changed. Reopen it before saving again.', 409);
  }
  if (requiredCoachId && fields.coachId !== requiredCoachId) {
    throw new TacticalActionError('This action must stay assigned to its coach.', 403);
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
    for (const [index, { attachment: inputAttachment, ...frame }] of frames.entries()) {
      const image = await storeImage(fileFrom(form, `frame-${index}`, MAX_ATTACHMENT_BYTES), directory, `frame-${index}`);
      let attachment: StoredFrame['attachment'];
      if (inputAttachment?.kind === 'images') {
        const files: StoredFile[] = [];
        if (inputAttachment.count > candidateFiles.length) {
          throw new TacticalActionError('One or more frame images are missing.', 400);
        }
        for (let imageIndex = 0; imageIndex < inputAttachment.count; imageIndex++) {
          const key = `attachment-${index}-${imageIndex}`;
          files.push(await storeImage(fileFrom(form, key, MAX_ATTACHMENT_BYTES), directory, key));
        }
        const { linkUrl } = inputAttachment;
        attachment = { kind: 'images', files, ...(linkUrl && { linkUrl }) };
      } else if (inputAttachment?.kind === 'image') {
        const key = `attachment-${index}`;
        attachment = { kind: 'image', file: await storeImage(fileFrom(form, key, MAX_ATTACHMENT_BYTES), directory, key) };
      } else {
        attachment = inputAttachment;
      }
      stored.push({ ...frame, image, ...(attachment && { attachment }) });
    }
    const data = {
      ...fields, ...inWorkspace(workspace), coachName: coachFullName(coach), revision,
      ...(documentHtml !== undefined && { documentHtml: sanitizeRichHtml(documentHtml) || null }),
      media: {
        video,
        frames: stored.sort((a, b) => a.timestampMs - b.timestampMs),
        ...(pitchSettings && { pitchSettings }),
        ...(pitchTrack && { pitchTrack }),
      },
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
