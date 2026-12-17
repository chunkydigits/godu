import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dumpTikTokEmbedDiagnostics } from './tiktok-embed-diagnostics';
import { TikTokVideoPlayer } from './tiktok-video-player';

const TIKTOK_ORIGIN = 'https://www.tiktok.com';

describe('TikTokVideoPlayer', () => {
  let host: HTMLElement;
  let player: TikTokVideoPlayer;
  let posted: { type?: string; value?: unknown }[];

  /** The embed only listens once loaded, so ready is when commands can land. */
  function announceReady(): void {
    const iframe = host.querySelector('iframe')!;
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { 'x-tiktok-player': true, type: 'onPlayerReady' },
        origin: TIKTOK_ORIGIN,
        source: iframe.contentWindow,
      }),
    );
  }

  function types(): (string | undefined)[] {
    return posted.map((message) => message.type);
  }

  function spyOnPost(): void {
    posted = [];
    const iframe = host.querySelector('iframe')!;
    vi.spyOn(iframe.contentWindow!, 'postMessage').mockImplementation(
      (message: unknown) => {
        posted.push(message as { type?: string; value?: unknown });
      },
    );
  }

  beforeEach(async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    player = new TikTokVideoPlayer(host, '123');
    await player.initialise();
    spyOnPost();
  });

  afterEach(async () => {
    await player.destroy();
    host.remove();
    vi.useRealTimers();
  });

  it('replays a pending seek without playing when playback was not requested', async () => {
    await player.pause();
    await player.seek(12);
    posted = [];

    announceReady();

    expect(posted).toEqual(
      expect.arrayContaining([{ 'x-tiktok-player': true, type: 'seekTo', value: 12 }]),
    );
    expect(types()).toContain('pause');
    expect(types()).not.toContain('play');
  });

  it('remounts the embed with autoplay on a user gesture', () => {
    const before = host.querySelector('iframe');
    expect(before?.src).toContain('autoplay=0');

    player.kickstartFromUserGesture(12, { muted: true });

    const after = host.querySelector('iframe');
    expect(after).not.toBe(before);
    expect(after?.allow).toContain('autoplay');
    expect(after?.getAttribute('playsinline')).toBe('true');
    expect(after?.getAttribute('webkit-playsinline')).toBe('true');
    expect(after?.src).toContain('autoplay=1');
    expect(after?.src).toContain('muted=1');
  });

  it('plays on ready when a user gesture asked for playback', () => {
    player.kickstartFromUserGesture(12, { muted: true });
    posted = [];
    spyOnPost();

    announceReady();

    expect(types()).toContain('play');
    expect(types()).toContain('seekTo');
    expect(types()).not.toContain('pause');
  });

  it('retries a seek that has not landed yet', async () => {
    vi.useFakeTimers();
    await player.seek(12);
    posted = [];
    spyOnPost();

    await vi.advanceTimersByTimeAsync(350);

    expect(posted).toEqual(
      expect.arrayContaining([{ 'x-tiktok-player': true, type: 'seekTo', value: 12 }]),
    );
    vi.useRealTimers();
  });

  it('stops retrying once the embed lands on the seek', async () => {
    vi.useFakeTimers();
    await player.seek(12);
    const iframe = host.querySelector('iframe')!;
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          'x-tiktok-player': true,
          type: 'onCurrentTime',
          value: { currentTime: 12, duration: 40 },
        },
        origin: TIKTOK_ORIGIN,
        source: iframe.contentWindow,
      }),
    );
    posted = [];
    spyOnPost();

    await vi.advanceTimersByTimeAsync(700);

    expect(types()).not.toContain('seekTo');
    vi.useRealTimers();
  });

  it('reports playing only while the embed says so', async () => {
    const seen: boolean[] = [];
    player.isPlaying.subscribe((value) => seen.push(value));
    const iframe = host.querySelector('iframe')!;

    for (const state of [3, 1, 2]) {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { 'x-tiktok-player': true, type: 'onStateChange', value: state },
          origin: TIKTOK_ORIGIN,
          source: iframe.contentWindow,
        }),
      );
    }

    expect(seen).toEqual([false, true, false]);
  });

  it('forwards current time so editor seek buttons can step from now', async () => {
    const seen: { currentTime: number; duration: number }[] = [];
    player.timeUpdates.subscribe((update) => seen.push(update));
    const iframe = host.querySelector('iframe')!;

    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          'x-tiktok-player': true,
          type: 'onCurrentTime',
          value: { currentTime: 12.4, duration: 40 },
        },
        origin: TIKTOK_ORIGIN,
        source: iframe.contentWindow,
      }),
    );

    expect(seen).toEqual([{ currentTime: 12.4, duration: 40 }]);
    await expect(player.getCurrentTime()).resolves.toBe(12.4);
  });

  it('records player errors from the embed without sending extra commands', () => {
    const iframe = host.querySelector('iframe')!;
    posted = [];
    spyOnPost();

    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          'x-tiktok-player': true,
          type: 'onPlayerError',
          value: { errorCode: 4001, errorType: 'VIDEO_ERROR' },
        },
        origin: TIKTOK_ORIGIN,
        source: iframe.contentWindow,
      }),
    );
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          'x-tiktok-player': true,
          type: 'onPlayerError',
          value: { errorCode: 8, errorType: 'EVIL_ORIGIN' },
        },
        origin: 'https://evil.example',
        source: iframe.contentWindow,
      }),
    );

    const dumped = dumpTikTokEmbedDiagnostics();
    expect(dumped).toContain('"errorCode":4001');
    expect(dumped).toContain('"errorType":"VIDEO_ERROR"');
    expect(dumped).toContain('https://www.tiktok.com/player/v1/123');
    expect(dumped).not.toContain('EVIL_ORIGIN');
    expect(posted).toEqual([]);
  });

  it('ignores messages that are not from the embed', () => {
    const iframe = host.querySelector('iframe')!;
    const seen: boolean[] = [];
    player.isPlaying.subscribe((value) => seen.push(value));

    window.dispatchEvent(
      new MessageEvent('message', {
        data: { 'x-tiktok-player': true, type: 'onStateChange', value: 1 },
        origin: 'https://evil.example',
        source: iframe.contentWindow,
      }),
    );

    expect(seen).toEqual([false]);
  });
});
