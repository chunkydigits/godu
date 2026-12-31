namespace Godu.Model.Responses;

public sealed class ImageUploadResponse
{
    public required string ImageId { get; init; }

    /// <summary>API path the client can load in an <c>img</c> tag, e.g. <c>/api/images/img_…</c>.</summary>
    public required string ImageUrl { get; init; }
}
