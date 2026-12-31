import { ApiStepsItem } from './api-steps-item.model';
import { publicViewerPath } from './public-path';
import { StepDefinition } from './step-definition.model';
import {
  resolveCardBackground,
  resolveCardText,
  resolveGoduCardColours,
  stepEntryKind,
} from './step-entry';
import { StepsItem } from './steps-item.model';
import { StepsItemStatus } from './steps-item-status.enum';
import { StepsVisibility } from './steps-visibility.enum';
import { usesVideoContent, VideoReference } from './video-reference.model';
import { VideoProvider } from './video-provider.enum';

export function mapApiStepsItem(api: ApiStepsItem): StepsItem {
  const goduColours = resolveGoduCardColours(api);
  return {
    id: api.id,
    createdByUserId: api.createdByUserId,
    linkedPlatformAccountId: api.linkedPlatformAccountId ?? null,
    visibility: parseVisibility(api.visibility),
    status: parseStatus(api.status),
    slug: api.slug ?? undefined,
    title: api.title,
    description: api.description ?? undefined,
    creatorDisplayName: api.creatorDisplayName ?? undefined,
    creatorSocials: api.creatorSocials?.filter((s) => s.profileUrl) ?? undefined,
    continuousSoundtrack: api.continuousSoundtrack,
    gapSeconds: api.gapSeconds ?? null,
    gapMessage: api.gapMessage ?? undefined,
    playGapPriorToStart: !!api.playGapPriorToStart,
    startGapSeconds: api.startGapSeconds ?? null,
    startGapMessage: api.startGapMessage ?? null,
    repeatCount: api.repeatCount ?? null,
    timingBeepSeconds: api.timingBeepSeconds ?? null,
    cardBackgroundColor: goduColours.backgroundColor,
    cardTextColor: goduColours.textColor,
    coverImageId: api.coverImageId ?? null,
    coverImageUrl: api.coverImageUrl ?? null,
    externalUrl: api.externalUrl ?? null,
    recommendedPlaybackSettings: api.recommendedPlaybackSettings ?? null,
    useVideoContent: usesVideoContent(api),
    createdUtc: api.createdUtc,
    updatedUtc: api.updatedUtc,
    publishedUtc: api.publishedUtc ?? undefined,
    publicPath: api.publicPath ?? publicViewerPath(api) ?? undefined,
    hasClaimableSample: api.hasClaimableSample ?? false,
    sampleClaimExpiresUtc: api.sampleClaimExpiresUtc ?? null,
    video: mapVideo(api.video),
    steps: api.steps.map((step) => mapStep(step, api)),
  };
}

function mapVideo(video: ApiStepsItem['video']): VideoReference {
  return {
    provider: parseProvider(video.provider),
    externalVideoId: video.externalVideoId,
    sourceUrl: video.sourceUrl,
    creatorExternalAccountId: video.creatorExternalAccountId ?? undefined,
    creatorUsername: video.creatorUsername ?? undefined,
    thumbnailUrl: video.thumbnailUrl ?? undefined,
    durationSeconds: video.durationSeconds ?? undefined,
  };
}

function mapStep(step: ApiStepsItem['steps'][number], item: ApiStepsItem): StepDefinition {
  const kind = stepEntryKind(step);
  const goduColours = resolveGoduCardColours(item);
  return {
    id: step.id,
    order: step.order,
    kind,
    title: kind === 'card' ? step.title?.trim() || step.message?.trim() || '' : step.title,
    description: step.description ?? undefined,
    startSeconds: step.startSeconds,
    endSeconds: step.endSeconds,
    durationSeconds: step.durationSeconds ?? null,
    autoAdvance: step.autoAdvance,
    loopVideo: step.loopVideo !== false,
    message: step.message ?? null,
    backgroundColor:
      kind === 'card'
        ? resolveCardBackground(step.backgroundColor, goduColours.backgroundColor)
        : (step.backgroundColor ?? null),
    textColor:
      kind === 'card'
        ? resolveCardText(step.textColor, goduColours.textColor)
        : (step.textColor ?? null),
    stillSeconds: step.stillSeconds ?? null,
    imageId: step.imageId ?? null,
    imageUrl: step.imageUrl ?? null,
  };
}

function parseVisibility(value: string): StepsVisibility {
  switch (value.toLowerCase()) {
    case StepsVisibility.Public:
      return StepsVisibility.Public;
    case StepsVisibility.Unlisted:
      return StepsVisibility.Unlisted;
    default:
      return StepsVisibility.Private;
  }
}

function parseStatus(value: string): StepsItemStatus {
  switch (value.toLowerCase()) {
    case StepsItemStatus.Draft:
      return StepsItemStatus.Draft;
    case StepsItemStatus.Archived:
      return StepsItemStatus.Archived;
    default:
      return StepsItemStatus.Published;
  }
}

function parseProvider(value: string): VideoProvider {
  switch (value.toLowerCase()) {
    case VideoProvider.None:
      return VideoProvider.None;
    case VideoProvider.YouTube:
      return VideoProvider.YouTube;
    case VideoProvider.Instagram:
      return VideoProvider.Instagram;
    case VideoProvider.Vimeo:
      return VideoProvider.Vimeo;
    default:
      return VideoProvider.TikTok;
  }
}
