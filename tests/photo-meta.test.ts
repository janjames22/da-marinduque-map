import { describe, expect, it } from 'vitest';
import { photoProblem, readPhotoMeta, sniffPhotoType } from '../src/modules/intervention-map/lib/photo-meta';
import { jpegWithGps, PLAIN_PNG } from './helpers/exif-fixture';

describe('readPhotoMeta', () => {
  it('reads the location from a geotagged JPEG', async () => {
    const { exif_location } = await readPhotoMeta(new Blob([jpegWithGps(13.4671, 122.0686)], { type: 'image/jpeg' }));
    expect(exif_location?.lat).toBeCloseTo(13.4671, 4);
    expect(exif_location?.lng).toBeCloseTo(122.0686, 4);
  });

  it('reads south and west as negative', async () => {
    const { exif_location } = await readPhotoMeta(new Blob([jpegWithGps(-13.5, -122.25)], { type: 'image/jpeg' }));
    expect(exif_location?.lat).toBeCloseTo(-13.5, 4);
    expect(exif_location?.lng).toBeCloseTo(-122.25, 4);
  });

  it('finds nothing in a photo with no location', async () => {
    expect(await readPhotoMeta(new Blob([PLAIN_PNG], { type: 'image/png' }))).toEqual({ exif_location: null, taken_at: null });
  });

  it('finds nothing in a file that isn\'t really a photo', async () => {
    expect(await readPhotoMeta(new Blob(['not an image'], { type: 'image/jpeg' }))).toEqual({ exif_location: null, taken_at: null });
  });
});

describe('photoProblem', () => {
  it('accepts an image within the size limit', () => {
    expect(photoProblem(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).toBeNull();
  });

  it('rejects other files and oversized photos', () => {
    expect(photoProblem(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).toContain('image');
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'a.jpg', { type: 'image/jpeg' });
    expect(photoProblem(big)).toContain('10 MB');
  });
});

// docs/SECURITY-PLAN.md, item 12: a photo is what its bytes say, whatever its name.
describe('sniffPhotoType', () => {
  const bytes = (...values: (number | string)[]) =>
    new Uint8Array(values.flatMap((value) => (typeof value === 'string' ? [...value].map((c) => c.charCodeAt(0)) : [value])));
  it('knows JPEG, PNG, WebP and HEIC by their first bytes', () => {
    expect(sniffPhotoType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffPhotoType(PLAIN_PNG)).toBe('image/png');
    expect(sniffPhotoType(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))).toBe('image/webp');
    expect(sniffPhotoType(bytes(0, 0, 0, 24, 'ftyp', 'heic'))).toBe('image/heic');
    expect(sniffPhotoType(bytes(0, 0, 0, 24, 'ftyp', 'mif1'))).toBe('image/heif');
  });

  it('refuses anything else, such as a page or a script named .jpg', () => {
    expect(sniffPhotoType(bytes('<html><script>'))).toBeNull();
    expect(sniffPhotoType(bytes('%PDF-1.7'))).toBeNull();
    expect(sniffPhotoType(new Uint8Array())).toBeNull();
  });
});
