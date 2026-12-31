/** Browser helpers for Add OGP exercise: upload of videos and pictures. */
import { EXERCISE_VIDEO_MAX_BYTES, EXERCISE_VIDEO_MIME_EXT } from '@/lib/exercises/exerciseMedia';

const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
export const EXERCISE_PICTURE_ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';
export const EXERCISE_VIDEO_ACCEPT = Object.keys(EXERCISE_VIDEO_MIME_EXT).join(',');

async function upload(url: string, body: FormData, adminContext: boolean): Promise<string> {
  const [first, second] = adminContext ? ['adminToken', 'token'] : ['token', 'adminToken'];
  const token = localStorage.getItem(first) || localStorage.getItem(second);
  if (!token) throw new Error('Not authenticated');
  const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
  const data = await res.json().catch(() => null);
  if (!res.ok || typeof data?.path !== 'string') {
    if (typeof data?.error === 'string') throw new Error(data.error);
    throw new Error(res.status === 413 ? 'The file is too large for the server' : 'Upload failed');
  }
  return data.path;
}

export async function uploadExercisePicture(file: File, adminContext: boolean): Promise<string> {
  if (!EXERCISE_PICTURE_ACCEPT.split(',').includes(file.type)) {
    throw new Error('Use a JPG, PNG, GIF or WebP picture');
  }
  if (file.size > PICTURE_MAX_BYTES) throw new Error('The picture exceeds the 5MB limit');
  const body = new FormData();
  body.append('file', file);
  body.append('type', 'picture');
  return upload('/api/news/upload-image', body, adminContext);
}

/** One frame of the video as JPEG (cover in the list). Rejects when the browser cannot play the file. */
function captureVideoFrame(file: File): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    const src = URL.createObjectURL(file);
    const video = document.createElement('video');
    const finish = (done: () => void) => {
      clearTimeout(timer);
      video.onerror = video.onloadeddata = video.onseeked = null;
      video.removeAttribute('src');
      URL.revokeObjectURL(src);
      done();
    };
    const timer = setTimeout(() => finish(() => resolve(null)), 10000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onerror = () =>
      finish(() => reject(new Error('This video cannot be played in the browser. Use an MP4 (H.264) or WebM video.')));
    video.onloadeddata = () => {
      video.currentTime = Number.isFinite(video.duration) ? Math.min(1, video.duration / 2) : 0.1;
    };
    video.onseeked = () => {
      const scale = Math.min(1, 960 / (video.videoWidth || 960));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx || !canvas.width || !canvas.height) return finish(() => resolve(null));
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => finish(() => resolve(blob)), 'image/jpeg', 0.85);
    };
    video.src = src;
  });
}

export async function uploadExerciseVideo(
  file: File,
  adminContext: boolean
): Promise<{ videoUrl: string; cover: string | null }> {
  if (!EXERCISE_VIDEO_MIME_EXT[file.type]) throw new Error('Use an MP4 or WebM video');
  if (file.size > EXERCISE_VIDEO_MAX_BYTES) throw new Error('The video exceeds the 80MB limit');
  const frame = await captureVideoFrame(file);
  const body = new FormData();
  body.append('file', file);
  const videoUrl = await upload('/api/exercises/upload-video', body, adminContext);
  // The cover is optional: without it the list shows the start picture or a video icon.
  const cover = frame
    ? await uploadExercisePicture(new File([frame], 'cover.jpg', { type: 'image/jpeg' }), adminContext).catch(
        () => null
      )
    : null;
  return { videoUrl, cover };
}
