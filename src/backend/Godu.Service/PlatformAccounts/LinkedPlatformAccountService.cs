using Godu.Model.Analytics;
using Godu.Model.Configuration;
using Godu.Model.Documents;
using Godu.Model.Responses;
using Godu.Repository.LinkedPlatformAccounts;
using Godu.Repository.StepsItems;
using Godu.Service.Analytics;
using Godu.Service.Identity;
using Godu.Service.Mapping;
using Godu.Service.TikTok;
using Godu.Service.YouTube;
using Godu.Utility;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Godu.Service.PlatformAccounts;

public sealed class LinkedPlatformAccountService : ILinkedPlatformAccountService
{
    private readonly ILinkedPlatformAccountRepository _repository;
    private readonly IStepsItemRepository _steps;
    private readonly ICurrentUser _currentUser;
    private readonly ITikTokOAuthClient _tikTokOAuth;
    private readonly IYouTubeOAuthClient _youTubeOAuth;
    private readonly IPlatformOAuthStateStore _oauthState;
    private readonly IPlatformTokenProtector _tokenProtector;
    private readonly ITikTokAccessTokenResolver _accessTokens;
    private readonly IYouTubeAccessTokenResolver _youTubeTokens;
    private readonly IAnalyticsRecorder _analytics;
    private readonly TikTokOptions _tikTok;
    private readonly YouTubeOptions _youTube;
    private readonly ILogger<LinkedPlatformAccountService> _logger;

    public LinkedPlatformAccountService(
        ILinkedPlatformAccountRepository repository,
        IStepsItemRepository steps,
        ICurrentUser currentUser,
        ITikTokOAuthClient tikTokOAuth,
        IPlatformOAuthStateStore oauthState,
        IPlatformTokenProtector tokenProtector,
        ITikTokAccessTokenResolver accessTokens,
        IAnalyticsRecorder analytics,
        IOptions<TikTokOptions> tikTokOptions,
        IYouTubeOAuthClient youTubeOAuth,
        IYouTubeAccessTokenResolver youTubeTokens,
        IOptions<YouTubeOptions> youTubeOptions,
        ILogger<LinkedPlatformAccountService> logger)
    {
        _repository = repository;
        _steps = steps;
        _currentUser = currentUser;
        _tikTokOAuth = tikTokOAuth;
        _youTubeOAuth = youTubeOAuth;
        _oauthState = oauthState;
        _tokenProtector = tokenProtector;
        _accessTokens = accessTokens;
        _youTubeTokens = youTubeTokens;
        _analytics = analytics;
        _tikTok = tikTokOptions.Value;
        _youTube = youTubeOptions.Value;
        _logger = logger;
    }

    public async Task<IReadOnlyList<LinkedPlatformAccountResponse>> ListMineAsync(
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var accounts = await _repository
            .ListByUserAsync(userId, cancellationToken)
            .ConfigureAwait(false);
        return accounts.Select(LinkedPlatformAccountMapper.ToResponse).ToList();
    }

    public Task<PlatformConnectStartResponse> StartConnectAsync(
        string provider,
        string? returnPath = null,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        if (!ProviderUtilities.TryCanonicalise(provider, out var canonical)
            || (canonical != "tiktok" && canonical != "youtube"))
        {
            throw new ArgumentException("Only TikTok and YouTube account linking are available.");
        }

        if (canonical == "youtube")
        {
            if (!_youTube.IsConfigured)
            {
                throw new InvalidOperationException(
                    "YouTube connect is not configured. Set YouTube:ClientId and YouTube:ClientSecret.");
            }
        }
        else if (!_tikTok.IsConfigured)
        {
            throw new InvalidOperationException(
                "TikTok Login Kit is not configured. Set TikTok:ClientKey and TikTok:ClientSecret.");
        }

        var state = _oauthState.Create(userId, SafeReturnPath(returnPath));
        var url = canonical == "youtube" ? BuildYouTubeAuthorizeUrl(state) : BuildAuthorizeUrl(state);
        return Task.FromResult(new PlatformConnectStartResponse
        {
            Provider = canonical,
            AuthorizationUrl = url,
        });
    }

    public async Task<string> CompleteConnectFromCallbackAsync(
        string provider,
        string? code,
        string? state,
        string? error,
        CancellationToken cancellationToken = default)
    {
        _logger.LogInformation(
            "TikTok OAuth callback received. Provider={Provider}, HasCode={HasCode}, HasState={HasState}, Error={Error}.",
            provider,
            !string.IsNullOrWhiteSpace(code),
            !string.IsNullOrWhiteSpace(state),
            string.IsNullOrWhiteSpace(error) ? null : error);

        if (!ProviderUtilities.TryCanonicalise(provider, out var canonical)
            || (canonical != "tiktok" && canonical != "youtube"))
        {
            return FrontendReturn("error=invalid");
        }

        if (canonical == "youtube")
        {
            return await CompleteYouTubeConnectAsync(code, state, error, cancellationToken)
                .ConfigureAwait(false);
        }

        if (!string.IsNullOrWhiteSpace(error))
        {
            return FrontendReturn("error=denied");
        }

        if (string.IsNullOrWhiteSpace(code)
            || string.IsNullOrWhiteSpace(state)
            || !_oauthState.TryConsume(state, out var userId, out var returnPath))
        {
            return FrontendReturn("error=invalid");
        }

        var stage = "token_exchange";
        try
        {
            _logger.LogInformation(
                "TikTok OAuth callback state accepted. Starting token exchange. RedirectUri={RedirectUri}.",
                _tikTok.RedirectUri);

            var tokens = await _tikTokOAuth
                .ExchangeCodeAsync(code, _tikTok.RedirectUri, cancellationToken)
                .ConfigureAwait(false);

            _logger.LogInformation(
                "TikTok token exchange succeeded. GrantedScopes={GrantedScopes}, AccessTokenExpiresInSeconds={ExpiresInSeconds}, HasRefreshToken={HasRefreshToken}.",
                tokens.Scope,
                tokens.ExpiresInSeconds,
                !string.IsNullOrWhiteSpace(tokens.RefreshToken));

            stage = "user_info";
            var profile = await _tikTokOAuth
                .GetUserInfoAsync(tokens.AccessToken, cancellationToken)
                .ConfigureAwait(false);

            _logger.LogInformation(
                "TikTok user-info request succeeded. HasUsername={HasUsername}, HasDisplayName={HasDisplayName}, HasAvatar={HasAvatar}, HasBio={HasBio}.",
                !string.IsNullOrWhiteSpace(profile.Username),
                !string.IsNullOrWhiteSpace(profile.DisplayName),
                !string.IsNullOrWhiteSpace(profile.AvatarUrl),
                !string.IsNullOrWhiteSpace(profile.Bio));

            if (string.IsNullOrWhiteSpace(profile.Username))
            {
                _logger.LogWarning(
                    "TikTok user-info omitted username for user {UserId}. GrantedScopes={GrantedScopes}.",
                    userId,
                    tokens.Scope);
                return FrontendReturn("error=username");
            }

            var openId = string.IsNullOrWhiteSpace(profile.OpenId) ? tokens.OpenId : profile.OpenId;
            stage = "account_persistence";
            await UpsertVerifiedTikTokAsync(userId, openId, profile, tokens, cancellationToken)
                .ConfigureAwait(false);

            _logger.LogInformation("TikTok linked account persisted successfully.");
            return FrontendReturn("linked=tiktok", returnPath);
        }
        catch (PlatformAccountAlreadyLinkedException)
        {
            _logger.LogWarning("TikTok account is already linked to another Godu user.");
            return FrontendReturn("error=conflict");
        }
        catch (Exception ex)
        {
            _logger.LogError(
                ex,
                "TikTok platform connect failed for user {UserId} during stage {Stage}.",
                userId,
                stage);
            var errorCode = stage switch
            {
                "token_exchange" => "token",
                "user_info" => "profile",
                _ => "failed",
            };
            return FrontendReturn($"error={errorCode}");
        }
    }

    public async Task DisconnectAsync(string id, CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var existing = await _repository
            .GetByIdAsync(id, userId, cancellationToken)
            .ConfigureAwait(false);

        if (existing is null)
        {
            throw new KeyNotFoundException("Linked platform account not found.");
        }

        if (!string.IsNullOrWhiteSpace(existing.EncryptedAccessToken))
        {
            try
            {
                if (string.Equals(existing.Provider, "youtube", StringComparison.OrdinalIgnoreCase))
                {
                    await RevokeYouTubeIfLastAsync(existing, cancellationToken).ConfigureAwait(false);
                }
                else
                {
                    var accessToken = _tokenProtector.Unprotect(existing.EncryptedAccessToken);
                    await _tikTokOAuth.RevokeAsync(accessToken, cancellationToken).ConfigureAwait(false);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Platform token revoke failed for {Id}; disconnecting anyway.", id);
            }
        }

        await _repository.DeleteAsync(id, userId, cancellationToken).ConfigureAwait(false);
    }

    public async Task<LinkedPlatformAccountResponse> RefreshVerifiedMetadataAsync(
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var accounts = await _repository.ListByUserAsync(userId, cancellationToken).ConfigureAwait(false);
        var account = accounts.FirstOrDefault(item =>
                item.IsVerified && string.Equals(item.Provider, "tiktok", StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidOperationException("Connect a verified TikTok account first.");

        var profile = await FetchLiveUserInfoAsync(account, cancellationToken).ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(profile.Username))
        {
            throw new InvalidOperationException(
                "TikTok did not return a username. Reconnect the account and try again.");
        }

        var previousUsername = account.Username;
        ApplyLiveProfile(account, profile);
        account.UpdatedUtc = DateTime.UtcNow;
        var updated = await PersistProfileChangeAsync(account, previousUsername, cancellationToken)
            .ConfigureAwait(false);
        return updated.Account;
    }

    public async Task<RefreshHandleResponse> RefreshHandleAsync(
        string id,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireUserId();
        var account = await _repository.GetByIdAsync(id, userId, cancellationToken).ConfigureAwait(false)
            ?? throw new KeyNotFoundException("Linked platform account not found.");
        if (!account.IsVerified)
        {
            throw new InvalidOperationException("Connect a verified creator account first.");
        }

        if (string.Equals(account.Provider, "youtube", StringComparison.OrdinalIgnoreCase))
        {
            return await RefreshYouTubeHandleAsync(account, cancellationToken).ConfigureAwait(false);
        }

        var profile = await FetchLiveUserInfoAsync(account, cancellationToken).ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(profile.Username))
        {
            throw new InvalidOperationException(
                "TikTok did not return a username. Reconnect the account and try again.");
        }

        var previousUsername = account.Username;
        ApplyLiveProfile(account, profile);
        account.UpdatedUtc = DateTime.UtcNow;
        return await PersistProfileChangeAsync(account, previousUsername, cancellationToken)
            .ConfigureAwait(false);
    }

    private async Task<TikTokUserInfo> FetchLiveUserInfoAsync(
        LinkedPlatformAccountDocument account,
        CancellationToken cancellationToken)
    {
        var accessToken = await _accessTokens
            .ResolveAccessTokenAsync(account, cancellationToken)
            .ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            throw new InvalidOperationException("Could not reach TikTok. Reconnect the account and try again.");
        }

        try
        {
            return await _tikTokOAuth.GetUserInfoAsync(accessToken, cancellationToken).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "TikTok user info failed for {AccountId}; trying a token refresh.",
                account.Id);
        }

        var refreshed = await _accessTokens
            .TryRefreshAsync(account, cancellationToken)
            .ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(refreshed))
        {
            throw new InvalidOperationException("Could not reach TikTok. Reconnect the account and try again.");
        }

        return await _tikTokOAuth.GetUserInfoAsync(refreshed, cancellationToken).ConfigureAwait(false);
    }

    private static void ApplyLiveProfile(LinkedPlatformAccountDocument account, TikTokUserInfo profile)
    {
        var username = profile.Username!.Trim().ToLowerInvariant();
        if (!string.Equals(account.Username, username, StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(account.Username)
            && !account.UsernameAliases.Contains(account.Username, StringComparer.OrdinalIgnoreCase))
        {
            account.UsernameAliases.Add(account.Username);
        }

        account.Username = username;
        account.DisplayName = profile.DisplayName;
        account.ProfileUrl = BuildProfileUrl(username);
        account.AvatarUrl = profile.AvatarUrl;
        account.Bio = profile.Bio;
    }

    private async Task UpsertVerifiedTikTokAsync(
        string userId,
        string openId,
        TikTokUserInfo profile,
        TikTokTokenResult tokens,
        CancellationToken cancellationToken)
    {
        var username = profile.Username!.Trim().ToLowerInvariant();
        var now = DateTime.UtcNow;
        var existing = await _repository
            .GetByProviderAndExternalIdAsync("tiktok", openId, cancellationToken)
            .ConfigureAwait(false);

        if (existing is not null && !string.Equals(existing.UserId, userId, StringComparison.Ordinal))
        {
            throw new PlatformAccountAlreadyLinkedException();
        }

        var encryptedAccess = _tokenProtector.Protect(tokens.AccessToken);
        var encryptedRefresh = string.IsNullOrWhiteSpace(tokens.RefreshToken)
            ? null
            : _tokenProtector.Protect(tokens.RefreshToken);

        if (existing is null)
        {
            var created = new LinkedPlatformAccountDocument
            {
                Id = IdGenerator.NewPlatformAccountId(),
                UserId = userId,
                Provider = "tiktok",
                ExternalAccountId = openId,
                Username = username,
                DisplayName = profile.DisplayName,
                ProfileUrl = BuildProfileUrl(username),
                AvatarUrl = profile.AvatarUrl,
                Bio = profile.Bio,
                UsernameAliases = [],
                IsVerified = true,
                VerifiedUtc = now,
                CreatedUtc = now,
                UpdatedUtc = now,
                EncryptedAccessToken = encryptedAccess,
                EncryptedRefreshToken = encryptedRefresh,
                AccessTokenExpiresUtc = ExpiresAt(now, tokens.ExpiresInSeconds),
                RefreshTokenExpiresUtc = ExpiresAt(now, tokens.RefreshExpiresInSeconds),
                Scope = tokens.Scope,
            };

            await _repository.CreateAsync(created, cancellationToken).ConfigureAwait(false);
            await RecordTikTokAsync(
                    userId,
                    AnalyticsEventNames.TikTokAccountConnected,
                    cancellationToken)
                .ConfigureAwait(false);
            await RecordTikTokAsync(
                    userId,
                    AnalyticsEventNames.TikTokAccountVerified,
                    cancellationToken)
                .ConfigureAwait(false);
            return;
        }

        var becameVerified = existing.VerifiedUtc is null;

        if (!string.Equals(existing.Username, username, StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(existing.Username)
            && !existing.UsernameAliases.Contains(existing.Username, StringComparer.OrdinalIgnoreCase))
        {
            existing.UsernameAliases.Add(existing.Username);
        }

        var previousUsername = existing.Username;
        existing.Username = username;
        existing.DisplayName = profile.DisplayName;
        existing.ProfileUrl = BuildProfileUrl(username);
        existing.AvatarUrl = profile.AvatarUrl;
        existing.Bio = profile.Bio;
        existing.IsVerified = true;
        existing.VerifiedUtc ??= now;
        existing.UpdatedUtc = now;
        existing.EncryptedAccessToken = encryptedAccess;
        existing.EncryptedRefreshToken = encryptedRefresh;
        existing.AccessTokenExpiresUtc = ExpiresAt(now, tokens.ExpiresInSeconds);
        existing.RefreshTokenExpiresUtc = ExpiresAt(now, tokens.RefreshExpiresInSeconds);
        existing.Scope = tokens.Scope;

        await PersistProfileChangeAsync(existing, previousUsername, cancellationToken).ConfigureAwait(false);
        if (becameVerified)
        {
            await RecordTikTokAsync(
                    userId,
                    AnalyticsEventNames.TikTokAccountVerified,
                    cancellationToken)
                .ConfigureAwait(false);
        }
    }

    private Task RecordTikTokAsync(
        string userId,
        string eventName,
        CancellationToken cancellationToken) =>
        _analytics.RecordForUserAsync(userId, eventName, platform: "tiktok", cancellationToken: cancellationToken);

    private async Task<RefreshHandleResponse> PersistProfileChangeAsync(
        LinkedPlatformAccountDocument account,
        string previousUsername,
        CancellationToken cancellationToken)
    {
        var saved = await _repository.UpdateAsync(account, cancellationToken).ConfigureAwait(false);
        var changed = !string.Equals(previousUsername, saved.Username, StringComparison.OrdinalIgnoreCase);
        var updatedSteps = 0;
        if (changed)
        {
            updatedSteps = await _steps
                .RewriteCreatorHandleAsync(
                    saved.UserId,
                    saved.Id,
                    previousUsername,
                    saved.Username,
                    cancellationToken)
                .ConfigureAwait(false);
        }

        return new RefreshHandleResponse
        {
            Account = LinkedPlatformAccountMapper.ToResponse(saved),
            HandleChanged = changed,
            PreviousUsername = changed ? previousUsername : null,
            UpdatedStepsCount = updatedSteps,
        };
    }

    private async Task<string> CompleteYouTubeConnectAsync(
        string? code,
        string? state,
        string? error,
        CancellationToken cancellationToken)
    {
        if (!string.IsNullOrWhiteSpace(error))
        {
            return YouTubeReturn("error=denied&platform=youtube");
        }

        if (string.IsNullOrWhiteSpace(code)
            || string.IsNullOrWhiteSpace(state)
            || !_oauthState.TryConsume(state, out var userId, out var returnPath))
        {
            return YouTubeReturn("error=invalid&platform=youtube");
        }

        var stage = "token_exchange";
        try
        {
            var tokens = await _youTubeOAuth
                .ExchangeCodeAsync(code, _youTube.RedirectUri, cancellationToken)
                .ConfigureAwait(false);
            stage = "channels";
            var channels = await _youTubeOAuth
                .ListMyChannelsAsync(tokens.AccessToken, cancellationToken)
                .ConfigureAwait(false);
            if (channels.Count == 0)
            {
                return YouTubeReturn("error=channel&platform=youtube");
            }

            stage = "account_persistence";
            await UpsertVerifiedYouTubeAsync(userId, channels, tokens, cancellationToken)
                .ConfigureAwait(false);
            return YouTubeReturn("linked=youtube", returnPath);
        }
        catch (PlatformAccountAlreadyLinkedException)
        {
            return YouTubeReturn("error=conflict&platform=youtube");
        }
        catch (Exception ex)
        {
            _logger.LogError(
                ex,
                "YouTube platform connect failed for user {UserId} during stage {Stage}.",
                userId,
                stage);
            var errorCode = stage switch
            {
                "token_exchange" => "token",
                "channels" => "profile",
                _ => "failed",
            };
            return YouTubeReturn($"error={errorCode}&platform=youtube");
        }
    }

    private async Task UpsertVerifiedYouTubeAsync(
        string userId,
        IReadOnlyList<YouTubeChannelProfile> channels,
        YouTubeTokenResult tokens,
        CancellationToken cancellationToken)
    {
        foreach (var channel in channels)
        {
            var existing = await _repository
                .GetByProviderAndExternalIdAsync("youtube", channel.ChannelId, cancellationToken)
                .ConfigureAwait(false);
            if (existing is not null && !string.Equals(existing.UserId, userId, StringComparison.Ordinal))
            {
                throw new PlatformAccountAlreadyLinkedException();
            }
        }

        var createdAny = false;
        var verifiedAny = false;
        foreach (var channel in channels)
        {
            var existing = await _repository
                .GetByProviderAndExternalIdAsync("youtube", channel.ChannelId, cancellationToken)
                .ConfigureAwait(false);
            if (existing is null)
            {
                createdAny = true;
            }
            else if (existing.VerifiedUtc is null)
            {
                verifiedAny = true;
            }

            await UpsertOneYouTubeChannelAsync(userId, channel, tokens, existing, cancellationToken)
                .ConfigureAwait(false);
        }

        if (createdAny)
        {
            await RecordPlatformAsync(userId, AnalyticsEventNames.YouTubeAccountConnected, cancellationToken)
                .ConfigureAwait(false);
        }

        if (createdAny || verifiedAny)
        {
            await RecordPlatformAsync(userId, AnalyticsEventNames.YouTubeAccountVerified, cancellationToken)
                .ConfigureAwait(false);
        }
    }

    private async Task UpsertOneYouTubeChannelAsync(
        string userId,
        YouTubeChannelProfile channel,
        YouTubeTokenResult tokens,
        LinkedPlatformAccountDocument? existing,
        CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var encryptedAccess = _tokenProtector.Protect(tokens.AccessToken);
        var encryptedRefresh = string.IsNullOrWhiteSpace(tokens.RefreshToken)
            ? null
            : _tokenProtector.Protect(tokens.RefreshToken);
        var handle = channel.Handle.Trim().TrimStart('@').ToLowerInvariant();

        if (existing is null)
        {
            var created = new LinkedPlatformAccountDocument
            {
                Id = IdGenerator.NewPlatformAccountId(),
                UserId = userId,
                Provider = "youtube",
                ExternalAccountId = channel.ChannelId,
                Username = handle,
                DisplayName = channel.Title,
                ProfileUrl = YouTubeProfileUrl(handle, channel.ChannelId),
                AvatarUrl = channel.ThumbnailUrl,
                Bio = channel.Description,
                UsernameAliases = [],
                IsVerified = true,
                VerifiedUtc = now,
                CreatedUtc = now,
                UpdatedUtc = now,
                EncryptedAccessToken = encryptedAccess,
                EncryptedRefreshToken = encryptedRefresh,
                AccessTokenExpiresUtc = ExpiresAt(now, tokens.ExpiresInSeconds),
                Scope = tokens.Scope,
            };
            await _repository.CreateAsync(created, cancellationToken).ConfigureAwait(false);
            return;
        }

        var previousUsername = existing.Username;
        if (!string.Equals(existing.Username, handle, StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(existing.Username)
            && !existing.UsernameAliases.Contains(existing.Username, StringComparer.OrdinalIgnoreCase))
        {
            existing.UsernameAliases.Add(existing.Username);
        }

        existing.Username = handle;
        existing.DisplayName = channel.Title;
        existing.ProfileUrl = YouTubeProfileUrl(handle, channel.ChannelId);
        existing.AvatarUrl = channel.ThumbnailUrl;
        existing.Bio = channel.Description;
        existing.IsVerified = true;
        existing.VerifiedUtc ??= now;
        existing.UpdatedUtc = now;
        existing.EncryptedAccessToken = encryptedAccess;
        existing.EncryptedRefreshToken = encryptedRefresh;
        existing.AccessTokenExpiresUtc = ExpiresAt(now, tokens.ExpiresInSeconds);
        existing.Scope = tokens.Scope;
        await PersistProfileChangeAsync(existing, previousUsername, cancellationToken).ConfigureAwait(false);
    }

    private async Task<RefreshHandleResponse> RefreshYouTubeHandleAsync(
        LinkedPlatformAccountDocument account,
        CancellationToken cancellationToken)
    {
        var accessToken = await _youTubeTokens
            .ResolveAccessTokenAsync(account, cancellationToken)
            .ConfigureAwait(false);
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            throw new InvalidOperationException("Could not reach YouTube. Reconnect the channel and try again.");
        }

        IReadOnlyList<YouTubeChannelProfile> channels;
        try
        {
            channels = await _youTubeOAuth.ListMyChannelsAsync(accessToken, cancellationToken).ConfigureAwait(false);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "YouTube channel refresh failed for {AccountId}; trying a token refresh.", account.Id);
            var refreshed = await _youTubeTokens.TryRefreshAsync(account, cancellationToken).ConfigureAwait(false);
            if (string.IsNullOrWhiteSpace(refreshed))
            {
                throw new InvalidOperationException("Could not reach YouTube. Reconnect the channel and try again.");
            }

            channels = await _youTubeOAuth.ListMyChannelsAsync(refreshed, cancellationToken).ConfigureAwait(false);
        }

        var channel = channels.FirstOrDefault(item =>
            string.Equals(item.ChannelId, account.ExternalAccountId, StringComparison.Ordinal));
        if (channel is null || string.IsNullOrWhiteSpace(channel.Handle))
        {
            throw new InvalidOperationException(
                "YouTube did not return this channel. Reconnect the account and try again.");
        }

        var previousUsername = account.Username;
        var handle = channel.Handle.Trim().TrimStart('@').ToLowerInvariant();
        if (!string.Equals(account.Username, handle, StringComparison.OrdinalIgnoreCase)
            && !string.IsNullOrWhiteSpace(account.Username)
            && !account.UsernameAliases.Contains(account.Username, StringComparer.OrdinalIgnoreCase))
        {
            account.UsernameAliases.Add(account.Username);
        }

        account.Username = handle;
        account.DisplayName = channel.Title;
        account.ProfileUrl = YouTubeProfileUrl(handle, channel.ChannelId);
        account.AvatarUrl = channel.ThumbnailUrl;
        account.Bio = channel.Description;
        account.UpdatedUtc = DateTime.UtcNow;
        return await PersistProfileChangeAsync(account, previousUsername, cancellationToken).ConfigureAwait(false);
    }

    private async Task RevokeYouTubeIfLastAsync(
        LinkedPlatformAccountDocument existing,
        CancellationToken cancellationToken)
    {
        var accounts = await _repository.ListByUserAsync(existing.UserId, cancellationToken).ConfigureAwait(false);
        var others = accounts.Any(account =>
            !string.Equals(account.Id, existing.Id, StringComparison.Ordinal)
            && string.Equals(account.Provider, "youtube", StringComparison.OrdinalIgnoreCase));
        if (others)
        {
            return;
        }

        var accessToken = _tokenProtector.Unprotect(existing.EncryptedAccessToken!);
        await _youTubeOAuth.RevokeAsync(accessToken, cancellationToken).ConfigureAwait(false);
    }

    private string BuildYouTubeAuthorizeUrl(string state)
    {
        return string.Concat(
            "https://accounts.google.com/o/oauth2/v2/auth",
            "?client_id=",
            Uri.EscapeDataString(_youTube.ClientId),
            "&redirect_uri=",
            Uri.EscapeDataString(_youTube.RedirectUri),
            "&response_type=code",
            "&scope=",
            Uri.EscapeDataString(_youTube.Scopes),
            "&access_type=offline",
            "&prompt=consent",
            "&include_granted_scopes=true",
            "&state=",
            Uri.EscapeDataString(state));
    }

    private string YouTubeReturn(string query, string? returnPath = null) =>
        FrontendReturn(query, returnPath, _youTube.FrontendReturnUrl);

    private Task RecordPlatformAsync(
        string userId,
        string eventName,
        CancellationToken cancellationToken) =>
        _analytics.RecordForUserAsync(userId, eventName, platform: "youtube", cancellationToken: cancellationToken);

    private static string YouTubeProfileUrl(string handle, string channelId)
    {
        if (!string.IsNullOrWhiteSpace(handle)
            && !string.Equals(handle, channelId, StringComparison.OrdinalIgnoreCase))
        {
            return $"https://www.youtube.com/@{handle}";
        }

        return $"https://www.youtube.com/channel/{channelId}";
    }

    private string BuildAuthorizeUrl(string state)
    {
        return string.Concat(
            _tikTok.AuthorizeUrl.TrimEnd('?'),
            "?client_key=",
            Uri.EscapeDataString(_tikTok.ClientKey),
            "&response_type=code",
            "&scope=",
            Uri.EscapeDataString(_tikTok.Scopes),
            "&redirect_uri=",
            Uri.EscapeDataString(_tikTok.RedirectUri),
            "&state=",
            Uri.EscapeDataString(state));
    }

    private string FrontendReturn(string query, string? returnPath = null, string? frontendReturnUrl = null)
    {
        var configuredReturn = string.IsNullOrWhiteSpace(frontendReturnUrl)
            ? _tikTok.FrontendReturnUrl
            : frontendReturnUrl;
        if (!string.IsNullOrWhiteSpace(returnPath))
        {
            var returnSeparator = returnPath.Contains('?') ? '&' : '?';
            var configuredFrontend = configuredReturn.TrimEnd('/');
            var origin = Uri.TryCreate(configuredFrontend, UriKind.Absolute, out var uri)
                ? uri.GetLeftPart(UriPartial.Authority)
                : string.Empty;
            return $"{origin}{returnPath}{returnSeparator}{query}";
        }
        var baseUrl = configuredReturn.TrimEnd('/');
        if (string.IsNullOrWhiteSpace(baseUrl))
        {
            return $"/settings?{query}";
        }

        var separator = baseUrl.Contains('?', StringComparison.Ordinal) ? '&' : '?';
        return $"{baseUrl}{separator}{query}";
    }

    private static string? SafeReturnPath(string? path) =>
        !string.IsNullOrWhiteSpace(path) && path.StartsWith('/') && !path.StartsWith("//")
            ? path
            : null;

    private string RequireUserId()
    {
        if (!_currentUser.IsAuthenticated || string.IsNullOrWhiteSpace(_currentUser.UserId))
        {
            throw new UnauthorizedAccessException("Authentication required.");
        }

        return _currentUser.UserId;
    }

    private static string BuildProfileUrl(string username) => $"https://www.tiktok.com/@{username}";

    private static DateTime? ExpiresAt(DateTime now, int seconds) =>
        seconds > 0 ? now.AddSeconds(seconds) : null;
}
