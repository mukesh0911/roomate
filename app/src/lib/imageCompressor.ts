/**
 * Client-Side Image Compressor (WebP < 200 KB target)
 * Resizes and compresses user avatars and property photos on HTML5 Canvas.
 * Uses adaptive WebP quality/dimension scaling to keep uploads under 200 KB
 * with automatic JPEG fallback for environments without WebP encoding.
 */

export const DEFAULT_MAX_UPLOAD_BYTES = 200 * 1024; // 200 KB

export function dataURLtoBlob(dataUrl: string): Blob {
  const commaIndex = dataUrl.indexOf(',');
  const header = commaIndex > -1 ? dataUrl.slice(0, commaIndex) : '';
  let base64Data = commaIndex > -1 ? dataUrl.slice(commaIndex + 1) : dataUrl;
  try {
    if (base64Data.includes('%')) {
      base64Data = decodeURIComponent(base64Data);
    }
  } catch {
    // Ignore decode error and continue with raw base64
  }
  const cleanBase64 = base64Data.replace(/[\r\n\s]/g, '');
  const mimeMatch = header.match(/:(.*?)(;|$)/);
  const mimeType = mimeMatch && mimeMatch[1] ? mimeMatch[1] : 'image/jpeg';
  const binaryString =
    typeof atob === 'function' ? atob(cleanBase64) : Buffer.from(cleanBase64, 'base64').toString('binary');
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function canvasEncode(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function encodeWithinBudget(
  img: HTMLImageElement,
  initialWidth: number,
  initialHeight: number,
  initialQuality: number,
  targetMaxBytes: number
): Promise<Blob | null> {
  let width = initialWidth;
  let height = initialHeight;
  let preferredMime = 'image/webp';
  let bestBlob: Blob | null = null;

  for (let scaleStep = 0; scaleStep < 3; scaleStep++) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    const ctx = canvas.getContext('2d');
    if (!ctx) return bestBlob;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let q = Math.min(0.88, Math.max(0.45, initialQuality));
    while (q >= 0.42) {
      let blob = await canvasEncode(canvas, preferredMime, q);
      if ((!blob || (preferredMime === 'image/webp' && blob.type !== 'image/webp')) && preferredMime === 'image/webp') {
        // Browser canvas does not encode WebP — fall back cleanly to JPEG.
        preferredMime = 'image/jpeg';
        blob = await canvasEncode(canvas, preferredMime, q);
      }
      if (blob) {
        if (!bestBlob || blob.size < bestBlob.size) bestBlob = blob;
        if (blob.size <= targetMaxBytes) return blob;
      }
      q -= 0.12;
    }

    width *= 0.8;
    height *= 0.8;
  }

  return bestBlob;
}

export async function compressImage(
  source: File | Blob | string,
  maxWidth = 1200,
  maxHeight = 1200,
  quality = 0.82,
  targetMaxBytes = DEFAULT_MAX_UPLOAD_BYTES
): Promise<Blob> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof Image === 'undefined') {
    if (source instanceof Blob) return source;
    if (typeof source === 'string') return dataURLtoBlob(source);
    return source as unknown as Blob;
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    let objectUrl = '';
    const cleanupUrl = () => {
      if (objectUrl) {
        try { URL.revokeObjectURL(objectUrl); } catch { /* ignore */ }
        objectUrl = '';
      }
    };

    const handleLoadedImage = () => {
      const origW = img.width || 1200;
      const origH = img.height || 800;
      cleanupUrl();

      // Fast path: skip wasteful canvas re-encoding when the Blob is already
      // in a compressed web format, fits dimensions, and meets the byte budget.
      if (
        source instanceof Blob &&
        source.size <= targetMaxBytes &&
        origW <= maxWidth &&
        origH <= maxHeight &&
        /^image\/(webp|jpeg|jpg)$/i.test(source.type)
      ) {
        resolve(source);
        return;
      }

      let width = origW;
      let height = origH;

      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else if (height > maxHeight) {
        width = Math.round((width * maxHeight) / height);
        height = maxHeight;
      }

      void encodeWithinBudget(img, width, height, quality, targetMaxBytes).then((blob) => {
        if (blob) resolve(blob);
        else if (source instanceof Blob) resolve(source);
        else if (typeof source === 'string') resolve(dataURLtoBlob(source));
        else resolve(source as unknown as Blob);
      });
    };

    img.onload = handleLoadedImage;
    img.onerror = (err) => {
      cleanupUrl();
      if (source instanceof Blob) resolve(source);
      else if (typeof source === 'string') resolve(dataURLtoBlob(source));
      else reject(err);
    };

    if (typeof source === 'string') {
      img.src = source;
    } else if (source instanceof Blob) {
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        objectUrl = URL.createObjectURL(source);
        img.src = objectUrl;
      } else {
        const reader = new FileReader();
        reader.onload = (event) => {
          img.src = (event.target?.result as string) || '';
        };
        reader.onerror = () => resolve(source);
        reader.readAsDataURL(source);
      }
    } else {
      resolve(source as unknown as Blob);
    }
  });
}
