const MAX_EXTERNAL_URL_LENGTH = 2048;

/** Absolute http(s) URL, adding https when the creator typed a bare host. */
export function normaliseExternalUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > MAX_EXTERNAL_URL_LENGTH) {
    return null;
  }

  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isExternalUrl(value: string | null | undefined): boolean {
  return !value?.trim() || normaliseExternalUrl(value) != null;
}

export function externalUrlLabel(value: string | null | undefined): string | null {
  const href = normaliseExternalUrl(value);
  if (!href) {
    return null;
  }
  try {
    return new URL(href).hostname.replace(/^www\./i, '');
  } catch {
    return href;
  }
}
