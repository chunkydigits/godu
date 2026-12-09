using System.Globalization;
using System.Text.RegularExpressions;
using Godu.Model.Responses;

namespace Godu.Service.YouTube;

/// <summary>
/// YouTube chapters are timestamp lines in the description. They may sit
/// under a "Video Chapters" heading after the prose, which is how many
/// videos publish them.
/// </summary>
public static partial class YouTubeChapterParser
{
    public static IReadOnlyList<YouTubeChapterResponse> ParseDescription(string? description)
    {
        if (string.IsNullOrWhiteSpace(description))
        {
            return [];
        }

        var chapters = new List<YouTubeChapterResponse>();
        double? previous = null;
        foreach (var rawLine in description.Split('\n'))
        {
            var line = rawLine.Trim().TrimEnd('\r');
            var match = ChapterLineRegex().Match(line);
            if (!match.Success || !TryReadSeconds(match, out var seconds))
            {
                continue;
            }

            if (previous is { } earlier && seconds <= earlier)
            {
                continue;
            }

            var title = match.Groups["title"].Value.Trim();
            if (title.Length == 0)
            {
                continue;
            }

            if (title.Length > 200)
            {
                title = title[..200].TrimEnd();
            }

            chapters.Add(new YouTubeChapterResponse
            {
                Title = title,
                StartSeconds = seconds,
            });
            previous = seconds;
        }

        return chapters.Count >= 2 ? chapters : [];
    }

    private static bool TryReadSeconds(Match match, out double seconds)
    {
        seconds = 0;
        var secondsPart = int.Parse(match.Groups["seconds"].Value, CultureInfo.InvariantCulture);
        var minutesPart = int.Parse(match.Groups["minutes"].Value, CultureInfo.InvariantCulture);
        var hoursGroup = match.Groups["hours"];
        var hasHours = hoursGroup.Success && hoursGroup.Value.Length > 0;
        var hoursPart = hasHours
            ? int.Parse(hoursGroup.Value, CultureInfo.InvariantCulture)
            : 0;

        if (secondsPart > 59 || (hasHours && minutesPart > 59))
        {
            return false;
        }

        seconds = hoursPart * 3600d + minutesPart * 60d + secondsPart;
        return true;
    }

    [GeneratedRegex(
        @"^(?:(?<hours>\d{1,3}):)?(?<minutes>\d{1,3}):(?<seconds>\d{2})(?:\s*[-–—:]\s*|\s+)(?<title>.+)$",
        RegexOptions.CultureInvariant)]
    private static partial Regex ChapterLineRegex();
}
