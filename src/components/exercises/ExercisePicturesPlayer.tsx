'use client';

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from 'react';
import { EXERCISE_PICTURES_DELAY_MS } from '@/lib/exercises/exerciseMedia';

interface ExercisePicturesPlayerProps {
  startPicture: string | null;
  endPicture: string | null;
  className?: string;
}

/** Shows the start and the end picture in turn, as an endless animation of the movement. */
export default function ExercisePicturesPlayer({
  startPicture,
  endPicture,
  className = '',
}: ExercisePicturesPlayerProps) {
  const pictures = [startPicture, endPicture].filter((p): p is string => !!p);
  const animated = pictures.length > 1;
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
    if (!animated) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % 2), EXERCISE_PICTURES_DELAY_MS);
    return () => clearInterval(timer);
  }, [animated, startPicture, endPicture]);

  return (
    <div className={`relative overflow-hidden bg-white ${className}`} data-testid="pictures-player">
      {/* Both pictures stay loaded, so the change is immediate. */}
      {pictures.map((src, i) => (
        <img
          key={`${i}-${src}`}
          src={src}
          alt={i === 0 ? 'Start position' : 'End position'}
          aria-hidden={i !== index}
          className={`absolute inset-0 h-full w-full object-contain ${i === index ? 'visible' : 'invisible'}`}
        />
      ))}
    </div>
  );
}
