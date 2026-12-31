import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  EMPTY_EXERCISE_MEDIA,
  pickExerciseMedia,
  type ExerciseMediaDetails,
} from '@/lib/exercises/exerciseMedia';

/*
 * Raw SQL, like the other late-added exercise_ogp_articles columns: it keeps working while a
 * running server still holds a Prisma client generated before the columns existed.
 */

export async function loadExerciseMedia(ids: string[]): Promise<Map<string, ExerciseMediaDetails>> {
  const map = new Map<string, ExerciseMediaDetails>();
  if (ids.length === 0) return map;
  try {
    const rows = await prisma.$queryRaw<Array<{ id: string } & Record<keyof ExerciseMediaDetails, string | null>>>`
      SELECT id, mediaType, videoUrl, exerciseName, translations, startPicture, endPicture, infoPageUrl
      FROM exercise_ogp_articles WHERE id IN (${Prisma.join(ids)})
    `;
    for (const row of rows) map.set(row.id, pickExerciseMedia(row));
  } catch (e) {
    console.warn('exercise_ogp_articles: video / pictures columns read failed (migration missing?)', e);
  }
  return map;
}

export function exerciseMediaFor(
  map: Map<string, ExerciseMediaDetails>,
  id: string
): ExerciseMediaDetails {
  return map.get(id) ?? EMPTY_EXERCISE_MEDIA;
}

export async function saveExerciseMedia(id: string, media: ExerciseMediaDetails): Promise<void> {
  await prisma.$executeRaw`
    UPDATE exercise_ogp_articles
    SET mediaType = ${media.mediaType},
        videoUrl = ${media.videoUrl},
        exerciseName = ${media.exerciseName},
        translations = ${Object.keys(media.translations).length > 0 ? JSON.stringify(media.translations) : null},
        startPicture = ${media.startPicture},
        endPicture = ${media.endPicture},
        infoPageUrl = ${media.infoPageUrl}
    WHERE id = ${id}
  `;
}
