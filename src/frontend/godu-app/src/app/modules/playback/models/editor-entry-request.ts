import { ApiStepDefinitionRequest } from './api-steps-item.model';
import {
  DEFAULT_CARD_BACKGROUND,
  DEFAULT_CARD_TEXT,
  DEFAULT_STEP_CLIP_SECONDS,
  normaliseCardColour,
  normaliseCardSeconds,
  normaliseGapMessage,
  normaliseGapSeconds,
  stepEntryKind,
} from './step-entry';

/** Raw value of one entry in the steps editor form array. */
export interface EditorEntryValue {
  id?: string;
  order?: number;
  kind?: string;
  title?: string;
  description?: string;
  startSeconds?: number | string;
  endSeconds?: number | string;
  durationSeconds?: number | string | null;
  autoAdvance?: boolean;
  loopVideo?: boolean;
  message?: string;
  overrideColours?: boolean;
  backgroundColor?: string;
  textColor?: string;
  stillSeconds?: number | string | null;
  useStill?: boolean;
  imageId?: string | null;
  imageUrl?: string | null;
}

function optionalCardSeconds(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const seconds = normaliseCardSeconds(Number(value));
  return seconds > 0 ? seconds : 0;
}

export function mapEditorEntryToApiStep(
  entry: EditorEntryValue,
  index: number,
  useVideo: boolean,
): ApiStepDefinitionRequest | null {
  const order = index + 1;
  const kind = stepEntryKind(entry);

  if (kind === 'gap') {
    return {
      id: entry.id || null,
      order,
      kind: 'gap',
      title: null,
      description: null,
      startSeconds: 0,
      endSeconds: 0,
      durationSeconds: normaliseGapSeconds(Number(entry.durationSeconds)),
      autoAdvance: true,
      message: normaliseGapMessage(entry.message),
    };
  }

  if (kind === 'card') {
    const stillValue = Number(entry.stillSeconds);
    const still =
      useVideo &&
      entry.useStill &&
      Number.isFinite(stillValue) &&
      stillValue >= 0
        ? stillValue
        : null;
    const overrideColours =
      entry.overrideColours === true ||
      (entry.overrideColours !== false && (!!entry.backgroundColor || !!entry.textColor));
    return {
      id: entry.id || null,
      order,
      kind: 'card',
      title: entry.title?.trim() || null,
      description: entry.description?.trim() || null,
      startSeconds: 0,
      endSeconds: 0,
      durationSeconds: optionalCardSeconds(entry.durationSeconds),
      autoAdvance: !!entry.autoAdvance,
      message: null,
      backgroundColor: overrideColours
        ? normaliseCardColour(entry.backgroundColor, DEFAULT_CARD_BACKGROUND)
        : null,
      textColor: overrideColours
        ? normaliseCardColour(entry.textColor, DEFAULT_CARD_TEXT)
        : null,
      stillSeconds: still,
      imageId: still == null ? entry.imageId?.trim() || null : null,
    };
  }

  if (!useVideo) {
    return null;
  }

  const duration =
    entry.durationSeconds === null || entry.durationSeconds === ''
      ? null
      : Number(entry.durationSeconds);

  return {
    id: entry.id || null,
    order,
    kind: 'step',
    title: entry.title?.trim() ?? '',
    description: entry.description?.trim() || null,
    startSeconds: Number(entry.startSeconds),
    endSeconds: Number(entry.endSeconds),
    durationSeconds:
      duration != null && Number.isFinite(duration) && duration > 0 ? duration : null,
    autoAdvance: !!entry.autoAdvance,
    loopVideo: entry.loopVideo !== false,
    message: null,
  };
}

/** Clip window for a newly added video step: starts at the previous step's end. */
export function nextStepClipWindow(
  entries: readonly EditorEntryValue[],
): { startSeconds: number; endSeconds: number } {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    if (stepEntryKind(entry) !== 'step') {
      continue;
    }
    const end = Number(entry.endSeconds);
    if (Number.isFinite(end) && end >= 0) {
      return {
        startSeconds: end,
        endSeconds: end + DEFAULT_STEP_CLIP_SECONDS,
      };
    }
  }

  return { startSeconds: 0, endSeconds: DEFAULT_STEP_CLIP_SECONDS };
}
