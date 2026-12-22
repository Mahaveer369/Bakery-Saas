const MAX_UPLOAD_DIMENSION = 800;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_IMAGE_DATA_URL_BYTES = 450_000;

/**
 * Resizes and compresses a selected bakery photo in the browser to a compact
 * WebP/JPEG data URL so uploads work identically on Vercel serverless + Supabase Postgres
 * without requiring separate object storage buckets.
 */
export async function compressImageFileToDataUrl(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Please upload a JPG, PNG, or WebP photo.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Photo must be smaller than 8 MB.');
  }

  const bitmap = await loadFileImage(file);
  const scale = Math.min(1, MAX_UPLOAD_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
  const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not process this photo.');
  }
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

  // Try WebP first for smallest size, fall back to JPEG
  let dataUrl = canvas.toDataURL('image/webp', 0.8);
  if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > MAX_IMAGE_DATA_URL_BYTES) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.78);
  }
  if (dataUrl.length > MAX_IMAGE_DATA_URL_BYTES) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.6);
  }
  if (dataUrl.length > MAX_IMAGE_DATA_URL_BYTES) {
    throw new Error('Compressed photo is still too large. Please pick a smaller image.');
  }
  return dataUrl;
}

function loadFileImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export function isValidImageDataUrl(raw: string): boolean {
  if (raw.length > MAX_IMAGE_DATA_URL_BYTES) return false;
  return /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(raw);
}
