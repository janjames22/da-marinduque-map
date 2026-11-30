import type { PhotoMeta } from '../data/store';
import { roundPoint } from './coordinates';

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';

// Reads the location and date a camera stored in the photo. Most photos don't carry a location,
// and some phones remove it when a photo is picked, so finding none is a normal result.
export async function readPhotoMeta(file: Blob): Promise<PhotoMeta> {
  const { default: exifr } = await import('exifr/dist/lite.esm.mjs');
  try {
    const tags = await exifr.parse(new Uint8Array(await file.arrayBuffer()), { gps: true });
    const { latitude, longitude, DateTimeOriginal: taken } = tags ?? {};
    return {
      exif_location:
        Number.isFinite(latitude) && Number.isFinite(longitude) ? roundPoint({ lat: latitude, lng: longitude }) : null,
      taken_at: taken instanceof Date && !Number.isNaN(taken.getTime()) ? taken.toISOString() : null,
    };
  } catch {
    return { exif_location: null, taken_at: null }; // not a format that holds this information
  }
}

// What a photo really is, from its first bytes rather than its name or the type the browser gives it
// (docs/SECURITY-PLAN.md, item 12). Null for anything that isn't a JPEG, PNG, WebP or HEIC/HEIF photo.
export function sniffPhotoType(head: Uint8Array): string | null {
  const at = (offset: number, bytes: number[]) => bytes.every((byte, index) => head[offset + index] === byte);
  const ascii = (offset: number, length: number) => String.fromCharCode(...head.subarray(offset, offset + length));
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'image/webp';
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4);
    if (['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx'].includes(brand)) return 'image/heic';
    if (['mif1', 'msf1', 'heif'].includes(brand)) return 'image/heif';
  }
  return null;
}

export async function photoTypeOf(file: Blob): Promise<string | null> {
  return sniffPhotoType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
}

export function photoProblem(file: File): string | null {
  if (!file.type.startsWith('image/')) return 'Choose an image file.';
  if (file.size > MAX_PHOTO_BYTES) return 'That photo is over 10 MB. Choose a smaller one.';
  return null;
}
