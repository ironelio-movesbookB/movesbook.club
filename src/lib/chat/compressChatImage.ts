/** Leaves room for a voice note and caption inside MAX_CHAT_CONTENT_BYTES. */
export const MAX_CHAT_IMAGE_CHARS = 600_000;

const MAX_DIMENSION = 1600;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read image'));
    img.src = src;
  });
}

/** Small images are returned unchanged; larger ones are scaled down and saved as JPEG. */
export async function compressChatImage(dataUrl: string): Promise<string> {
  if (dataUrl.length <= MAX_CHAT_IMAGE_CHARS) return dataUrl;

  const img = await loadImage(dataUrl);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');

  let scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
  for (let attempt = 0; attempt < 6; attempt++) {
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    // JPEG has no transparency; without this, transparent areas turn black.
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/jpeg', 0.82);
    if (result.length <= MAX_CHAT_IMAGE_CHARS) return result;
    scale *= 0.75;
  }
  throw new Error('Image is too large');
}
