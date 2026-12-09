using System.Text.RegularExpressions;

namespace Godu.Service.YouTube;

/// <summary>Parses a YouTube watch URL or bare video id. Does not call YouTube.</summary>
public static partial class YouTubeVideoRef
{
    public static bool TryParse(string? input, out string videoId)
    {
        videoId = string.Empty;
        var trimmed = input?.Trim() ?? string.Empty;
        if (trimmed.Length == 0)
        {
            return false;
        }

        // An all-digit token is a TikTok id. A digit-only id inside a YouTube URL still counts.
        if (BareVideoIdRegex().IsMatch(trimmed) && trimmed.Any(ch => !char.IsDigit(ch)))
        {
            videoId = trimmed;
            return true;
        }

        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
        {
            return false;
        }

        if (!IsYouTubeHost(uri.Host))
        {
            return false;
        }

        var id = VideoIdFromUri(uri);
        if (id is null)
        {
            return false;
        }

        videoId = id;
        return true;
    }

    public static string CanonicalWatchUrl(string videoId) =>
        $"https://www.youtube.com/watch?v={videoId}";

    public static string? HandleFromProfileUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url) || !Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri))
        {
            return null;
        }

        var segment = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
        if (segment is null || !segment.StartsWith('@'))
        {
            return null;
        }

        return NormaliseHandle(Uri.UnescapeDataString(segment[1..]));
    }

    public static string? HandleFromDisplayName(string? name) => NormaliseHandle(name);

    private static string? NormaliseHandle(string? value)
    {
        var handle = value?.Trim().TrimStart('@').ToLowerInvariant() ?? string.Empty;
        return HandleRegex().IsMatch(handle) ? handle : null;
    }

    private static bool IsYouTubeHost(string host)
    {
        var value = host.Trim().ToLowerInvariant();
        return value is "youtu.be" or "www.youtu.be" or "youtube.com" or "www.youtube.com"
            or "m.youtube.com" or "music.youtube.com" or "youtube-nocookie.com"
            or "www.youtube-nocookie.com";
    }

    private static string? VideoIdFromUri(Uri uri)
    {
        var host = uri.Host.ToLowerInvariant();
        var segments = uri.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);

        if (host is "youtu.be" or "www.youtu.be")
        {
            return segments.Length == 1 && BareVideoIdRegex().IsMatch(segments[0]) ? segments[0] : null;
        }

        if (segments.Length >= 2
            && segments[0] is "shorts" or "embed" or "live" or "v"
            && BareVideoIdRegex().IsMatch(segments[1]))
        {
            return segments[1];
        }

        var query = ParseQuery(uri.Query);
        return query.TryGetValue("v", out var id) && BareVideoIdRegex().IsMatch(id) ? id : null;
    }

    private static Dictionary<string, string> ParseQuery(string query)
    {
        var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var trimmed = query.TrimStart('?');
        if (trimmed.Length == 0)
        {
            return values;
        }

        foreach (var pair in trimmed.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(parts[0]);
            var value = parts.Length == 2 ? Uri.UnescapeDataString(parts[1]) : string.Empty;
            values.TryAdd(key, value);
        }

        return values;
    }

    [GeneratedRegex(@"^[A-Za-z0-9_-]{11}$")]
    private static partial Regex BareVideoIdRegex();

    [GeneratedRegex(@"^[\p{L}\p{N}._-]{2,80}$", RegexOptions.CultureInvariant)]
    private static partial Regex HandleRegex();
}
