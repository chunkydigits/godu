using Godu.Model.Responses;

namespace Godu.Service.YouTube;

public interface IYouTubeMetadataService
{
    /// <summary>
    /// Public title, description, channel, duration, and description chapters for a YouTube video.
    /// Does not prove the caller owns the channel.
    /// </summary>
    Task<YouTubeVideoMetadataResponse?> LookupAsync(
        string videoUrlOrId,
        CancellationToken cancellationToken = default);
}
