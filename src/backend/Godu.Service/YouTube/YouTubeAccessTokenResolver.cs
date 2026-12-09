using Godu.Model.Documents;
using Godu.Repository.LinkedPlatformAccounts;
using Godu.Service.PlatformAccounts;
using Microsoft.Extensions.Logging;

namespace Godu.Service.YouTube;

public sealed class YouTubeAccessTokenResolver : IYouTubeAccessTokenResolver
{
    private readonly IYouTubeOAuthClient _oauth;
    private readonly IPlatformTokenProtector _tokens;
    private readonly ILinkedPlatformAccountRepository _accounts;
    private readonly ILogger<YouTubeAccessTokenResolver> _logger;

    public YouTubeAccessTokenResolver(
        IYouTubeOAuthClient oauth,
        IPlatformTokenProtector tokens,
        ILinkedPlatformAccountRepository accounts,
        ILogger<YouTubeAccessTokenResolver> logger)
    {
        _oauth = oauth;
        _tokens = tokens;
        _accounts = accounts;
        _logger = logger;
    }

    public async Task<string?> ResolveAccessTokenAsync(
        LinkedPlatformAccountDocument account,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(account.EncryptedAccessToken))
        {
            return await TryRefreshAsync(account, cancellationToken).ConfigureAwait(false);
        }

        try
        {
            var access = _tokens.Unprotect(account.EncryptedAccessToken);
            if (account.AccessTokenExpiresUtc is { } expiry
                && expiry <= DateTime.UtcNow.AddMinutes(1))
            {
                return await TryRefreshAsync(account, cancellationToken).ConfigureAwait(false)
                    ?? access;
            }

            return access;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not unprotect YouTube access token for {AccountId}.", account.Id);
            return await TryRefreshAsync(account, cancellationToken).ConfigureAwait(false);
        }
    }

    public async Task<string?> TryRefreshAsync(
        LinkedPlatformAccountDocument account,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(account.EncryptedRefreshToken))
        {
            return null;
        }

        string refreshToken;
        try
        {
            refreshToken = _tokens.Unprotect(account.EncryptedRefreshToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not unprotect YouTube refresh token for {AccountId}.", account.Id);
            return null;
        }

        var tokens = await _oauth.RefreshAsync(refreshToken, cancellationToken).ConfigureAwait(false);
        var now = DateTime.UtcNow;
        account.EncryptedAccessToken = _tokens.Protect(tokens.AccessToken);
        if (!string.IsNullOrWhiteSpace(tokens.RefreshToken))
        {
            account.EncryptedRefreshToken = _tokens.Protect(tokens.RefreshToken);
        }

        account.AccessTokenExpiresUtc = tokens.ExpiresInSeconds > 0
            ? now.AddSeconds(tokens.ExpiresInSeconds)
            : null;
        account.UpdatedUtc = now;
        await _accounts.UpdateAsync(account, cancellationToken).ConfigureAwait(false);
        await CopyTokensToSiblingChannelsAsync(account, cancellationToken).ConfigureAwait(false);
        return tokens.AccessToken;
    }

    /// <summary>
    /// Brand channels from one Google login share a token. Refreshing one must not leave the others stale.
    /// </summary>
    private async Task CopyTokensToSiblingChannelsAsync(
        LinkedPlatformAccountDocument source,
        CancellationToken cancellationToken)
    {
        var accounts = await _accounts
            .ListByUserAsync(source.UserId, cancellationToken)
            .ConfigureAwait(false);
        foreach (var sibling in accounts)
        {
            if (string.Equals(sibling.Id, source.Id, StringComparison.Ordinal)
                || !string.Equals(sibling.Provider, "youtube", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            sibling.EncryptedAccessToken = source.EncryptedAccessToken;
            sibling.EncryptedRefreshToken = source.EncryptedRefreshToken;
            sibling.AccessTokenExpiresUtc = source.AccessTokenExpiresUtc;
            sibling.UpdatedUtc = source.UpdatedUtc;
            await _accounts.UpdateAsync(sibling, cancellationToken).ConfigureAwait(false);
        }
    }
}
