import { StepsItemStatus } from './steps-item-status.enum';
import { StepsVisibility } from './steps-visibility.enum';
import { StepDefinition } from './step-definition.model';
import { VideoReference } from './video-reference.model';
import { CreatorSocial } from './creator-link';
import { GoduPlaybackSettings } from './godu-playback-settings';

export interface StepsItem {
  id: string;
  createdByUserId: string;
  linkedPlatformAccountId?: string | null;
  visibility: StepsVisibility;
  status: StepsItemStatus;
  slug?: string;
  title: string;
  description?: string;
  creatorDisplayName?: string;
  creatorSocials?: CreatorSocial[];
  video: VideoReference;
  steps: StepDefinition[];
  /** False for a cards-only Godu with no TikTok. Missing means true. */
  useVideoContent?: boolean;
  /**
   * When true, timed steps use a continuous full-video soundtrack (looped)
   * while visual clips play muted. Untimed steps keep normal segment audio.
   */
  continuousSoundtrack?: boolean;
  /** Optional rest between steps, in whole seconds. */
  gapSeconds?: number | null;
  /** Optional copy shown with the between-step countdown. */
  gapMessage?: string | null;
  /** Play a demo gap (first clip) before the first step timer starts. */
  playGapPriorToStart?: boolean;
  /** Optional start-gap length. When set, overrides the between-step gap for the intro. */
  startGapSeconds?: number | null;
  /** Optional start-gap copy. When set, overrides the between-step message for the intro. */
  startGapMessage?: string | null;
  /** How many times to run the full sequence. Null or omitted means a single pass. */
  repeatCount?: number | null;
  /**
   * Suggested beep interval during timed steps, in whole seconds.
   * Viewers can turn ticks off or pick a different interval.
   */
  timingBeepSeconds?: number | null;
  /** Default card fill for this Godu. */
  cardBackgroundColor?: string | null;
  /** Default card text colour for this Godu. */
  cardTextColor?: string | null;
  /** Uploaded cover image id for a cards-only Godu. */
  coverImageId?: string | null;
  /** API path or absolute URL for the cover image. */
  coverImageUrl?: string | null;
  /** Optional external site shown with the cover on a cards-only Godu. */
  externalUrl?: string | null;
  recommendedPlaybackSettings?: GoduPlaybackSettings | null;
  createdUtc: string;
  updatedUtc?: string;
  publishedUtc?: string;
  publicPath?: string;
  hasClaimableSample?: boolean;
  sampleClaimExpiresUtc?: string | null;
}
