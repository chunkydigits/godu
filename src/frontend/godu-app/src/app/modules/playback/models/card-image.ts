import { environment } from '../../../../environments/environment';

const IMAGE_ID_PATTERN = /^img_[A-Za-z0-9]+$/;

export function isCardImageId(value: string | null | undefined): boolean {
  const trimmed = value?.trim();
  return !!trimmed && trimmed.length <= 64 && IMAGE_ID_PATTERN.test(trimmed);
}

/** Turns an API image path or id into a URL the browser can load. */
export function resolveCardImageSrc(
  imageUrl?: string | null,
  imageId?: string | null,
): string | null {
  const raw = imageUrl?.trim();
  if (raw) {
    if (/^https?:\/\//i.test(raw)) {
      return raw;
    }
    if (raw.startsWith('/')) {
      return `${environment.apiBaseUrl}${raw}`;
    }
  }

  if (isCardImageId(imageId)) {
    return `${environment.apiBaseUrl}/api/images/${imageId!.trim()}`;
  }

  return null;
}
