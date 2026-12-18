import { AppError } from './errors';

export interface CompressOptions {
  /** Lado mayor máximo en píxeles. */
  maxSize: number;
  /** Calidad 0..1 del codificador. */
  quality: number;
  /** Tamaño máximo del archivo original admitido (bytes). */
  maxInputBytes?: number;
}

export interface CompressedImage {
  blob: Blob;
  width: number;
  height: number;
  mime: 'image/webp' | 'image/jpeg';
  extension: 'webp' | 'jpg';
}

const ACCEPTED = /^image\/(jpeg|png|webp|heic|heif|gif|avif)$/i;

function supportsWebp(): boolean {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  return canvas.toDataURL('image/webp').startsWith('data:image/webp');
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new AppError('FILE_TYPE'));
      },
      mime,
      quality,
    );
  });
}

/**
 * Redimensiona y recomprime una imagen en el dispositivo antes de subirla.
 * Respeta la orientación EXIF y elimina metadatos (incluida la ubicación).
 */
export async function compressImage(
  file: Blob,
  options: CompressOptions,
): Promise<CompressedImage> {
  const maxInput = options.maxInputBytes ?? 25 * 1024 * 1024;
  if (file.size > maxInput) throw new AppError('FILE_TOO_LARGE');
  if (file.type && !ACCEPTED.test(file.type)) throw new AppError('FILE_TYPE');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (cause) {
    throw new AppError('FILE_TYPE', cause);
  }

  const scale = Math.min(1, options.maxSize / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new AppError('UNKNOWN');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const webp = supportsWebp();
  const mime = webp ? 'image/webp' : 'image/jpeg';
  const blob = await canvasToBlob(canvas, mime, options.quality);
  return { blob, width, height, mime, extension: webp ? 'webp' : 'jpg' };
}
