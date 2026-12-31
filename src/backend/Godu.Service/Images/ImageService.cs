using Godu.Model.Documents;
using Godu.Model.Responses;
using Godu.Repository.Images;
using Godu.Service.Identity;
using Godu.Utility;

namespace Godu.Service.Images;

public sealed class ImageService : IImageService
{
    public const int MaxBytes = 5 * 1024 * 1024;

    private readonly IImageBlobRepository _blobs;
    private readonly ICurrentUser _currentUser;

    public ImageService(IImageBlobRepository blobs, ICurrentUser currentUser)
    {
        _blobs = blobs;
        _currentUser = currentUser;
    }

    public async Task<ImageUploadResponse> UploadMineAsync(
        Stream content,
        string? contentType,
        long length,
        CancellationToken cancellationToken = default)
    {
        if (!_currentUser.IsAuthenticated || string.IsNullOrWhiteSpace(_currentUser.UserId))
        {
            throw new UnauthorizedAccessException("Sign in to upload an image.");
        }

        if (length <= 0)
        {
            throw new ArgumentException("Choose an image file to upload.");
        }

        if (length > MaxBytes)
        {
            throw new ArgumentException("Image must be 5 MB or smaller.");
        }

        await using var buffer = new MemoryStream(capacity: (int)Math.Min(length, MaxBytes));
        await content.CopyToAsync(buffer, cancellationToken).ConfigureAwait(false);
        if (buffer.Length == 0)
        {
            throw new ArgumentException("Choose an image file to upload.");
        }

        if (buffer.Length > MaxBytes)
        {
            throw new ArgumentException("Image must be 5 MB or smaller.");
        }

        var bytes = buffer.ToArray();
        var detected = DetectContentType(bytes)
            ?? throw new ArgumentException("Use a JPEG, PNG, or WebP image.");

        if (!ContentTypeMatches(contentType, detected))
        {
            throw new ArgumentException("Use a JPEG, PNG, or WebP image.");
        }

        var imageId = IdGenerator.NewImageId();
        await using var upload = new MemoryStream(bytes, writable: false);
        await _blobs.UploadAsync(imageId, upload, detected, cancellationToken).ConfigureAwait(false);

        return new ImageUploadResponse
        {
            ImageId = imageId,
            ImageUrl = StepEntryKinds.ImageUrlFor(imageId)!,
        };
    }

    public async Task<ImageBlob?> GetAsync(string imageId, CancellationToken cancellationToken = default)
    {
        if (!StepEntryKinds.IsImageId(imageId))
        {
            return null;
        }

        return await _blobs.DownloadAsync(imageId.Trim(), cancellationToken).ConfigureAwait(false);
    }

    public static string? DetectContentType(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
        {
            return "image/jpeg";
        }

        if (bytes.Length >= 8
            && bytes[0] == 0x89
            && bytes[1] == 0x50
            && bytes[2] == 0x4E
            && bytes[3] == 0x47
            && bytes[4] == 0x0D
            && bytes[5] == 0x0A
            && bytes[6] == 0x1A
            && bytes[7] == 0x0A)
        {
            return "image/png";
        }

        if (bytes.Length >= 12
            && bytes[0] == (byte)'R'
            && bytes[1] == (byte)'I'
            && bytes[2] == (byte)'F'
            && bytes[3] == (byte)'F'
            && bytes[8] == (byte)'W'
            && bytes[9] == (byte)'E'
            && bytes[10] == (byte)'B'
            && bytes[11] == (byte)'P')
        {
            return "image/webp";
        }

        return null;
    }

    private static bool ContentTypeMatches(string? declared, string detected)
    {
        if (string.IsNullOrWhiteSpace(declared)
            || declared.Equals("application/octet-stream", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        var value = declared.Trim();
        if (detected == "image/jpeg")
        {
            return value.Equals("image/jpeg", StringComparison.OrdinalIgnoreCase)
                || value.Equals("image/jpg", StringComparison.OrdinalIgnoreCase);
        }

        return value.Equals(detected, StringComparison.OrdinalIgnoreCase);
    }
}
