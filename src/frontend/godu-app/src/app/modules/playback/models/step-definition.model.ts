import { StepEntryKind } from './step-entry';

export interface StepDefinition {
  id: string;
  order: number;
  /** Absent on entries saved before gaps existed, which are activity steps. */
  kind?: StepEntryKind;
  title: string;
  description?: string;
  startSeconds: number;
  endSeconds: number;
  /** Activity length, or the rest length on a gap entry. */
  durationSeconds?: number | null;
  autoAdvance: boolean;
  /**
   * Loop the clip, or play it once. Missing means loop.
   * Timed play-once still runs the duration timer. Untimed play-once holds until Next,
   * unless auto-advance is on, in which case the clip ending starts the next step.
   */
  loopVideo?: boolean;
  /** Gap copy shown while the entry counts down. Cards may still carry a legacy comment here. */
  message?: string | null;
  /** Card colour override. Null means the Godu card colours apply. */
  backgroundColor?: string | null;
  /** Card text colour override. Null means the Godu card colours apply. */
  textColor?: string | null;
  /** When set, the card shows a paused video frame at this time. */
  stillSeconds?: number | null;
  /** Uploaded card image id. */
  imageId?: string | null;
  /** API path or absolute URL for the card image. */
  imageUrl?: string | null;
}
