namespace Godu.Repository.Images;

public sealed class DisabledImageBlobRepository : IImageBlobRepository
{
    public Task UploadAsync(
        string imageId,
        Stream content,
        string contentType,
        CancellationToken cancellationToken = default) =>
        throw new InvalidOperationException(
            "Blob storage is not configured. Start Azurite locally, or set BlobStorage:ConnectionString.");

    public Task<ImageBlob?> DownloadAsync(
        string imageId,
        CancellationToken cancellationToken = default) =>
        throw new InvalidOperationException(
            "Blob storage is not configured. Start Azurite locally, or set BlobStorage:ConnectionString.");
}
