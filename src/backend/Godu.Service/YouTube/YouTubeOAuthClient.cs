using System.Net.Http.Headers;
using System.Text.Json;
using Godu.Model.Configuration;
using Microsoft.Extensions.Options;

namespace Godu.Service.YouTube;

public sealed class YouTubeOAuthClient : IYouTubeOAuthClient
{
    private const string TokenUrl = "https://oauth2.googleapis.com/token";
    private const string RevokeUrl = "https://oauth2.googleapis.com/revoke";
    private const string ChannelsUrl =
        "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true&maxResults=50";

    private readonly HttpClient _httpClient;
    private readonly YouTubeOptions _options;

    public YouTubeOAuthClient(HttpClient httpClient, IOptions<YouTubeOptions> options)
    {
        _httpClient = httpClient;
        _options = options.Value;
    }

    public async Task<YouTubeTokenResult> ExchangeCodeAsync(
        string code,
        string redirectUri,
        CancellationToken cancellationToken = default)
    {
        using var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["code"] = code,
            ["client_id"] = _options.ClientId,
            ["client_secret"] = _options.ClientSecret,
            ["redirect_uri"] = redirectUri,
            ["grant_type"] = "authorization_code",
        });

        return await RequestTokenAsync(content, refreshTokenFallback: null, cancellationToken)
            .ConfigureAwait(false);
    }

    public async Task<YouTubeTokenResult> RefreshAsync(
        string refreshToken,
        CancellationToken cancellationToken = default)
    {
        using var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = _options.ClientId,
            ["client_secret"] = _options.ClientSecret,
            ["refresh_token"] = refreshToken,
            ["grant_type"] = "refresh_token",
        });

        return await RequestTokenAsync(content, refreshToken, cancellationToken).ConfigureAwait(false);
    }

    public async Task RevokeAsync(string token, CancellationToken cancellationToken = default)
    {
        using var content = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["token"] = token,
        });
        using var response = await _httpClient
            .PostAsync(RevokeUrl, content, cancellationToken)
            .ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
            throw new InvalidOperationException(
                $"YouTube token revoke failed ({(int)response.StatusCode} {Trim(body)}).");
        }
    }

    public async Task<IReadOnlyList<YouTubeChannelProfile>> ListMyChannelsAsync(
        string accessToken,
        CancellationToken cancellationToken = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, ChannelsUrl);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        using var response = await _httpClient
            .SendAsync(request, cancellationToken)
            .ConfigureAwait(false);
        var body = await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException(
                $"YouTube channel lookup failed ({(int)response.StatusCode} {Trim(body)}).");
        }

        using var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
        if (!document.RootElement.TryGetProperty("items", out var items)
            || items.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        var channels = new List<YouTubeChannelProfile>();
        foreach (var item in items.EnumerateArray())
        {
            var channelId = ReadString(item, "id");
            if (string.IsNullOrWhiteSpace(channelId))
            {
                continue;
            }

            var snippet = item.TryGetProperty("snippet", out var snippetElement)
                ? snippetElement
                : default;
            var customUrl = snippet.ValueKind == JsonValueKind.Object
                ? ReadString(snippet, "customUrl")
                : null;
            var handle = NormaliseHandle(customUrl) ?? channelId.Trim();
            channels.Add(new YouTubeChannelProfile
            {
                ChannelId = channelId.Trim(),
                Handle = handle,
                Title = snippet.ValueKind == JsonValueKind.Object ? ReadString(snippet, "title") : null,
                Description = snippet.ValueKind == JsonValueKind.Object
                    ? TrimDescription(ReadString(snippet, "description"))
                    : null,
                ThumbnailUrl = LargestThumbnail(snippet),
            });
        }

        return channels;
    }

    public async Task<bool> UserOwnsVideoAsync(
        string accessToken,
        string externalVideoId,
        string channelId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(externalVideoId) || string.IsNullOrWhiteSpace(channelId))
        {
            return false;
        }

        var url =
            "https://www.googleapis.com/youtube/v3/videos?part=snippet&id="
            + Uri.EscapeDataString(externalVideoId.Trim());
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        using var response = await _httpClient
            .SendAsync(request, cancellationToken)
            .ConfigureAwait(false);
        var body = await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException(
                $"YouTube video lookup failed ({(int)response.StatusCode} {Trim(body)}).");
        }

        using var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
        if (!document.RootElement.TryGetProperty("items", out var items)
            || items.ValueKind != JsonValueKind.Array)
        {
            return false;
        }

        foreach (var item in items.EnumerateArray())
        {
            if (!item.TryGetProperty("snippet", out var snippet))
            {
                continue;
            }

            var owner = ReadString(snippet, "channelId");
            if (string.Equals(owner, channelId.Trim(), StringComparison.Ordinal))
            {
                return true;
            }
        }

        return false;
    }

    private async Task<YouTubeTokenResult> RequestTokenAsync(
        FormUrlEncodedContent content,
        string? refreshTokenFallback,
        CancellationToken cancellationToken)
    {
        using var response = await _httpClient
            .PostAsync(TokenUrl, content, cancellationToken)
            .ConfigureAwait(false);
        var body = await response.Content.ReadAsStringAsync(cancellationToken).ConfigureAwait(false);
        using var document = JsonDocument.Parse(string.IsNullOrWhiteSpace(body) ? "{}" : body);
        var accessToken = ReadString(document.RootElement, "access_token");
        if (!response.IsSuccessStatusCode || string.IsNullOrWhiteSpace(accessToken))
        {
            var detail = ReadString(document.RootElement, "error_description")
                ?? ReadString(document.RootElement, "error")
                ?? response.StatusCode.ToString();
            throw new InvalidOperationException($"YouTube token request failed ({detail}).");
        }

        var refresh = ReadString(document.RootElement, "refresh_token") ?? refreshTokenFallback;
        var expires = 0;
        if (document.RootElement.TryGetProperty("expires_in", out var expiresElement)
            && expiresElement.TryGetInt32(out var parsed))
        {
            expires = parsed;
        }

        return new YouTubeTokenResult
        {
            AccessToken = accessToken,
            RefreshToken = refresh,
            ExpiresInSeconds = expires,
            Scope = ReadString(document.RootElement, "scope"),
        };
    }

    private static string? LargestThumbnail(JsonElement snippet)
    {
        if (snippet.ValueKind != JsonValueKind.Object
            || !snippet.TryGetProperty("thumbnails", out var thumbnails)
            || thumbnails.ValueKind != JsonValueKind.Object)
        {
            return null;
        }

        foreach (var name in new[] { "high", "medium", "default" })
        {
            if (thumbnails.TryGetProperty(name, out var size))
            {
                var url = ReadString(size, "url");
                if (!string.IsNullOrWhiteSpace(url))
                {
                    return url;
                }
            }
        }

        return null;
    }

    private static string? NormaliseHandle(string? customUrl)
    {
        if (string.IsNullOrWhiteSpace(customUrl))
        {
            return null;
        }

        var handle = customUrl.Trim().TrimStart('@');
        return handle.Length == 0 ? null : handle.ToLowerInvariant();
    }

    private static string? TrimDescription(string? description)
    {
        if (string.IsNullOrWhiteSpace(description))
        {
            return null;
        }

        var trimmed = description.Trim();
        return trimmed.Length <= 1000 ? trimmed : trimmed[..1000];
    }

    private static string Trim(string? body)
    {
        if (string.IsNullOrWhiteSpace(body))
        {
            return string.Empty;
        }

        var compact = body.Replace('\n', ' ').Trim();
        return compact.Length <= 180 ? compact : compact[..180];
    }

    private static string? ReadString(JsonElement element, string name)
    {
        if (element.ValueKind != JsonValueKind.Object || !element.TryGetProperty(name, out var value))
        {
            return null;
        }

        return value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }
}
