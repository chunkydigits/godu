using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Godu.Model.Configuration;
using Microsoft.Extensions.Options;

namespace Godu.Repository.Images;

public sealed class AzureImageBlobRepository : IImageBlobRepository
{
    private readonly BlobContainerClient _container;
    private readonly SemaphoreSlim _ensureLock = new(1, 1);
    private bool _containerReady;

    public AzureImageBlobRepository(IOptions<BlobStorageOptions> options)
    {
        var settings = options.Value;
        if (!settings.HasConnectionString)
        {
            throw new InvalidOperationException("BlobStorage ConnectionString is required.");
        }

        var containerName = string.IsNullOrWhiteSpace(settings.ContainerName)
            ? "images"
            : settings.ContainerName.Trim();
        _container = new BlobContainerClient(settings.ConnectionString, containerName);
    }

    public async Task UploadAsync(
        string imageId,
        Stream content,
        string contentType,
        CancellationToken cancellationToken = default)
    {
        await EnsureContainerAsync(cancellationToken).ConfigureAwait(false);
        var blob = _container.GetBlobClient(imageId);
        await blob.UploadAsync(
                content,
                new BlobUploadOptions
                {
                    HttpHeaders = new BlobHttpHeaders { ContentType = contentType },
                },
                cancellationToken)
            .ConfigureAwait(false);
    }

    public async Task<ImageBlob?> DownloadAsync(
        string imageId,
        CancellationToken cancellationToken = default)
    {
        await EnsureContainerAsync(cancellationToken).ConfigureAwait(false);
        var blob = _container.GetBlobClient(imageId);
        if (!await blob.ExistsAsync(cancellationToken).ConfigureAwait(false))
        {
            return null;
        }

        var download = await blob.DownloadStreamingAsync(cancellationToken: cancellationToken)
            .ConfigureAwait(false);
        var contentType = download.Value.Details.ContentType;
        return new ImageBlob
        {
            Content = download.Value.Content,
            ContentType = string.IsNullOrWhiteSpace(contentType)
                ? "application/octet-stream"
                : contentType,
        };
    }

    private async Task EnsureContainerAsync(CancellationToken cancellationToken)
    {
        if (_containerReady)
        {
            return;
        }

        await _ensureLock.WaitAsync(cancellationToken).ConfigureAwait(false);
        try
        {
            if (_containerReady)
            {
                return;
            }

            await _container
                .CreateIfNotExistsAsync(PublicAccessType.None, cancellationToken: cancellationToken)
                .ConfigureAwait(false);
            _containerReady = true;
        }
        finally
        {
            _ensureLock.Release();
        }
    }
}
