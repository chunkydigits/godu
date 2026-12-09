import { environment } from '../../../environments/environment';

export function isYouTubeOAuthCallbackPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return normalized === '/youtube/callback';
}

function windowPathname(): string {
  return typeof window === 'undefined' ? '' : window.location.pathname;
}

function windowSearch(): string {
  return typeof window === 'undefined' ? '' : window.location.search;
}

/** True when this document load is Google returning to the SPA. */
export const isYouTubeOAuthCallback = isYouTubeOAuthCallbackPath(windowPathname());

/**
 * Captured at module load so Auth0 cannot strip `code`/`state` before we bounce
 * to the API.
 */
export const youTubeOAuthCallbackSearch = isYouTubeOAuthCallback ? windowSearch() : '';

export function youTubeOAuthApiCallbackTarget(
  search: string = youTubeOAuthCallbackSearch || windowSearch(),
): string {
  return `${environment.apiBaseUrl}/api/me/platform-accounts/youtube/callback${search}`;
}
