namespace Godu.Model.Configuration;

public sealed class YouTubeOptions
{
    public const string SectionName = "YouTube";

    /// <summary>Loaded from Key Vault as YouTube:ClientId (secret name YouTube--ClientId).</summary>
    public string ClientId { get; set; } = string.Empty;

    /// <summary>Loaded from Key Vault as YouTube:ClientSecret (secret name YouTube--ClientSecret).</summary>
    public string ClientSecret { get; set; } = string.Empty;

    /// <summary>Registered Google redirect — the SPA callback that forwards to the API.</summary>
    public string RedirectUri { get; set; } = string.Empty;

    /// <summary>SPA path the API redirects to after connect succeeds or fails.</summary>
    public string FrontendReturnUrl { get; set; } = string.Empty;

    /// <summary>Sensitive read-only scope. Avoids the restricted YouTube write scopes.</summary>
    public string Scopes { get; set; } = "https://www.googleapis.com/auth/youtube.readonly";

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(ClientId)
        && !string.IsNullOrWhiteSpace(ClientSecret)
        && !string.IsNullOrWhiteSpace(RedirectUri)
        && !string.IsNullOrWhiteSpace(FrontendReturnUrl);
}
