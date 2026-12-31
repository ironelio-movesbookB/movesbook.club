'use client';

interface ExerciseVideoPlayerProps {
  mediaType: 'local' | 'embed';
  videoUrl: string;
  title?: string;
  poster?: string | null;
  className?: string;
}

/** Plays the uploaded video, or the embedded player (isolated in a sandboxed iframe). */
export default function ExerciseVideoPlayer({
  mediaType,
  videoUrl,
  title = 'Exercise video',
  poster,
  className = '',
}: ExerciseVideoPlayerProps) {
  if (mediaType === 'local') {
    return (
      <video
        src={videoUrl}
        poster={poster ?? undefined}
        controls
        playsInline
        preload="metadata"
        className={`w-full bg-black object-contain ${className}`}
      />
    );
  }
  return (
    <iframe
      src={videoUrl}
      title={title}
      className={`w-full border-0 bg-black ${className}`}
      sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share"
      referrerPolicy="strict-origin-when-cross-origin"
      allowFullScreen
    />
  );
}
