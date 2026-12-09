using Godu.Model.Documents;

namespace Godu.Service.YouTube;

public interface IYouTubeVideoOwnershipVerifier
{
    Task<bool> OwnsVideoAsync(
        LinkedPlatformAccountDocument account,
        string externalVideoId,
        CancellationToken cancellationToken = default);
}
