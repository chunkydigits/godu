using System.Text.RegularExpressions;

namespace Godu.Model.Documents;

/// <summary>
/// Kinds of entry a Steps item can contain. New kinds need a constant here plus
/// handling in <c>StepDefinitionValidator</c> and the client playback engine.
/// </summary>
public static class StepEntryKinds
{
    public const string Step = "step";

    public const string Gap = "gap";

    public const string Card = "card";

    public const int GapSecondsMin = 1;

    public const int GapSecondsMax = 600;

    public const int CardSecondsMin = GapSecondsMin;

    public const int CardSecondsMax = 3600;

    public const int GapMessageMaxLength = 256;

    public const int TimingBeepSecondsMin = 5;

    public const int TimingBeepSecondsMax = 600;

    public const string DefaultCardBackground = "#02c998";

    public const string DefaultCardText = "#002116";

    private static readonly Regex HexColour = new(
        "^#[0-9A-Fa-f]{6}$",
        RegexOptions.CultureInvariant | RegexOptions.Compiled);

    private static readonly Regex ImageId = new(
        "^img_[A-Za-z0-9]+$",
        RegexOptions.CultureInvariant | RegexOptions.Compiled);

    /// <summary>Entries with no kind predate gaps and are activity steps.</summary>
    public static string Normalise(string? kind)
    {
        var value = kind?.Trim().ToLowerInvariant();
        return value switch
        {
            Gap => Gap,
            Card => Card,
            _ => Step,
        };
    }

    public static bool IsGap(string? kind) => Normalise(kind) == Gap;

    public static bool IsCard(string? kind) => Normalise(kind) == Card;

    public static bool IsActivity(string? kind) => !IsGap(kind);

    public static bool IsKnown(string? kind)
    {
        if (string.IsNullOrWhiteSpace(kind))
        {
            return true;
        }

        var value = kind.Trim().ToLowerInvariant();
        return value is Step or Gap or Card;
    }

    public static bool IsHexColour(string? value) =>
        !string.IsNullOrWhiteSpace(value) && HexColour.IsMatch(value.Trim());

    public static string NormaliseColour(string? value, string fallback)
    {
        return NormaliseOptionalColour(value) ?? fallback;
    }

    /// <summary>Upper-case hex, or null when the value is blank or not a colour.</summary>
    public static string? NormaliseOptionalColour(string? value)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrEmpty(trimmed) || !HexColour.IsMatch(trimmed))
        {
            return null;
        }

        return "#" + trimmed[1..].ToUpperInvariant();
    }

    public static string? TrimMessage(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    public static bool IsImageId(string? value) =>
        !string.IsNullOrWhiteSpace(value)
        && value.Trim().Length <= 64
        && ImageId.IsMatch(value.Trim());

    public static string? NormaliseImageId(string? value) =>
        IsImageId(value) ? value!.Trim() : null;

    public static string? ImageUrlFor(string? imageId) =>
        IsImageId(imageId) ? $"/api/images/{imageId!.Trim()}" : null;
}
