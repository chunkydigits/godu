import { parseYouTubeVideo } from './youtube-video-id';
import { describe, expect, it } from 'vitest';

describe('parseYouTubeVideo', () => {
  it('accepts a bare id and common watch URLs', () => {
    const id = 'dQw4w9WgXcQ';
    const sourceUrl = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    for (const input of [
      id,
      `https://www.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}`,
      `https://youtu.be/${id}?t=30`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/embed/${id}`,
      `https://m.youtube.com/watch?v=${id}&t=12s`,
      `https://www.youtube.com/watch?v=${id}&list=PLxxxx`,
    ]) {
      expect(parseYouTubeVideo(input)).toEqual({ videoId: id, sourceUrl });
    }
    expect(parseYouTubeVideo('https://youtu.be/12345678901')).toEqual({
      videoId: '12345678901',
      sourceUrl: 'https://www.youtube.com/watch?v=12345678901',
    });
  });

  it('rejects playlists, channels, other hosts, and bare TikTok ids', () => {
    expect(parseYouTubeVideo('12345678901')).toBeNull();
    expect(parseYouTubeVideo('')).toBeNull();
    expect(parseYouTubeVideo('https://www.youtube.com/playlist?list=PLxxxx')).toBeNull();
    expect(parseYouTubeVideo('https://www.youtube.com/@jawed')).toBeNull();
    expect(parseYouTubeVideo('https://www.tiktok.com/@user/video/12345678901')).toBeNull();
  });
});
