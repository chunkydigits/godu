namespace Godu.Repository.Images;

public sealed class ImageBlob
{
    public required Stream Content { get; init; }

    public required string ContentType { get; init; }
}
