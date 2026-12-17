/**
 * Console telemetry for the TikTok embed iframe.
 * Observes messages only. Does not post commands or change the embed URL.
 *
 * In the browser console:
 *   __goduTikTokEmbedDiagnostics.dump()
 *   __goduTikTokEmbedDiagnostics.clear()
 */

const PREFIX = '[godu:tiktok-embed]';
const TIKTOK_ORIGIN = 'https://www.tiktok.com';
const CURRENT_TIME_LOG_INTERVAL_MS = 1000;
const MAX_ENTRIES = 200;
const SENSITIVE_KEY = /token|email|cookie|authorization|password|phone|secret/i;

const STATE_LABELS: Record<number, string> = {
  [-1]: 'unstarted',
  0: 'ended',
  1: 'playing',
  2: 'paused',
  3: 'buffering',
};

export interface TikTokEmbedDiagnosticEntry {
  at: string;
  elapsedMs: number;
  event: string;
  videoId: string;
  iframeUrl?: string;
  userAgent?: string;
  viewport?: string;
  maxTouchPoints?: number;
  origin?: string;
  value?: unknown;
  errorCode?: number | string | null;
  errorType?: string | null;
  stateLabel?: string;
  note?: string;
}

interface SessionSummary {
  iframeLoaded: boolean;
  onPlayerReady: number;
  onStateChange: number;
  states: string[];
  onPlayerError: number;
  onError: number;
  errors: { errorCode: number | string | null; errorType: string | null }[];
  suppressedCurrentTime: number;
  lastCurrentTime: number | null;
  lastDuration: number | null;
  ignoredOtherFrame: number;
}

interface Session {
  videoId: string;
  iframeUrl: string;
  userAgent: string;
  viewport: string;
  maxTouchPoints: number;
  startedAtMs: number;
  entries: TikTokEmbedDiagnosticEntry[];
  lastCurrentTimeLogMs: number;
  suppressedCurrentTime: number;
  iframeLoaded: boolean;
  ignoredOtherFrame: number;
  lastCurrentTime: number | null;
  lastDuration: number | null;
  truncated: boolean;
}

export interface GoduTikTokEmbedDiagnostics {
  dump: () => string;
  clear: () => void;
}

declare global {
  interface Window {
    __goduTikTokEmbedDiagnostics?: GoduTikTokEmbedDiagnostics;
  }
}

const sessions: Session[] = [];
const openSessions = new Set<Session>();

installConsoleApi();

export function attachTikTokEmbedDiagnostics(
  iframe: HTMLIFrameElement,
  context: { videoId: string; iframeUrl: string },
): () => void {
  const environment = readEnvironment();
  const session: Session = {
    videoId: context.videoId,
    iframeUrl: context.iframeUrl,
    userAgent: environment.userAgent,
    viewport: environment.viewport,
    maxTouchPoints: environment.maxTouchPoints,
    startedAtMs: Date.now(),
    entries: [],
    lastCurrentTimeLogMs: 0,
    suppressedCurrentTime: 0,
    iframeLoaded: false,
    ignoredOtherFrame: 0,
    lastCurrentTime: null,
    lastDuration: null,
    truncated: false,
  };
  sessions.push(session);
  openSessions.add(session);
  record(session, 'session', {
    iframeUrl: session.iframeUrl,
    userAgent: session.userAgent,
    viewport: session.viewport,
    maxTouchPoints: session.maxTouchPoints,
  });

  const onLoad = (): void => {
    session.iframeLoaded = true;
    const currentUrl = iframe.src;
    record(session, 'iframe-load', currentUrl !== session.iframeUrl ? { iframeUrl: currentUrl } : undefined);
  };

  const onMessage = (event: MessageEvent): void => {
    if (event.origin !== TIKTOK_ORIGIN) {
      return;
    }
    if (!isThisIframe(event, iframe)) {
      session.ignoredOtherFrame += 1;
      if (session.ignoredOtherFrame === 1) {
        record(session, 'ignored-message', {
          origin: event.origin,
          note: 'TikTok origin but source is not this iframe; payload not recorded',
        });
      }
      return;
    }
    logIframeMessage(session, event.origin, event.data);
  };

  iframe.addEventListener('load', onLoad);
  window.addEventListener('message', onMessage);

  let stopped = false;
  return () => {
    if (stopped) {
      return;
    }
    stopped = true;
    iframe.removeEventListener('load', onLoad);
    window.removeEventListener('message', onMessage);
    openSessions.delete(session);
    record(session, 'session-end', { value: summarise(session) });
  };
}

export function dumpTikTokEmbedDiagnostics(): string {
  if (sessions.length === 0) {
    return `${PREFIX} no sessions`;
  }
  return sessions
    .map((session) => session.entries.map((entry) => JSON.stringify(entry)).join('\n'))
    .join('\n\n');
}

export function clearTikTokEmbedDiagnostics(): void {
  sessions.length = 0;
  for (const session of openSessions) {
    session.entries.length = 0;
    session.suppressedCurrentTime = 0;
    session.ignoredOtherFrame = 0;
    session.truncated = false;
    sessions.push(session);
    record(session, 'session', {
      iframeUrl: session.iframeUrl,
      userAgent: session.userAgent,
      viewport: session.viewport,
      maxTouchPoints: session.maxTouchPoints,
      note: 'cleared',
    });
  }
}

function installConsoleApi(): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.__goduTikTokEmbedDiagnostics = {
    dump: dumpTikTokEmbedDiagnostics,
    clear: clearTikTokEmbedDiagnostics,
  };
}

function readEnvironment(): { userAgent: string; viewport: string; maxTouchPoints: number } {
  const userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const viewport =
    typeof window === 'undefined' ? '' : `${window.innerWidth}x${window.innerHeight}`;
  const maxTouchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints;
  return { userAgent, viewport, maxTouchPoints };
}

function isThisIframe(event: MessageEvent, iframe: HTMLIFrameElement): boolean {
  try {
    return iframe.contentWindow != null && event.source === iframe.contentWindow;
  } catch {
    return false;
  }
}

function logIframeMessage(session: Session, origin: string, data: unknown): void {
  const payload = asRecord(data);
  if (!payload) {
    record(session, 'postMessage', {
      origin,
      note: 'non-object payload',
      value: typeof data === 'string' ? truncate(data) : typeof data,
    });
    return;
  }

  const type = typeof payload['type'] === 'string' ? payload['type'] : '';
  const playerMessage = payload['x-tiktok-player'] === true;
  const missingFlag = playerMessage ? undefined : 'missing x-tiktok-player flag';
  const value = primitiveFields(payload['value']);

  if (type === 'onCurrentTime') {
    rememberCurrentTime(session, value);
    const now = Date.now();
    if (
      session.lastCurrentTimeLogMs !== 0 &&
      now - session.lastCurrentTimeLogMs < CURRENT_TIME_LOG_INTERVAL_MS
    ) {
      session.suppressedCurrentTime += 1;
      return;
    }
    session.lastCurrentTimeLogMs = now;
    record(session, 'onCurrentTime', { origin, value, note: missingFlag });
    return;
  }

  if (type === 'onPlayerError' || type === 'onError') {
    const error = readError(payload, value);
    record(session, type, {
      origin,
      errorCode: error.errorCode,
      errorType: error.errorType,
      value: error.value,
      note: missingFlag,
    });
    return;
  }

  if (type === 'onStateChange') {
    const stateValue = typeof payload['value'] === 'number' ? payload['value'] : value;
    record(session, 'onStateChange', {
      origin,
      value: stateValue,
      stateLabel: stateLabel(payload['value']),
      note: missingFlag,
    });
    return;
  }

  record(session, type || 'postMessage', {
    origin,
    value,
    note: missingFlag,
  });
}

function rememberCurrentTime(session: Session, value: unknown): void {
  const fields = asFieldRecord(value);
  if (!fields) {
    return;
  }
  if (typeof fields['currentTime'] === 'number') {
    session.lastCurrentTime = fields['currentTime'];
  }
  if (typeof fields['duration'] === 'number') {
    session.lastDuration = fields['duration'];
  }
}

function readError(
  payload: Record<string, unknown>,
  value: unknown,
): { errorCode: number | string | null; errorType: string | null; value: unknown } {
  const fields = asFieldRecord(value);
  const top = asFieldRecord(primitiveFields(payload));
  let errorCode = field(fields, 'errorCode', 'error_code', 'code') ?? field(top, 'errorCode', 'error_code');
  if ((errorCode == null || errorCode === '') && typeof payload['value'] === 'number') {
    errorCode = payload['value'];
  }
  const errorTypeRaw = field(fields, 'errorType', 'error_type') ?? field(top, 'errorType', 'error_type');
  return {
    errorCode: typeof errorCode === 'number' || typeof errorCode === 'string' ? errorCode : null,
    errorType: typeof errorTypeRaw === 'string' ? errorTypeRaw : null,
    value,
  };
}

function stateLabel(value: unknown): string | undefined {
  return typeof value === 'number' ? STATE_LABELS[value] : undefined;
}

function summarise(session: Session): SessionSummary {
  let onPlayerReady = 0;
  let onStateChange = 0;
  let onPlayerError = 0;
  let onError = 0;
  const states: string[] = [];
  const errors: SessionSummary['errors'] = [];

  for (const entry of session.entries) {
    if (entry.event === 'onPlayerReady') {
      onPlayerReady += 1;
    } else if (entry.event === 'onStateChange') {
      onStateChange += 1;
      states.push(entry.stateLabel ? `${String(entry.value)} ${entry.stateLabel}` : String(entry.value));
    } else if (entry.event === 'onPlayerError') {
      onPlayerError += 1;
      errors.push({ errorCode: entry.errorCode ?? null, errorType: entry.errorType ?? null });
    } else if (entry.event === 'onError') {
      onError += 1;
      errors.push({ errorCode: entry.errorCode ?? null, errorType: entry.errorType ?? null });
    }
  }

  return {
    iframeLoaded: session.iframeLoaded,
    onPlayerReady,
    onStateChange,
    states,
    onPlayerError,
    onError,
    errors,
    suppressedCurrentTime: session.suppressedCurrentTime,
    lastCurrentTime: session.lastCurrentTime,
    lastDuration: session.lastDuration,
    ignoredOtherFrame: session.ignoredOtherFrame,
  };
}

function record(
  session: Session,
  event: string,
  extra?: Partial<TikTokEmbedDiagnosticEntry>,
): void {
  if (session.truncated) {
    return;
  }
  if (session.entries.length >= MAX_ENTRIES) {
    session.truncated = true;
    const cap: TikTokEmbedDiagnosticEntry = {
      at: new Date().toISOString(),
      elapsedMs: Math.max(0, Date.now() - session.startedAtMs),
      event: 'truncated',
      videoId: session.videoId,
      note: `stopped after ${MAX_ENTRIES} entries`,
    };
    session.entries.push(cap);
    console.info(formatLine(cap), cap);
    return;
  }

  const entry: TikTokEmbedDiagnosticEntry = {
    at: new Date().toISOString(),
    elapsedMs: Math.max(0, Date.now() - session.startedAtMs),
    event,
    videoId: session.videoId,
  };
  if (extra) {
    assignDefined(entry, extra);
  }
  session.entries.push(entry);
  console.info(formatLine(entry), entry);
}

function formatLine(entry: TikTokEmbedDiagnosticEntry): string {
  const parts = [`${PREFIX} ${entry.at} +${entry.elapsedMs}ms ${entry.event} videoId=${entry.videoId}`];
  if (entry.event === 'session') {
    parts.push(`iframeUrl=${entry.iframeUrl ?? ''}`);
  }
  if (entry.errorCode != null) {
    parts.push(`errorCode=${entry.errorCode}`);
  }
  if (entry.errorType) {
    parts.push(`errorType=${entry.errorType}`);
  }
  if (entry.event === 'onStateChange') {
    parts.push(`value=${String(entry.value)}`);
    if (entry.stateLabel) {
      parts.push(`state=${entry.stateLabel}`);
    }
  }
  if (entry.event === 'session-end' && entry.value && typeof entry.value === 'object') {
    const summary = entry.value as SessionSummary;
    parts.push(
      `iframeLoaded=${summary.iframeLoaded} onPlayerReady=${summary.onPlayerReady} onPlayerError=${summary.onPlayerError} onError=${summary.onError}`,
    );
  }
  if (entry.note) {
    parts.push(entry.note);
  }
  return parts.join(' ');
}

function assignDefined(
  entry: TikTokEmbedDiagnosticEntry,
  extra: Partial<TikTokEmbedDiagnosticEntry>,
): void {
  const target = entry as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) {
      target[key] = value;
    }
  }
}

function asRecord(data: unknown): Record<string, unknown> | null {
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
    return null;
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }
  return null;
}

function primitiveFields(value: unknown): unknown {
  if (value == null || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    return truncate(value);
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY.test(key)) {
      out[key] = '[redacted]';
      continue;
    }
    if (entry == null || typeof entry === 'number' || typeof entry === 'boolean') {
      out[key] = entry ?? null;
    } else if (typeof entry === 'string') {
      out[key] = truncate(entry);
    }
  }
  return out;
}

function asFieldRecord(value: unknown): Record<string, string | number | boolean | null> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, string | number | boolean | null>;
}

function field(
  fields: Record<string, string | number | boolean | null> | null,
  ...keys: string[]
): string | number | boolean | null | undefined {
  if (!fields) {
    return undefined;
  }
  for (const key of keys) {
    const value = fields[key];
    if (value != null && value !== '') {
      return value;
    }
  }
  return undefined;
}

function truncate(value: string): string {
  return value.length > 180 ? `${value.slice(0, 180)}…` : value;
}
