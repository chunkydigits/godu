namespace Godu.Service.YouTube;

public sealed class YouTubeChannelProfile
{
    public required string ChannelId { get; init; }

    /// <summary>Handle without the leading @. Channel id when YouTube has no custom URL yet.</summary>
    public required string Handle { get; init; }

    public string? Title { get; init; }

    public string? Description { get; init; }

    public string? ThumbnailUrl { get; init; }
}
