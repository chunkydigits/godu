namespace Godu.Service.YouTube;

public interface IYouTubeOAuthClient
{
    Task<YouTubeTokenResult> ExchangeCodeAsync(
        string code,
        string redirectUri,
        CancellationToken cancellationToken = default);

    Task<YouTubeTokenResult> RefreshAsync(
        string refreshToken,
        CancellationToken cancellationToken = default);

    Task RevokeAsync(string token, CancellationToken cancellationToken = default);

    /// <summary>Channels the Google account manages. Empty when the account has no YouTube channel.</summary>
    Task<IReadOnlyList<YouTubeChannelProfile>> ListMyChannelsAsync(
        string accessToken,
        CancellationToken cancellationToken = default);

    /// <summary>True when the video's channel id is the linked channel. Uses the creator's token.</summary>
    Task<bool> UserOwnsVideoAsync(
        string accessToken,
        string externalVideoId,
        string channelId,
        CancellationToken cancellationToken = default);
}
