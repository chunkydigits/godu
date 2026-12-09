namespace Godu.Model.Responses;

public sealed class YouTubeVideoMetadataResponse
{
    public required string Title { get; init; }

    /// <summary>The public video description, including any chapter timestamp lines.</summary>
    public string? Description { get; init; }

    public string? AuthorName { get; init; }

    /// <summary>Channel handle without the leading @. Mutable; the channel id is the stable identity.</summary>
    public string? AuthorHandle { get; init; }

    public string? ChannelId { get; init; }

    public string? ThumbnailUrl { get; init; }

    public required string ExternalVideoId { get; init; }

    public required string SourceUrl { get; init; }

    public double? DurationSeconds { get; init; }

    public bool Embeddable { get; init; } = true;

    public IReadOnlyList<YouTubeChapterResponse> Chapters { get; init; } = [];
}

public sealed class YouTubeChapterResponse
{
    public required string Title { get; init; }

    public required double StartSeconds { get; init; }
}
