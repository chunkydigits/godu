using Godu.Model.Documents;
using Microsoft.Extensions.Logging;

namespace Godu.Service.YouTube;

public sealed class YouTubeVideoOwnershipVerifier : IYouTubeVideoOwnershipVerifier
{
    private readonly IYouTubeOAuthClient _oauth;
    private readonly IYouTubeAccessTokenResolver _tokens;
    private readonly ILogger<YouTubeVideoOwnershipVerifier> _logger;

    public YouTubeVideoOwnershipVerifier(
        IYouTubeOAuthClient oauth,
        IYouTubeAccessTokenResolver tokens,
        ILogger<YouTubeVideoOwnershipVerifier> logger)
    {
        _oauth = oauth;
        _tokens = tokens;
        _logger = logger;
    }

    public async Task<bool> OwnsVideoAsync(
        LinkedPlatformAccountDocument account,
        string externalVideoId,
        CancellationToken cancellationToken = default)
    {
        var accessToken = await _tokens
            .ResolveAccessTokenAsync(account, cancellationToken)
            .ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(accessToken)
            || string.IsNullOrWhiteSpace(externalVideoId)
            || string.IsNullOrWhiteSpace(account.ExternalAccountId))
        {
            return false;
        }

        try
        {
            return await _oauth
                .UserOwnsVideoAsync(accessToken, externalVideoId, account.ExternalAccountId, cancellationToken)
                .ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "YouTube ownership query failed for account {AccountId}; trying a token refresh.",
                account.Id);
        }

        var refreshed = await _tokens.TryRefreshAsync(account, cancellationToken).ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(refreshed))
        {
            return false;
        }

        return await _oauth
            .UserOwnsVideoAsync(refreshed, externalVideoId, account.ExternalAccountId, cancellationToken)
            .ConfigureAwait(false);
    }
}
