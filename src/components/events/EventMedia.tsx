'use client';

/* eslint-disable @next/next/no-img-element */
import { CalendarDays, PlayCircle } from 'lucide-react';
import {
  getEventMediaEmbedUrl,
  getEventMediaKind,
  getEventMediaThumbnail,
} from '@/constants/events.constants';

interface EventMediaProps {
  /** "Picture or Video embedded" value (image URL, video file URL, YouTube / Vimeo URL). */
  media: string | null | undefined;
  /** thumb: static preview for cards/lists. player: embedded player (popup). */
  mode?: 'thumb' | 'player';
  className?: string;
}

/**
 * Renders an event picture or embedded video.
 * - thumb: image (or YouTube thumbnail); direct videos show their first frame; other videos a play placeholder.
 * - player: image, <video controls>, or YouTube / Vimeo iframe.
 */
export default function EventMedia({ media, mode = 'thumb', className = '' }: EventMediaProps) {
  const value = (media ?? '').trim();
  const kind = getEventMediaKind(value);

  if (kind === 'none') {
    return (
      <span className={`flex items-center justify-center bg-gray-100 text-gray-300 ${className}`}>
        <CalendarDays className="h-10 w-10" aria-hidden />
      </span>
    );
  }

  if (mode === 'player') {
    if (kind === 'youtube' || kind === 'vimeo') {
      const embed = getEventMediaEmbedUrl(value);
      if (embed) {
        return (
          <iframe
            src={embed}
            title="Event video"
            className={`w-full border-0 ${className}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        );
      }
    }
    if (kind === 'video') {
      return <video src={value} controls className={`w-full bg-black object-contain ${className}`} />;
    }
    return <img src={value} alt="" className={`w-full object-cover ${className}`} />;
  }

  if (kind === 'video') {
    return (
      <span className={`relative block overflow-hidden bg-black ${className}`}>
        <video src={value} muted playsInline preload="metadata" className="h-full w-full object-cover" />
        <PlayCircle className="absolute inset-0 m-auto h-9 w-9 text-white/90 drop-shadow" aria-hidden />
      </span>
    );
  }

  const thumb = getEventMediaThumbnail(value);
  if (!thumb) {
    return (
      <span className={`flex items-center justify-center bg-gray-800 text-white ${className}`}>
        <PlayCircle className="h-10 w-10" aria-hidden />
      </span>
    );
  }
  return (
    <span className={`relative block overflow-hidden ${className}`}>
      <img src={thumb} alt="" className="h-full w-full object-cover" />
      {kind === 'youtube' ? (
        <PlayCircle className="absolute inset-0 m-auto h-9 w-9 text-white/90 drop-shadow" aria-hidden />
      ) : null}
    </span>
  );
}
