namespace Godu.Model.Responses;

using Godu.Model.Playback;

public sealed class StepsItemResponse
{
    public required string Id { get; init; }

    public required string CreatedByUserId { get; init; }

    public string? LinkedPlatformAccountId { get; init; }

    public required string Visibility { get; init; }

    public required string Status { get; init; }

    public string? Slug { get; init; }

    public required string Title { get; init; }

    public string? Description { get; init; }

    public string? CreatorDisplayName { get; init; }

    public IReadOnlyList<CreatorSocialResponse> CreatorSocials { get; init; } = [];

    /// <summary>False for cards-only Godus. Omitted/true when a TikTok is attached.</summary>
    public bool UseVideoContent { get; init; } = true;

    public required VideoReferenceResponse Video { get; init; }

    public required IReadOnlyList<StepDefinitionResponse> Steps { get; init; }

    public bool ContinuousSoundtrack { get; init; }

    public int? GapSeconds { get; init; }

    public string? GapMessage { get; init; }

    public bool PlayGapPriorToStart { get; init; }

    public int? StartGapSeconds { get; init; }

    public string? StartGapMessage { get; init; }

    public int? RepeatCount { get; init; }

    public int? TimingBeepSeconds { get; init; }

    public string? CardBackgroundColor { get; init; }

    public string? CardTextColor { get; init; }

    public string? CoverImageId { get; init; }

    /// <summary>API path for the cover image, when <see cref="CoverImageId"/> is set.</summary>
    public string? CoverImageUrl { get; init; }

    public string? ExternalUrl { get; init; }

    public GoduPlaybackSettings? RecommendedPlaybackSettings { get; init; }

    public DateTime CreatedUtc { get; init; }

    public DateTime UpdatedUtc { get; init; }

    public DateTime? PublishedUtc { get; init; }

    public string? PublicPath { get; init; }

    public bool HasClaimableSample { get; init; }

    public DateTime? SampleClaimExpiresUtc { get; init; }

    public string? SampleClaimUrl { get; init; }
}
