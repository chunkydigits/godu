import { describe, expect, it } from 'vitest';
import { isYouTubeOAuthCallbackPath, youTubeOAuthApiCallbackTarget } from './youtube-oauth-callback';

describe('YouTube OAuth callback path', () => {
  it('matches the Google return route', () => {
    expect(isYouTubeOAuthCallbackPath('/youtube/callback')).toBe(true);
    expect(isYouTubeOAuthCallbackPath('/youtube/callback/')).toBe(true);
  });

  it('does not match Auth0, settings, or a public YouTube Godu', () => {
    expect(isYouTubeOAuthCallbackPath('/')).toBe(false);
    expect(isYouTubeOAuthCallbackPath('/settings')).toBe(false);
    expect(isYouTubeOAuthCallbackPath('/youtube/baker')).toBe(false);
    expect(isYouTubeOAuthCallbackPath('/y/baker/loaf')).toBe(false);
    expect(isYouTubeOAuthCallbackPath('/tiktok/callback')).toBe(false);
  });

  it('forwards the query string to the API callback', () => {
    expect(youTubeOAuthApiCallbackTarget('?code=abc&state=xyz')).toContain(
      '/api/me/platform-accounts/youtube/callback?code=abc&state=xyz',
    );
  });
});
