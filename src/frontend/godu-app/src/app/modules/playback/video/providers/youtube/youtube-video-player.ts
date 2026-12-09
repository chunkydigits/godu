import { NgZone } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import {
  ControllableVideoPlayer,
  KickstartOptions,
  VideoPlayerTimeUpdate,
} from '../../../models/video-player.interface';

/** Subset of the YouTube IFrame API player used by Godu. */
export interface YouTubePlayerEngine {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  mute(): void;
  unMute(): void;
  destroy(): void;
}

export interface YouTubeEngineEvents {
  onReady: (player: YouTubePlayerEngine) => void;
  onStateChange: (state: number) => void;
}

export type YouTubeEngineFactory = (
  host: HTMLElement,
  videoId: string,
  events: YouTubeEngineEvents,
) => void;

interface YtPlayerConstructor {
  new (
    element: HTMLElement,
    options: {
      videoId: string;
      width?: string;
      height?: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YouTubePlayerEngine }) => void;
        onStateChange?: (event: { data: number }) => void;
      };
    },
  ): YouTubePlayerEngine;
}

declare global {
  interface Window {
    YT?: { Player: YtPlayerConstructor };
    onYouTubeIframeAPIReady?: () => void;
  }
}

const PLAYING = 1;
const ENDED = 0;
const PAUSED = 2;
const POLL_MS = 250;
const SEEK_TOLERANCE_SECONDS = 1.25;
const SEEK_MAX_RETRIES = 6;

let apiReady: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) {
    return Promise.resolve();
  }
  if (!apiReady) {
    apiReady = new Promise((resolve) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve();
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(script);
    });
  }
  return apiReady;
}

/** Production engine: official IFrame Player API. Tests inject a fake. */
export function createYouTubeIframeEngine(
  host: HTMLElement,
  videoId: string,
  events: YouTubeEngineEvents,
): void {
  void loadYouTubeIframeApi().then(() => {
    if (!window.YT?.Player) {
      return;
    }
    const mount = document.createElement('div');
    host.replaceChildren(mount);
    new window.YT.Player(mount, {
      videoId,
      width: '100%',
      height: '100%',
      host: 'https://www.youtube-nocookie.com',
      playerVars: {
        playsinline: 1,
        controls: 0,
        rel: 0,
        modestbranding: 1,
        fs: 0,
        disablekb: 1,
        iv_load_policy: 3,
        enablejsapi: 1,
        origin: window.location.origin,
      },
      events: {
        onReady: (event) => events.onReady(event.target),
        onStateChange: (event) => events.onStateChange(event.data),
      },
    });
  });
}

/**
 * YouTube IFrame adapter. Segment looping stays in StepPlaybackService:
 * YouTube's own loop flag repeats the whole video.
 */
export class YouTubeVideoPlayer implements ControllableVideoPlayer {
  private yt: YouTubePlayerEngine | null = null;
  private currentTimeSeconds = 0;
  private durationSeconds = 0;
  private destroyed = false;
  private pendingSeekSeconds: number | null = null;
  private seekMisses = 0;
  private wantPlaying = false;
  private muted = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  private readonly readySubject = new BehaviorSubject<boolean>(false);
  private readonly isPlayingSubject = new BehaviorSubject<boolean>(false);
  private readonly timeUpdatesSubject = new Subject<VideoPlayerTimeUpdate>();

  readonly ready: Observable<boolean> = this.readySubject.asObservable();
  readonly isPlaying: Observable<boolean> = this.isPlayingSubject.asObservable();
  readonly timeUpdates: Observable<VideoPlayerTimeUpdate> =
    this.timeUpdatesSubject.asObservable();

  constructor(
    private readonly hostElement: HTMLElement,
    private readonly externalVideoId: string,
    private readonly ngZone?: NgZone,
    private readonly engine: YouTubeEngineFactory = createYouTubeIframeEngine,
  ) {}

  async initialise(): Promise<void> {
    if (this.destroyed) {
      return;
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) {
          return;
        }
        settled = true;
        resolve();
      };
      const timer = setTimeout(finish, 15000);
      this.engine(this.hostElement, this.externalVideoId, {
        onReady: (player) => {
          clearTimeout(timer);
          this.attachEngine(player);
          finish();
        },
        onStateChange: (state) => this.onState(state),
      });
    });
  }

  kickstartFromUserGesture(startSeconds: number, options?: KickstartOptions): void {
    if (this.destroyed) {
      return;
    }
    if (options?.muted != null) {
      this.muted = options.muted;
    }
    this.wantPlaying = true;
    this.noteSeek(startSeconds);
    this.applyTransport();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMute();
  }

  async play(): Promise<void> {
    this.wantPlaying = true;
    this.applyTransport();
  }

  async pause(): Promise<void> {
    this.wantPlaying = false;
    this.setPlaying(false);
    this.yt?.pauseVideo();
  }

  async seek(seconds: number): Promise<void> {
    this.noteSeek(seconds);
    this.yt?.seekTo(seconds, true);
    this.emitTimeUpdate();
  }

  async getCurrentTime(): Promise<number> {
    return this.currentTimeSeconds;
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    this.wantPlaying = false;
    this.pendingSeekSeconds = null;
    this.stopPoll();
    try {
      this.yt?.destroy();
    } catch {
      // The iframe API throws if destroy races its own teardown.
    }
    this.yt = null;
    this.readySubject.next(false);
    this.setPlaying(false);
    this.hostElement.replaceChildren();
    this.readySubject.complete();
    this.isPlayingSubject.complete();
    this.timeUpdatesSubject.complete();
  }

  private attachEngine(player: YouTubePlayerEngine): void {
    if (this.destroyed) {
      try {
        player.destroy();
      } catch {
        // Already gone.
      }
      return;
    }
    this.yt = player;
    this.readySubject.next(true);
    this.startPoll();
    this.applyTransport();
  }

  private noteSeek(seconds: number): void {
    this.pendingSeekSeconds = seconds;
    this.currentTimeSeconds = seconds;
    this.seekMisses = 0;
  }

  private applyTransport(): void {
    const player = this.yt;
    if (!player) {
      return;
    }
    if (this.pendingSeekSeconds != null) {
      player.seekTo(this.pendingSeekSeconds, true);
    }
    this.applyMute();
    if (this.wantPlaying) {
      player.playVideo();
    } else {
      player.pauseVideo();
    }
  }

  private applyMute(): void {
    if (!this.yt) {
      return;
    }
    if (this.muted) {
      this.yt.mute();
    } else {
      this.yt.unMute();
    }
  }

  private onState(state: number): void {
    if (state === PLAYING) {
      this.setPlaying(true);
    } else if (state === PAUSED || state === ENDED) {
      this.setPlaying(false);
    }
  }

  private startPoll(): void {
    this.stopPoll();
    const schedule = () => {
      this.pollTimer = setInterval(() => this.poll(), POLL_MS);
    };
    if (this.ngZone) {
      this.ngZone.runOutsideAngular(schedule);
    } else {
      schedule();
    }
  }

  private stopPoll(): void {
    if (this.pollTimer != null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private poll(): void {
    const player = this.yt;
    if (!player || this.destroyed) {
      return;
    }

    let actual = 0;
    let duration = this.durationSeconds;
    try {
      actual = player.getCurrentTime() || 0;
      const reported = player.getDuration();
      if (reported > 0) {
        duration = reported;
      }
    } catch {
      return;
    }

    if (this.pendingSeekSeconds != null) {
      if (Math.abs(actual - this.pendingSeekSeconds) <= SEEK_TOLERANCE_SECONDS) {
        this.pendingSeekSeconds = null;
        this.seekMisses = 0;
      } else if (this.seekMisses < SEEK_MAX_RETRIES) {
        this.seekMisses += 1;
        player.seekTo(this.pendingSeekSeconds, true);
        if (this.wantPlaying) {
          player.playVideo();
        }
        return;
      } else {
        this.pendingSeekSeconds = null;
      }
    }

    this.currentTimeSeconds = actual;
    this.durationSeconds = duration;
    this.emitTimeUpdate();
  }

  private emitTimeUpdate(): void {
    this.timeUpdatesSubject.next({
      currentTime: this.currentTimeSeconds,
      duration: this.durationSeconds,
    });
  }

  private setPlaying(playing: boolean): void {
    if (this.isPlayingSubject.value === playing) {
      return;
    }
    this.isPlayingSubject.next(playing);
  }
}
