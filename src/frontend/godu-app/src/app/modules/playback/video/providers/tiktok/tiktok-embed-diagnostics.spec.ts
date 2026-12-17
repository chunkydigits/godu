import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  attachTikTokEmbedDiagnostics,
  clearTikTokEmbedDiagnostics,
  dumpTikTokEmbedDiagnostics,
} from './tiktok-embed-diagnostics';

const TIKTOK_ORIGIN = 'https://www.tiktok.com';
const VIDEO_ID = '7668570367119691030';
const IFRAME_URL = `https://www.tiktok.com/player/v1/${VIDEO_ID}?autoplay=0`;

describe('TikTok embed diagnostics', () => {
  let iframe: HTMLIFrameElement;
  let detach: () => void;

  function post(data: unknown, origin = TIKTOK_ORIGIN, source?: MessageEventSource | null): void {
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        origin,
        source: source === undefined ? iframe.contentWindow : source,
      }),
    );
  }

  beforeEach(() => {
    iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    clearTikTokEmbedDiagnostics();
    detach = attachTikTokEmbedDiagnostics(iframe, { videoId: VIDEO_ID, iframeUrl: IFRAME_URL });
  });

  afterEach(() => {
    detach();
    iframe.remove();
    clearTikTokEmbedDiagnostics();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('logs the video id, iframe URL, and user agent with timestamps', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    clearTikTokEmbedDiagnostics();

    const dumped = dumpTikTokEmbedDiagnostics();
    const session = dumped.split('\n')[0];
    const entry = JSON.parse(session) as {
      at: string;
      elapsedMs: number;
      event: string;
      videoId: string;
      iframeUrl: string;
      userAgent: string;
    };

    expect(entry.event).toBe('session');
    expect(entry.videoId).toBe(VIDEO_ID);
    expect(entry.iframeUrl).toBe(IFRAME_URL);
    expect(entry.userAgent).toBe(navigator.userAgent);
    expect(entry.elapsedMs).toBeGreaterThanOrEqual(0);
    expect(entry.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(info).toHaveBeenCalledWith(expect.stringContaining('[godu:tiktok-embed]'), expect.anything());
    expect(window.__goduTikTokEmbedDiagnostics?.dump()).toBe(dumped);
  });

  it('records ready, state, and player error messages from this iframe', () => {
    post({ 'x-tiktok-player': true, type: 'onPlayerReady' });
    post({ 'x-tiktok-player': true, type: 'onStateChange', value: 1 });
    post({
      'x-tiktok-player': true,
      type: 'onPlayerError',
      value: { errorCode: 3002, errorType: 'AUTOPLAY_ERROR', errorMessage: 'autoplay blocked' },
    });

    const dumped = dumpTikTokEmbedDiagnostics();
    expect(dumped).toContain('"event":"onPlayerReady"');
    expect(dumped).toContain('"event":"onStateChange"');
    expect(dumped).toContain('"value":1');
    expect(dumped).toContain('"stateLabel":"playing"');
    expect(dumped).toContain('"event":"onPlayerError"');
    expect(dumped).toContain('"errorCode":3002');
    expect(dumped).toContain('"errorType":"AUTOPLAY_ERROR"');
    expect(dumped).toContain('autoplay blocked');
  });

  it('records other iframe messages and drops payloads from a different frame', () => {
    const other = document.createElement('iframe');
    document.body.appendChild(other);
    post({ 'x-tiktok-player': true, type: 'onMute', value: true });
    post({ type: 'promoVisible' });
    post(
      { 'x-tiktok-player': true, type: 'onPlayerError', value: { errorCode: 9, errorType: 'OTHER_FRAME' } },
      TIKTOK_ORIGIN,
      other.contentWindow,
    );
    post(
      { 'x-tiktok-player': true, type: 'onPlayerError', value: { errorCode: 8, errorType: 'EVIL_ORIGIN' } },
      'https://evil.example',
    );

    const dumped = dumpTikTokEmbedDiagnostics();
    expect(dumped).toContain('"event":"onMute"');
    expect(dumped).toContain('"event":"promoVisible"');
    expect(dumped).toContain('missing x-tiktok-player flag');
    expect(dumped).not.toContain('OTHER_FRAME');
    expect(dumped).not.toContain('EVIL_ORIGIN');
    expect(dumped).toContain('source is not this iframe');
    other.remove();
  });

  it('does not post commands to the iframe', () => {
    const postMessage = vi.spyOn(iframe.contentWindow!, 'postMessage');
    post({ 'x-tiktok-player': true, type: 'onPlayerReady' });
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('samples onCurrentTime and redacts sensitive fields', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
    detach();
    clearTikTokEmbedDiagnostics();
    detach = attachTikTokEmbedDiagnostics(iframe, { videoId: VIDEO_ID, iframeUrl: IFRAME_URL });

    post({
      'x-tiktok-player': true,
      type: 'onCurrentTime',
      value: { currentTime: 1, duration: 9, access_token: 'secret-token' },
    });
    vi.setSystemTime(new Date('2026-12-16T12:00:00.400Z'));
    post({
      'x-tiktok-player': true,
      type: 'onCurrentTime',
      value: { currentTime: 1.4, duration: 9 },
    });
    vi.setSystemTime(new Date('2026-12-16T12:00:01.400Z'));
    post({
      'x-tiktok-player': true,
      type: 'onCurrentTime',
      value: { currentTime: 2.4, duration: 9 },
    });

    const currentTimeLines = dumpTikTokEmbedDiagnostics()
      .split('\n')
      .filter((line) => line.includes('"event":"onCurrentTime"'));
    expect(currentTimeLines).toHaveLength(2);
    expect(dumpTikTokEmbedDiagnostics()).toContain('[redacted]');
    expect(dumpTikTokEmbedDiagnostics()).not.toContain('secret-token');
  });

  it('closes a session with a summary and no error when none was reported', () => {
    iframe.dispatchEvent(new Event('load'));
    post({ 'x-tiktok-player': true, type: 'onPlayerReady' });
    detach();

    const end = dumpTikTokEmbedDiagnostics()
      .split('\n')
      .find((line) => line.includes('"event":"session-end"'));
    expect(end).toBeTruthy();
    const entry = JSON.parse(end!) as { value: { iframeLoaded: boolean; onPlayerReady: number; onPlayerError: number; errors: unknown[] } };
    expect(entry.value).toMatchObject({
      iframeLoaded: true,
      onPlayerReady: 1,
      onPlayerError: 0,
      errors: [],
    });
  });
});
