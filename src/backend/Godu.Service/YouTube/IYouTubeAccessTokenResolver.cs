using Godu.Model.Documents;

namespace Godu.Service.YouTube;

public interface IYouTubeAccessTokenResolver
{
    Task<string?> ResolveAccessTokenAsync(
        LinkedPlatformAccountDocument account,
        CancellationToken cancellationToken = default);

    Task<string?> TryRefreshAsync(
        LinkedPlatformAccountDocument account,
        CancellationToken cancellationToken = default);
}
