namespace Godu.Repository.Images;

public interface IImageBlobRepository
{
    Task UploadAsync(
        string imageId,
        Stream content,
        string contentType,
        CancellationToken cancellationToken = default);

    Task<ImageBlob?> DownloadAsync(string imageId, CancellationToken cancellationToken = default);
}
