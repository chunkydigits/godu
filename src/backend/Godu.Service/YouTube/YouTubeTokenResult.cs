namespace Godu.Service.YouTube;

public sealed class YouTubeTokenResult
{
    public required string AccessToken { get; init; }

    public string? RefreshToken { get; init; }

    public int ExpiresInSeconds { get; init; }

    public string? Scope { get; init; }
}
