import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import {
  defaultDocumentExpirySettings,
  type DocumentControlSettings,
  type DocumentExpirySettings,
} from '@/lib/club/documentExpiry/types';

const DIR = join(process.cwd(), 'data', 'club-document-expiry');

function filePath(clubId: string) {
  return join(DIR, `${clubId}.json`);
}

function ensureDir() {
  if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true });
}

function mergeControl(
  base: DocumentControlSettings,
  patch: Partial<DocumentControlSettings> | undefined,
): DocumentControlSettings {
  return {
    enabled: patch?.enabled !== undefined ? Boolean(patch.enabled) : base.enabled,
    blockAfterDays: Math.max(
      0,
      Number(patch?.blockAfterDays !== undefined ? patch.blockAfterDays : base.blockAfterDays) || 0,
    ),
    blocks: {
      access: patch?.blocks?.access !== undefined ? Boolean(patch.blocks.access) : base.blocks.access,
      renewal:
        patch?.blocks?.renewal !== undefined ? Boolean(patch.blocks.renewal) : base.blocks.renewal,
      booking:
        patch?.blocks?.booking !== undefined ? Boolean(patch.blocks.booking) : base.blocks.booking,
    },
  };
}

function mergeSettings(raw: unknown): DocumentExpirySettings {
  const base = defaultDocumentExpirySettings();
  if (!raw || typeof raw !== 'object') return base;
  const o = raw as Partial<DocumentExpirySettings>;
  return {
    alertsEnabled: Boolean(o.alertsEnabled),
    controls: {
      medical: mergeControl(base.controls.medical, o.controls?.medical),
      id_card: mergeControl(base.controls.id_card, o.controls?.id_card),
      passport: mergeControl(base.controls.passport, o.controls?.passport),
      membership: mergeControl(base.controls.membership, o.controls?.membership),
      sports_membership: mergeControl(
        base.controls.sports_membership,
        o.controls?.sports_membership,
      ),
      medical_staff: mergeControl(base.controls.medical_staff, o.controls?.medical_staff),
    },
    channels: { ...base.channels, ...(o.channels || {}) },
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : undefined,
  };
}

export function readDocumentExpirySettings(clubId: string): DocumentExpirySettings {
  try {
    const p = filePath(clubId);
    if (!existsSync(p)) return defaultDocumentExpirySettings();
    return mergeSettings(JSON.parse(readFileSync(p, 'utf8')));
  } catch {
    return defaultDocumentExpirySettings();
  }
}

export function writeDocumentExpirySettings(
  clubId: string,
  settings: DocumentExpirySettings,
): DocumentExpirySettings {
  ensureDir();
  const next = mergeSettings({
    ...settings,
    updatedAt: new Date().toISOString(),
  });
  writeFileSync(filePath(clubId), JSON.stringify(next, null, 2), 'utf8');
  return next;
}
