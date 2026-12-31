using Godu.Model.Responses;
using Godu.Repository.Images;

namespace Godu.Service.Images;

public interface IImageService
{
    Task<ImageUploadResponse> UploadMineAsync(
        Stream content,
        string? contentType,
        long length,
        CancellationToken cancellationToken = default);

    Task<ImageBlob?> GetAsync(string imageId, CancellationToken cancellationToken = default);
}
