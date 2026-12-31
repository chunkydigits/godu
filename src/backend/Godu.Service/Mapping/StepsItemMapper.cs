using Godu.Model.Documents;
using Godu.Model.Enums;
using Godu.Model.Requests;
using Godu.Model.Responses;
using Godu.Utility;

namespace Godu.Service.Mapping;

public static class StepsItemMapper
{
    public static StepsItemResponse ToResponse(
        StepsItemDocument document,
        IReadOnlyList<CreatorSocialResponse>? creatorSocials = null)
    {
        return new StepsItemResponse
        {
            Id = document.Id,
            CreatedByUserId = document.CreatedByUserId,
            LinkedPlatformAccountId = document.LinkedPlatformAccountId,
            Visibility = document.Visibility,
            Status = document.Status,
            Slug = document.Slug,
            Title = document.Title,
            Description = document.Description,
            CreatorDisplayName = document.CreatorDisplayName,
            CreatorSocials = creatorSocials ?? [],
            ContinuousSoundtrack = document.ContinuousSoundtrack,
            GapSeconds = document.GapSeconds,
            GapMessage = document.GapMessage,
            PlayGapPriorToStart = document.PlayGapPriorToStart,
            StartGapSeconds = document.StartGapSeconds,
            StartGapMessage = document.StartGapMessage,
            RepeatCount = document.RepeatCount,
            TimingBeepSeconds = document.TimingBeepSeconds,
            CardBackgroundColor = ResolveGoduCardBackground(document),
            CardTextColor = ResolveGoduCardText(document),
            CoverImageId = StepEntryKinds.NormaliseImageId(document.CoverImageId),
            CoverImageUrl = StepEntryKinds.ImageUrlFor(document.CoverImageId),
            ExternalUrl = document.ExternalUrl,
            RecommendedPlaybackSettings = document.RecommendedPlaybackSettings,
            UseVideoContent = UsesVideoContent(document),
            CreatedUtc = document.CreatedUtc,
            UpdatedUtc = document.UpdatedUtc,
            PublishedUtc = document.PublishedUtc,
            PublicPath = PublicPathFor(document),
            HasClaimableSample = document.SampleClaimTokenHash is not null
                && document.SampleClaimExpiresUtc > DateTime.UtcNow
                && document.ClaimedByUserId is null,
            SampleClaimExpiresUtc = document.SampleClaimExpiresUtc,
            Video = new VideoReferenceResponse
            {
                Provider = document.Video.Provider,
                ExternalVideoId = document.Video.ExternalVideoId,
                SourceUrl = document.Video.SourceUrl,
                CreatorExternalAccountId = document.Video.CreatorExternalAccountId,
                CreatorUsername = document.Video.CreatorUsername,
                ThumbnailUrl = document.Video.ThumbnailUrl,
                DurationSeconds = document.Video.DurationSeconds,
            },
            Steps = document.Steps
                .OrderBy(s => s.Order)
                .Select(s =>
                {
                    var kind = StepEntryKinds.Normalise(s.Kind);
                    var goduBackground = ResolveGoduCardBackground(document);
                    var goduText = ResolveGoduCardText(document);
                    return new StepDefinitionResponse
                    {
                        Id = s.Id,
                        Order = s.Order,
                        Kind = kind,
                        Title = CardTitle(s, kind),
                        Description = s.Description,
                        StartSeconds = s.StartSeconds,
                        EndSeconds = s.EndSeconds,
                        DurationSeconds = s.DurationSeconds,
                        AutoAdvance = s.AutoAdvance,
                        LoopVideo = s.LoopVideo,
                        Message = s.Message,
                        BackgroundColor = kind == StepEntryKinds.Card
                            ? OverrideColour(s.BackgroundColor, goduBackground)
                            : s.BackgroundColor,
                        TextColor = kind == StepEntryKinds.Card
                            ? OverrideColour(s.TextColor, goduText)
                            : s.TextColor,
                        StillSeconds = s.StillSeconds,
                        ImageId = s.ImageId,
                        ImageUrl = StepEntryKinds.ImageUrlFor(s.ImageId),
                    };
                })
                .ToList(),
        };
    }

    public static PublicStepsSummaryResponse ToPublicSummary(StepsItemDocument document)
    {
        var username = document.Video.CreatorUsername?.Trim().TrimStart('@').ToLowerInvariant() ?? string.Empty;
        return new PublicStepsSummaryResponse
        {
            Id = document.Id,
            Title = document.Title,
            Description = document.Description,
            Slug = document.Slug ?? string.Empty,
            Provider = document.Video.Provider,
            Username = username,
            StepCount = document.Steps.Count(s => !StepEntryKinds.IsGap(s.Kind)),
            PublicPath = PublicPathFor(document),
        };
    }

    public static List<StepDefinitionDocument> ToStepDocuments(IEnumerable<StepDefinitionRequest> steps)
    {
        return steps.Select(ToStepDocument).ToList();
    }

    private static StepDefinitionDocument ToStepDocument(StepDefinitionRequest step)
    {
        var id = string.IsNullOrWhiteSpace(step.Id) ? IdGenerator.NewStepId() : step.Id;
        var kind = StepEntryKinds.Normalise(step.Kind);

        // A gap has no clip of its own, so only its length and message are kept.
        if (kind == StepEntryKinds.Gap)
        {
            var message = StepEntryKinds.TrimMessage(step.Message);
            return new StepDefinitionDocument
            {
                Id = id,
                Order = step.Order,
                Kind = kind,
                Title = string.Empty,
                StartSeconds = 0,
                EndSeconds = 0,
                DurationSeconds = step.DurationSeconds,
                AutoAdvance = true,
                Message = message,
            };
        }

        if (kind == StepEntryKinds.Card)
        {
            var message = StepEntryKinds.TrimMessage(step.Message);
            var title = step.Title?.Trim();
            if (string.IsNullOrEmpty(title))
            {
                title = message ?? string.Empty;
            }

            return new StepDefinitionDocument
            {
                Id = id,
                Order = step.Order,
                Kind = kind,
                Title = title,
                Description = string.IsNullOrWhiteSpace(step.Description)
                    ? null
                    : step.Description.Trim(),
                StartSeconds = 0,
                EndSeconds = 0,
                DurationSeconds = step.DurationSeconds,
                AutoAdvance = step.AutoAdvance,
                Message = message,
                BackgroundColor = StepEntryKinds.NormaliseOptionalColour(step.BackgroundColor),
                TextColor = StepEntryKinds.NormaliseOptionalColour(step.TextColor),
                StillSeconds = step.StillSeconds,
                ImageId = step.StillSeconds is null
                    ? StepEntryKinds.NormaliseImageId(step.ImageId)
                    : null,
            };
        }

        return new StepDefinitionDocument
        {
            Id = id,
            Order = step.Order,
            Kind = kind,
            Title = step.Title?.Trim() ?? string.Empty,
            Description = step.Description,
            StartSeconds = step.StartSeconds,
            EndSeconds = step.EndSeconds,
            DurationSeconds = step.DurationSeconds,
            AutoAdvance = step.AutoAdvance,
            LoopVideo = step.LoopVideo ?? true,
        };
    }

    public static bool UsesVideoContent(StepsItemDocument document) =>
        document.UseVideoContent != false
        && !string.Equals(document.Video.Provider, VideoProviders.None, StringComparison.OrdinalIgnoreCase)
        && !string.IsNullOrWhiteSpace(document.Video.ExternalVideoId);

    public static string? PublicPathFor(StepsItemDocument document) =>
        ProviderUtilities.PublicPath(
            PublicUrlProvider(document),
            document.Video.CreatorUsername,
            document.Slug);

    private static string? PublicUrlProvider(StepsItemDocument document)
    {
        if (UsesVideoContent(document))
        {
            return document.Video.Provider;
        }

        return string.IsNullOrWhiteSpace(document.Video.CreatorUsername) ? null : "tiktok";
    }

    public static VideoReferenceDocument ToVideoDocument(VideoReferenceRequest? video, bool useVideoContent)
    {
        if (!useVideoContent)
        {
            return EmptyVideo();
        }

        if (video is null
            || string.IsNullOrWhiteSpace(video.Provider)
            || string.IsNullOrWhiteSpace(video.ExternalVideoId)
            || string.IsNullOrWhiteSpace(video.SourceUrl))
        {
            throw new ArgumentException("A TikTok video is required when video content is on.");
        }

        return new VideoReferenceDocument
        {
            Provider = video.Provider.Trim().ToLowerInvariant(),
            ExternalVideoId = video.ExternalVideoId.Trim(),
            SourceUrl = video.SourceUrl.Trim(),
            CreatorExternalAccountId = video.CreatorExternalAccountId,
            CreatorUsername = video.CreatorUsername?.Trim().ToLowerInvariant(),
            ThumbnailUrl = video.ThumbnailUrl,
            DurationSeconds = video.DurationSeconds,
        };
    }

    public static VideoReferenceDocument EmptyVideo() =>
        new()
        {
            Provider = VideoProviders.None,
            ExternalVideoId = string.Empty,
            SourceUrl = string.Empty,
        };

    public static string ResolveGoduCardBackground(StepsItemDocument document) =>
        ResolveGoduCardColour(
            document.CardBackgroundColor,
            document.Steps,
            background: true,
            StepEntryKinds.DefaultCardBackground);

    public static string ResolveGoduCardText(StepsItemDocument document) =>
        ResolveGoduCardColour(
            document.CardTextColor,
            document.Steps,
            background: false,
            StepEntryKinds.DefaultCardText);

    public static string? NormaliseCoverImageId(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (!StepEntryKinds.IsImageId(value))
        {
            throw new ArgumentException("Cover image must be an uploaded image id.");
        }

        return value.Trim();
    }

    public static string? NormaliseExternalUrl(string? value)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return null;
        }

        if (trimmed.Length > 2048)
        {
            throw new ArgumentException("External link must be 2048 characters or fewer.");
        }

        if (!trimmed.Contains("://", StringComparison.Ordinal))
        {
            trimmed = "https://" + trimmed;
        }

        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var parsed)
            || (parsed.Scheme != Uri.UriSchemeHttp && parsed.Scheme != Uri.UriSchemeHttps)
            || string.IsNullOrWhiteSpace(parsed.Host))
        {
            throw new ArgumentException("External link must be an http or https URL.");
        }

        return parsed.AbsoluteUri;
    }

    public static string NormaliseGoduCardColour(string? value, string fallback)
    {
        if (!string.IsNullOrWhiteSpace(value) && !StepEntryKinds.IsHexColour(value))
        {
            throw new ArgumentException("Card colours must be a hex colour such as #02C998.");
        }

        return StepEntryKinds.NormaliseColour(
            value,
            StepEntryKinds.NormaliseColour(fallback, fallback));
    }

    private static string ResolveGoduCardColour(
        string? stored,
        IEnumerable<StepDefinitionDocument> steps,
        bool background,
        string fallback)
    {
        var fromGodu = StepEntryKinds.NormaliseOptionalColour(stored);
        if (fromGodu is not null)
        {
            return fromGodu;
        }

        foreach (var step in steps.OrderBy(s => s.Order))
        {
            if (!StepEntryKinds.IsCard(step.Kind))
            {
                continue;
            }

            var fromCard = StepEntryKinds.NormaliseOptionalColour(
                background ? step.BackgroundColor : step.TextColor);
            if (fromCard is not null)
            {
                return fromCard;
            }
        }

        return StepEntryKinds.NormaliseColour(fallback, fallback);
    }

    private static string CardTitle(StepDefinitionDocument step, string kind)
    {
        if (kind != StepEntryKinds.Card)
        {
            return step.Title;
        }

        var title = step.Title?.Trim();
        if (!string.IsNullOrEmpty(title))
        {
            return title;
        }

        return StepEntryKinds.TrimMessage(step.Message) ?? string.Empty;
    }

    private static string? OverrideColour(string? cardColour, string goduColour)
    {
        var normalised = StepEntryKinds.NormaliseOptionalColour(cardColour);
        if (normalised is null
            || string.Equals(normalised, goduColour, StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        return normalised;
    }

    public static VideoReferenceDocument ToVideoDocument(VideoReferenceRequest video) =>
        ToVideoDocument(video, useVideoContent: true);

    public static string VisibilityName(StepsVisibility visibility) =>
        visibility switch
        {
            StepsVisibility.Private => "private",
            StepsVisibility.Public => "public",
            StepsVisibility.Unlisted => "unlisted",
            _ => "private",
        };

    public static string StatusName(StepsItemStatus status) =>
        status switch
        {
            StepsItemStatus.Draft => "draft",
            StepsItemStatus.Published => "published",
            StepsItemStatus.Archived => "archived",
            _ => "draft",
        };
}
