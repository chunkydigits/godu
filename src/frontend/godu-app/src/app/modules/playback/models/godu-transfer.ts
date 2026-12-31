import { CreateStepsItemRequest, ApiStepDefinitionRequest, ApiVideoReferenceRequest } from './api-steps-item.model';
import { GoduPlaybackSettings } from './godu-playback-settings';
import {
  activityCount,
  normaliseCardSeconds,
  normaliseGapMessage,
  normaliseGapSeconds,
  normaliseOptionalCardColour,
  resolveGoduCardColours,
  stepEntryKind,
} from './step-entry';
import { VideoProvider } from './video-provider.enum';
import { usesVideoContent } from './video-reference.model';

/** Clipboard document for moving a Godu between environments. */
export const GODU_TRANSFER_FORMAT = 'godu-transfer';
export const GODU_TRANSFER_VERSION = 1;

const MAX_TRANSFER_CHARS = 500_000;
const MAX_STEPS = 500;

export interface GoduTransfer {
  format: typeof GODU_TRANSFER_FORMAT;
  version: typeof GODU_TRANSFER_VERSION;
  title: string;
  description?: string | null;
  creatorDisplayName?: string | null;
  slug?: string | null;
  continuousSoundtrack: boolean;
  gapSeconds?: number | null;
  gapMessage?: string | null;
  playGapPriorToStart?: boolean;
  startGapSeconds?: number | null;
  startGapMessage?: string | null;
  repeatCount?: number | null;
  timingBeepSeconds?: number | null;
  cardBackgroundColor?: string | null;
  cardTextColor?: string | null;
  coverImageId?: string | null;
  externalUrl?: string | null;
  recommendedPlaybackSettings?: GoduPlaybackSettings | null;
  useVideoContent: boolean;
  video: ApiVideoReferenceRequest;
  steps: ApiStepDefinitionRequest[];
}

export type GoduTransferParse =
  | { ok: true; transfer: GoduTransfer }
  | { ok: false; error: string };

/** The save payload, without ids that only exist in one environment. */
export function buildGoduTransfer(request: CreateStepsItemRequest): GoduTransfer {
  return {
    format: GODU_TRANSFER_FORMAT,
    version: GODU_TRANSFER_VERSION,
    title: request.title,
    description: request.description ?? null,
    creatorDisplayName: request.creatorDisplayName ?? null,
    slug: request.slug?.trim() || null,
    continuousSoundtrack: !!request.continuousSoundtrack,
    gapSeconds: request.gapSeconds ?? null,
    gapMessage: request.gapMessage ?? null,
    playGapPriorToStart: !!request.playGapPriorToStart,
    startGapSeconds: request.startGapSeconds ?? null,
    startGapMessage: request.startGapMessage ?? null,
    repeatCount: request.repeatCount ?? null,
    timingBeepSeconds: request.timingBeepSeconds ?? null,
    cardBackgroundColor: request.cardBackgroundColor ?? null,
    cardTextColor: request.cardTextColor ?? null,
    coverImageId: request.coverImageId ?? null,
    externalUrl: request.externalUrl ?? null,
    recommendedPlaybackSettings: request.recommendedPlaybackSettings ?? null,
    useVideoContent: request.useVideoContent !== false,
    video: { ...request.video },
    steps: request.steps.map((step) => {
      const { id: _id, ...portable } = step;
      return portable;
    }),
  };
}

/**
 * Accepts a Godu export, or a steps-item / create payload with the same fields.
 * Step ids and account ids are dropped so the destination can create its own.
 */
export function parseGoduTransfer(raw: string): GoduTransferParse {
  const text = raw.trim();
  if (!text) {
    return { ok: false, error: 'Paste the Godu JSON first.' };
  }
  if (text.length > MAX_TRANSFER_CHARS) {
    return { ok: false, error: 'That JSON is too large to import.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That is not valid JSON.' };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Godu JSON must be an object.' };
  }
  if (parsed['format'] != null && parsed['format'] !== GODU_TRANSFER_FORMAT) {
    return { ok: false, error: 'This JSON is not a Godu export.' };
  }
  if (parsed['version'] != null && parsed['version'] !== GODU_TRANSFER_VERSION) {
    return { ok: false, error: 'This Godu export is from a newer version.' };
  }

  const title = readString(parsed['title']);
  if (!title) {
    return { ok: false, error: 'The Godu JSON needs a title.' };
  }

  const useVideo = usesVideoContent({
    useVideoContent: typeof parsed['useVideoContent'] === 'boolean' ? parsed['useVideoContent'] : undefined,
    video: isRecord(parsed['video'])
      ? {
          provider: readString(parsed['video']['provider']) ?? undefined,
          externalVideoId: readString(parsed['video']['externalVideoId']) ?? undefined,
        }
      : null,
  });

  const video = readVideo(parsed['video'], useVideo);
  if ('error' in video) {
    return video;
  }

  if (!Array.isArray(parsed['steps'])) {
    return { ok: false, error: 'The Godu JSON needs a steps list.' };
  }
  if (parsed['steps'].length === 0 || parsed['steps'].length > MAX_STEPS) {
    return { ok: false, error: 'The Godu JSON needs between 1 and 500 steps.' };
  }

  const steps: ApiStepDefinitionRequest[] = [];
  for (let index = 0; index < parsed['steps'].length; index += 1) {
    const step = readStep(parsed['steps'][index], index, useVideo);
    if ('error' in step) {
      return step;
    }
    steps.push(step);
  }
  if (activityCount(steps) === 0) {
    return { ok: false, error: 'A Godu needs at least one step or card.' };
  }

  const repeatCount = readOptionalNumber(parsed['repeatCount']);
  const timingBeepSeconds = readOptionalNumber(parsed['timingBeepSeconds']);
  const gapSeconds = normaliseOptionalGap(parsed['gapSeconds']);
  const goduColours = resolveGoduCardColours({
    cardBackgroundColor: readString(parsed['cardBackgroundColor']),
    cardTextColor: readString(parsed['cardTextColor']),
    steps,
  });

  return {
    ok: true,
    transfer: {
      format: GODU_TRANSFER_FORMAT,
      version: GODU_TRANSFER_VERSION,
      title,
      description: readString(parsed['description']),
      creatorDisplayName: readString(parsed['creatorDisplayName']),
      slug: readString(parsed['slug']),
      continuousSoundtrack: parsed['continuousSoundtrack'] === true && useVideo,
      gapSeconds,
      gapMessage: normaliseGapMessage(readString(parsed['gapMessage'])),
      playGapPriorToStart: parsed['playGapPriorToStart'] === true && useVideo,
      startGapSeconds: normaliseOptionalGap(parsed['startGapSeconds']),
      startGapMessage: normaliseGapMessage(readString(parsed['startGapMessage'])),
      repeatCount: repeatCount != null && repeatCount >= 2 ? Math.min(99, Math.floor(repeatCount)) : null,
      timingBeepSeconds:
        timingBeepSeconds != null && timingBeepSeconds > 0 ? Math.floor(timingBeepSeconds) : null,
      cardBackgroundColor: goduColours.backgroundColor,
      cardTextColor: goduColours.textColor,
      coverImageId: readString(parsed['coverImageId']),
      externalUrl: readString(parsed['externalUrl']),
      recommendedPlaybackSettings: readPlayback(parsed['recommendedPlaybackSettings']),
      useVideoContent: useVideo,
      video,
      steps,
    },
  };
}

function readVideo(
  value: unknown,
  useVideo: boolean,
): ApiVideoReferenceRequest | { ok: false; error: string } {
  const record = isRecord(value) ? value : null;
  const creatorUsername = readString(record?.['creatorUsername']);
  if (!useVideo) {
    return {
      provider: VideoProvider.None,
      externalVideoId: '',
      sourceUrl: '',
      creatorUsername,
      durationSeconds: null,
    };
  }

  const provider = readString(record?.['provider'])?.toLowerCase();
  const externalVideoId = readString(record?.['externalVideoId']);
  const sourceUrl = readString(record?.['sourceUrl']) ?? '';
  if ((provider !== VideoProvider.YouTube && provider !== VideoProvider.TikTok) || !externalVideoId) {
    return { ok: false, error: 'The Godu JSON needs a TikTok or YouTube video.' };
  }

  const duration = readOptionalNumber(record?.['durationSeconds']);
  return {
    provider,
    externalVideoId,
    sourceUrl,
    creatorExternalAccountId: readString(record?.['creatorExternalAccountId']),
    creatorUsername,
    thumbnailUrl: readString(record?.['thumbnailUrl']),
    durationSeconds: duration != null && duration > 0 ? duration : null,
  };
}

function readStep(
  value: unknown,
  index: number,
  useVideo: boolean,
): ApiStepDefinitionRequest | { ok: false; error: string } {
  const label = `Step ${index + 1}`;
  if (!isRecord(value)) {
    return { ok: false, error: `${label} is not an object.` };
  }

  const kind = stepEntryKind({
    kind: typeof value['kind'] === 'string' ? value['kind'] : null,
  });
  const order = index + 1;
  if (kind === 'gap') {
    const durationSeconds = normaliseGapSeconds(readOptionalNumber(value['durationSeconds']));
    if (durationSeconds <= 0) {
      return { ok: false, error: `${label} needs a gap length.` };
    }
    return {
      order,
      kind: 'gap',
      title: null,
      description: null,
      startSeconds: 0,
      endSeconds: 0,
      durationSeconds,
      autoAdvance: true,
      message: normaliseGapMessage(readString(value['message'])),
    };
  }

  if (kind === 'card') {
    const rawDuration = readOptionalNumber(value['durationSeconds']);
    const durationSeconds =
      rawDuration == null ? null : normaliseCardSeconds(rawDuration);
    if (durationSeconds === 0) {
      return { ok: false, error: `${label} needs a valid card length, or no duration.` };
    }
    const still = readOptionalNumber(value['stillSeconds']);
    return {
      order,
      kind: 'card',
      title: readString(value['title']) || readString(value['message']),
      description: readString(value['description']),
      startSeconds: 0,
      endSeconds: 0,
      durationSeconds,
      autoAdvance: value['autoAdvance'] !== false,
      message: normaliseGapMessage(readString(value['message'])),
      backgroundColor: normaliseOptionalCardColour(readString(value['backgroundColor'])),
      textColor: normaliseOptionalCardColour(readString(value['textColor'])),
      stillSeconds: useVideo && still != null && still >= 0 ? still : null,
      imageId:
        useVideo && still != null && still >= 0
          ? null
          : readString(value['imageId']) || null,
    };
  }

  if (!useVideo) {
    return { ok: false, error: `${label} is a video step, but this Godu has no video.` };
  }

  const title = readString(value['title']);
  const startSeconds = readOptionalNumber(value['startSeconds']);
  const endSeconds = readOptionalNumber(value['endSeconds']);
  if (!title || startSeconds == null || endSeconds == null || endSeconds <= startSeconds) {
    return { ok: false, error: `${label} needs a title and a clip with an end after the start.` };
  }
  const duration = readOptionalNumber(value['durationSeconds']);
  return {
    order,
    kind: 'step',
    title,
    description: readString(value['description']),
    startSeconds,
    endSeconds,
    durationSeconds: duration != null && duration > 0 ? Math.floor(duration) : null,
    autoAdvance: value['autoAdvance'] !== false,
    loopVideo: value['loopVideo'] !== false,
    message: null,
  };
}

function readPlayback(value: unknown): GoduPlaybackSettings | null {
  if (!isRecord(value)) {
    return null;
  }
  const timingBeepSeconds = readOptionalNumber(value['timingBeepSeconds']);
  return {
    clipAudio: typeof value['clipAudio'] === 'boolean' ? value['clipAudio'] : null,
    voiceCues: typeof value['voiceCues'] === 'boolean' ? value['voiceCues'] : null,
    timingBeeps: typeof value['timingBeeps'] === 'boolean' ? value['timingBeeps'] : null,
    timingBeepSeconds: timingBeepSeconds != null && timingBeepSeconds > 0 ? Math.floor(timingBeepSeconds) : null,
  };
}

function normaliseOptionalGap(value: unknown): number | null {
  const parsed = readOptionalNumber(value);
  if (parsed == null || parsed <= 0) {
    return null;
  }
  return normaliseGapSeconds(parsed);
}

function readString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readOptionalNumber(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
