import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  YouTubeEngineEvents,
  YouTubePlayerEngine,
  YouTubeVideoPlayer,
} from './youtube-video-player';

describe('YouTubeVideoPlayer', () => {
  let host: HTMLElement;
  let player: YouTubeVideoPlayer;
  let events: YouTubeEngineEvents;
  let currentTime = 0;
  let duration = 19;
  const playVideo = vi.fn();
  const pauseVideo = vi.fn();
  const seekTo = vi.fn();
  const mute = vi.fn();
  const unMute = vi.fn();
  const destroy = vi.fn();

  function create(): YouTubeVideoPlayer {
    return new YouTubeVideoPlayer(host, 'dQw4w9WgXcQ', undefined, (_host, _id, next) => {
      events = next;
      const engine: YouTubePlayerEngine = {
        playVideo: () => playVideo(),
        pauseVideo: () => pauseVideo(),
        seekTo: (seconds, allowSeekAhead) => seekTo(seconds, allowSeekAhead),
        getCurrentTime: () => currentTime,
        getDuration: () => duration,
        mute: () => mute(),
        unMute: () => unMute(),
        destroy: () => destroy(),
      };
      next.onReady(engine);
    });
  }

  afterEach(async () => {
    vi.useRealTimers();
    await player?.destroy();
    host?.remove();
    playVideo.mockClear();
    pauseVideo.mockClear();
    seekTo.mockClear();
    mute.mockClear();
    unMute.mockClear();
    destroy.mockClear();
    currentTime = 0;
    duration = 19;
  });

  it('seeks and plays from a user gesture once the iframe API is ready', async () => {
    host = document.createElement('div');
    player = create();
    await player.initialise();

    player.kickstartFromUserGesture(12, { muted: true });

    expect(seekTo).toHaveBeenCalledWith(12, true);
    expect(mute).toHaveBeenCalled();
    expect(playVideo).toHaveBeenCalled();
    await expect(player.getCurrentTime()).resolves.toBe(12);
  });

  it('reports playing only while YouTube says the video is playing', async () => {
    host = document.createElement('div');
    player = create();
    const seen: boolean[] = [];
    player.isPlaying.subscribe((value) => seen.push(value));
    await player.initialise();

    events.onStateChange(3);
    events.onStateChange(1);
    events.onStateChange(2);

    expect(seen).toEqual([false, true, false]);
  });

  it('polls current time and holds a seek until it lands', async () => {
    vi.useFakeTimers();
    host = document.createElement('div');
    player = create();
    const seen: number[] = [];
    player.timeUpdates.subscribe((update) => seen.push(update.currentTime));
    await player.initialise();
    currentTime = 1;
    await player.seek(12);
    seen.length = 0;

    await vi.advanceTimersByTimeAsync(250);
    expect(seekTo).toHaveBeenCalledWith(12, true);
    expect(seen).toEqual([]);
    await expect(player.getCurrentTime()).resolves.toBe(12);

    currentTime = 12.2;
    await vi.advanceTimersByTimeAsync(250);
    expect(seen).toEqual([12.2]);
  });
});
