import { GoduPlaybackSettings } from './godu-playback-settings';

export interface ApiStepDefinition {
  id: string;
  order: number;
  /** 'step', 'gap', or 'card'; absent on entries saved before gaps existed. */
  kind?: string | null;
  title: string;
  description?: string | null;
  startSeconds: number;
  endSeconds: number;
  durationSeconds?: number | null;
  autoAdvance: boolean;
  loopVideo?: boolean;
  message?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
  stillSeconds?: number | null;
  imageId?: string | null;
  imageUrl?: string | null;
}

export interface ApiVideoReference {
  provider: string;
  externalVideoId: string;
  sourceUrl: string;
  creatorExternalAccountId?: string | null;
  creatorUsername?: string | null;
  thumbnailUrl?: string | null;
  durationSeconds?: number | null;
}

export interface ApiStepsItem {
  id: string;
  createdByUserId: string;
  linkedPlatformAccountId?: string | null;
  visibility: string;
  status: string;
  slug?: string | null;
  title: string;
  description?: string | null;
  creatorDisplayName?: string | null;
  creatorSocials?: Array<{
    provider: string;
    username: string;
    profileUrl: string;
    displayName?: string | null;
  }> | null;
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
  coverImageUrl?: string | null;
  externalUrl?: string | null;
  recommendedPlaybackSettings?: GoduPlaybackSettings | null;
  video: ApiVideoReference;
  steps: ApiStepDefinition[];
  useVideoContent?: boolean;
  createdUtc: string;
  updatedUtc: string;
  publishedUtc?: string | null;
  publicPath?: string | null;
  hasClaimableSample?: boolean;
  sampleClaimExpiresUtc?: string | null;
}

export interface ApiStepDefinitionRequest {
  id?: string | null;
  order: number;
  kind: string;
  title?: string | null;
  description?: string | null;
  startSeconds: number;
  endSeconds: number;
  durationSeconds?: number | null;
  autoAdvance: boolean;
  loopVideo?: boolean;
  message?: string | null;
  backgroundColor?: string | null;
  textColor?: string | null;
  stillSeconds?: number | null;
  imageId?: string | null;
}

export interface ApiVideoReferenceRequest {
  provider: string;
  externalVideoId: string;
  sourceUrl: string;
  creatorExternalAccountId?: string | null;
  creatorUsername?: string | null;
  thumbnailUrl?: string | null;
  durationSeconds?: number | null;
}

export interface CreateStepsItemRequest {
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
  useVideoContent?: boolean;
  video: ApiVideoReferenceRequest;
  steps: ApiStepDefinitionRequest[];
}

export type UpdateStepsItemRequest = CreateStepsItemRequest;
