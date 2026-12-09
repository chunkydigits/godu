using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using Godu.Model.Responses;

namespace Godu.Service.YouTube;

public sealed class YouTubeMetadataService : IYouTubeMetadataService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private readonly HttpClient _httpClient;

    public YouTubeMetadataService(HttpClient httpClient)
    {
        _httpClient = httpClient;
    }

    public async Task<YouTubeVideoMetadataResponse?> LookupAsync(
        string videoUrlOrId,
        CancellationToken cancellationToken = default)
    {
        if (!YouTubeVideoRef.TryParse(videoUrlOrId, out var videoId))
        {
            throw new ArgumentException("A valid YouTube video URL or ID is required.");
        }

        var fromPlayer = await LookupPlayerAsync(videoId, cancellationToken).ConfigureAwait(false);
        if (fromPlayer is not null)
        {
            return fromPlayer;
        }

        return await LookupOEmbedAsync(videoId, cancellationToken).ConfigureAwait(false);
    }

    private async Task<YouTubeVideoMetadataResponse?> LookupPlayerAsync(
        string videoId,
        CancellationToken cancellationToken)
    {
        using var response = await _httpClient
            .PostAsJsonAsync(
                "youtubei/v1/player?prettyPrint=false",
                new
                {
                    videoId,
                    context = new
                    {
                        client = new
                        {
                            clientName = "WEB",
                            clientVersion = "2.20251201.00.00",
                            hl = "en",
                            gl = "GB",
                        },
                    },
                },
                JsonOptions,
                cancellationToken)
            .ConfigureAwait(false);

        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        await using var stream = await response.Content
            .ReadAsStreamAsync(cancellationToken)
            .ConfigureAwait(false);
        using var document = await JsonDocument
            .ParseAsync(stream, cancellationToken: cancellationToken)
            .ConfigureAwait(false);

        if (!document.RootElement.TryGetProperty("videoDetails", out var details)
            || !details.TryGetProperty("videoId", out var idElement)
            || string.IsNullOrWhiteSpace(idElement.GetString()))
        {
            return null;
        }

        var title = ReadString(details, "title");
        if (string.IsNullOrWhiteSpace(title))
        {
            return null;
        }

        var live = details.TryGetProperty("isLiveContent", out var liveElement)
            && liveElement.ValueKind == JsonValueKind.True;
        var description = NormaliseDescription(ReadString(details, "shortDescription"));
        var author = ReadString(details, "author");
        var channelId = ReadString(details, "channelId");
        var profileUrl = ReadMicroformatString(document.RootElement, "ownerProfileUrl");
        var handle = YouTubeVideoRef.HandleFromProfileUrl(profileUrl)
            ?? YouTubeVideoRef.HandleFromDisplayName(author);

        return new YouTubeVideoMetadataResponse
        {
            Title = title.Trim(),
            Description = description,
            AuthorName = string.IsNullOrWhiteSpace(author) ? null : author.Trim(),
            AuthorHandle = handle,
            ChannelId = string.IsNullOrWhiteSpace(channelId) ? null : channelId.Trim(),
            ThumbnailUrl = LargestThumbnail(details, videoId),
            ExternalVideoId = videoId,
            SourceUrl = YouTubeVideoRef.CanonicalWatchUrl(videoId),
            DurationSeconds = live ? null : ReadDuration(details),
            Embeddable = IsEmbeddable(document.RootElement),
            Chapters = YouTubeChapterParser.ParseDescription(description),
        };
    }

    private async Task<YouTubeVideoMetadataResponse?> LookupOEmbedAsync(
        string videoId,
        CancellationToken cancellationToken)
    {
        var watchUrl = YouTubeVideoRef.CanonicalWatchUrl(videoId);
        using var response = await _httpClient
            .GetAsync($"oembed?url={Uri.EscapeDataString(watchUrl)}&format=json", cancellationToken)
            .ConfigureAwait(false);
        if (!response.IsSuccessStatusCode)
        {
            return null;
        }

        await using var stream = await response.Content
            .ReadAsStreamAsync(cancellationToken)
            .ConfigureAwait(false);
        using var document = await JsonDocument
            .ParseAsync(stream, cancellationToken: cancellationToken)
            .ConfigureAwait(false);
        var title = ReadString(document.RootElement, "title");
        if (string.IsNullOrWhiteSpace(title))
        {
            return null;
        }

        var author = ReadString(document.RootElement, "author_name");
        var authorUrl = ReadString(document.RootElement, "author_url");
        var thumbnail = ReadString(document.RootElement, "thumbnail_url");

        return new YouTubeVideoMetadataResponse
        {
            Title = title.Trim(),
            AuthorName = string.IsNullOrWhiteSpace(author) ? null : author.Trim(),
            AuthorHandle = YouTubeVideoRef.HandleFromProfileUrl(authorUrl)
                ?? YouTubeVideoRef.HandleFromDisplayName(author),
            ThumbnailUrl = string.IsNullOrWhiteSpace(thumbnail)
                ? $"https://i.ytimg.com/vi/{videoId}/hqdefault.jpg"
                : thumbnail.Trim(),
            ExternalVideoId = videoId,
            SourceUrl = watchUrl,
            Embeddable = true,
            Chapters = [],
        };
    }

    private static string? NormaliseDescription(string? description)
    {
        if (string.IsNullOrWhiteSpace(description))
        {
            return null;
        }

        var normalised = description.Replace("\r\n", "\n").Replace('\r', '\n').Trim();
        return normalised.Length == 0 ? null : normalised;
    }

    private static bool IsEmbeddable(JsonElement root)
    {
        if (!root.TryGetProperty("playabilityStatus", out var status))
        {
            return true;
        }

        var reason = ReadString(status, "reason") ?? string.Empty;
        if (reason.Contains("embed", StringComparison.OrdinalIgnoreCase)
            || reason.Contains("private", StringComparison.OrdinalIgnoreCase)
            || reason.Contains("unavailable", StringComparison.OrdinalIgnoreCase)
            || reason.Contains("removed", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return true;
    }

    private static double? ReadDuration(JsonElement details)
    {
        var raw = ReadString(details, "lengthSeconds");
        if (raw is null || !double.TryParse(raw, NumberStyles.Float, CultureInfo.InvariantCulture, out var seconds))
        {
            return null;
        }

        return seconds > 0 ? seconds : null;
    }

    private static string LargestThumbnail(JsonElement details, string videoId)
    {
        if (details.ValueKind == JsonValueKind.Object
            && details.TryGetProperty("thumbnail", out var thumbnail)
            && thumbnail.TryGetProperty("thumbnails", out var list)
            && list.ValueKind == JsonValueKind.Array)
        {
            string? best = null;
            var bestWidth = -1;
            foreach (var item in list.EnumerateArray())
            {
                var url = ReadString(item, "url");
                var width = item.TryGetProperty("width", out var widthElement) && widthElement.TryGetInt32(out var parsed)
                    ? parsed
                    : 0;
                if (string.IsNullOrWhiteSpace(url) || width < bestWidth)
                {
                    continue;
                }

                best = url.StartsWith("//", StringComparison.Ordinal) ? "https:" + url : url;
                bestWidth = width;
            }

            if (!string.IsNullOrWhiteSpace(best))
            {
                return best;
            }
        }

        return $"https://i.ytimg.com/vi/{videoId}/hqdefault.jpg";
    }

    private static string? ReadMicroformatString(JsonElement root, string name)
    {
        if (!root.TryGetProperty("microformat", out var microformat)
            || !microformat.TryGetProperty("playerMicroformatRenderer", out var renderer))
        {
            return null;
        }

        return ReadString(renderer, name);
    }

    private static string? ReadString(JsonElement element, string name)
    {
        if (!element.TryGetProperty(name, out var value))
        {
            return null;
        }

        return value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }
}
