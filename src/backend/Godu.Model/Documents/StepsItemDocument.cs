namespace Godu.Model.Documents;

using Godu.Model.Playback;

public sealed class StepsItemDocument
{
    public required string Id { get; init; }

    public required string CreatedByUserId { get; set; }

    public string? LinkedPlatformAccountId { get; set; }

    public required string Visibility { get; set; }

    public required string Status { get; set; }

    public string? Slug { get; set; }

    /// <summary>Hash of the single-use token used for an admin creator sample.</summary>
    public string? SampleClaimTokenHash { get; set; }

    public DateTime? SampleClaimExpiresUtc { get; set; }

    public string? ClaimedByUserId { get; set; }

    public DateTime? ClaimedUtc { get; set; }

    public required string Title { get; set; }

    public string? Description { get; set; }

    public string? CreatorDisplayName { get; set; }

    /// <summary>
    /// False when this Godu is cards-only. Null on documents saved before the flag
    /// existed, which always had a TikTok and should be treated as true.
    /// </summary>
    public bool? UseVideoContent { get; set; }

    public required VideoReferenceDocument Video { get; set; }

    public required List<StepDefinitionDocument> Steps { get; set; }

    public bool ContinuousSoundtrack { get; set; }

    public int? GapSeconds { get; set; }

    public string? GapMessage { get; set; }

    /// <summary>
    /// When true, Start plays a gap (the first clip as a demo) before the first timer.
    /// </summary>
    public bool PlayGapPriorToStart { get; set; }

    /// <summary>
    /// Optional start-gap length. When set, overrides <see cref="GapSeconds"/> for the intro.
    /// </summary>
    public int? StartGapSeconds { get; set; }

    /// <summary>
    /// Optional start-gap copy. When set, overrides <see cref="GapMessage"/> for the intro.
    /// </summary>
    public string? StartGapMessage { get; set; }

    /// <summary>
    /// How many times to run the full step sequence. Null or 1 means a single pass.
    /// </summary>
    public int? RepeatCount { get; set; }

    /// <summary>
    /// Suggested beep interval during timed steps. Viewers can override or turn this off.
    /// </summary>
    public int? TimingBeepSeconds { get; set; }

    /// <summary>Default card fill for this Godu. Hex <c>#RRGGBB</c>.</summary>
    public string? CardBackgroundColor { get; set; }

    /// <summary>Default card text colour for this Godu. Hex <c>#RRGGBB</c>.</summary>
    public string? CardTextColor { get; set; }

    /// <summary>Uploaded cover image id for a cards-only Godu, e.g. <c>img_…</c>.</summary>
    public string? CoverImageId { get; set; }

    /// <summary>Optional external site shown with the cover on a cards-only Godu.</summary>
    public string? ExternalUrl { get; set; }

    public GoduPlaybackSettings? RecommendedPlaybackSettings { get; set; }

    public DateTime CreatedUtc { get; init; }

    public DateTime UpdatedUtc { get; set; }

    public DateTime? PublishedUtc { get; set; }
}
