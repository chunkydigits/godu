const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const HOSTS = new Set([
  'youtu.be',
  'www.youtu.be',
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

export interface ParsedYouTubeVideo {
  videoId: string;
  sourceUrl: string;
}

/** Parses a YouTube id or watch / shorts / youtu.be URL. */
export function parseYouTubeVideo(input: string | null | undefined): ParsedYouTubeVideo | null {
  const trimmed = input?.trim() ?? '';
  if (!trimmed) {
    return null;
  }

  // An all-digit token is a TikTok id. YouTube ids in a URL are still accepted.
  const videoId =
    VIDEO_ID.test(trimmed) && !/^\d{11}$/.test(trimmed) ? trimmed : videoIdFromUrl(trimmed);
  if (!videoId) {
    return null;
  }

  return { videoId, sourceUrl: buildYouTubeSourceUrl(videoId) };
}

export function buildYouTubeSourceUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/** Channel handle without @. YouTube handles allow letters, numbers, dot, underscore, and hyphen. */
export function importedYouTubeHandle(value: string | null | undefined): string | null {
  const handle = value?.trim().replace(/^@/, '').toLowerCase() ?? '';
  if (!/^[\p{L}\p{N}._-]{2,80}$/u.test(handle)) {
    return null;
  }
  return handle;
}

function videoIdFromUrl(input: string): string | null {
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase();
    if (!HOSTS.has(host)) {
      return null;
    }

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return VIDEO_ID.test(id) ? id : null;
    }

    const segments = url.pathname.split('/').filter(Boolean);
    if (
      segments.length >= 2 &&
      (segments[0] === 'shorts' ||
        segments[0] === 'embed' ||
        segments[0] === 'live' ||
        segments[0] === 'v') &&
      VIDEO_ID.test(segments[1])
    ) {
      return segments[1];
    }

    const id = url.searchParams.get('v') ?? '';
    return VIDEO_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}
