using FluentAssertions;
using Godu.Repository.Images;
using Godu.Service.Identity;
using Godu.Service.Images;
using Moq;

namespace Godu.Service.Tests.Images;

public sealed class ImageServiceTests
{
    private static readonly byte[] Jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10];
    private static readonly byte[] Png =
    [
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00,
    ];

    [Fact]
    public async Task UploadMineAsync_WhenJpeg_ThenStoresAndReturnsImageId()
    {
        var blobs = new Mock<IImageBlobRepository>();
        blobs
            .Setup(b => b.UploadAsync(It.IsAny<string>(), It.IsAny<Stream>(), "image/jpeg", It.IsAny<CancellationToken>()))
            .Returns(Task.CompletedTask);
        var service = CreateService(blobs.Object, authenticated: true);

        await using var stream = new MemoryStream(Jpeg);
        var result = await service.UploadMineAsync(stream, "image/jpeg", Jpeg.Length);

        result.ImageId.Should().StartWith("img_");
        result.ImageUrl.Should().Be($"/api/images/{result.ImageId}");
        blobs.Verify(
            b => b.UploadAsync(result.ImageId, It.IsAny<Stream>(), "image/jpeg", It.IsAny<CancellationToken>()),
            Times.Once);
    }

    [Fact]
    public async Task UploadMineAsync_WhenNotSignedIn_ThenRejects()
    {
        var service = CreateService(Mock.Of<IImageBlobRepository>(), authenticated: false);
        await using var stream = new MemoryStream(Jpeg);

        var act = () => service.UploadMineAsync(stream, "image/jpeg", Jpeg.Length);

        await act.Should().ThrowAsync<UnauthorizedAccessException>();
    }

    [Fact]
    public async Task UploadMineAsync_WhenBytesAreNotAnImage_ThenRejects()
    {
        var service = CreateService(Mock.Of<IImageBlobRepository>(), authenticated: true);
        await using var stream = new MemoryStream("not-an-image"u8.ToArray());

        var act = () => service.UploadMineAsync(stream, "image/jpeg", 12);

        await act.Should().ThrowAsync<ArgumentException>().WithMessage("*JPEG, PNG, or WebP*");
    }

    [Fact]
    public async Task UploadMineAsync_WhenLargerThanFiveMegabytes_ThenRejects()
    {
        var service = CreateService(Mock.Of<IImageBlobRepository>(), authenticated: true);
        await using var stream = new MemoryStream(Jpeg);

        var act = () => service.UploadMineAsync(stream, "image/jpeg", ImageService.MaxBytes + 1);

        await act.Should().ThrowAsync<ArgumentException>().WithMessage("*5 MB*");
    }

    [Fact]
    public async Task GetAsync_WhenImageIdIsInvalid_ThenReturnsNull()
    {
        var blobs = new Mock<IImageBlobRepository>(MockBehavior.Strict);
        var service = CreateService(blobs.Object, authenticated: false);

        var result = await service.GetAsync("../secret");

        result.Should().BeNull();
    }

    [Fact]
    public void DetectContentType_WhenPng_ThenRecognisesPng()
    {
        ImageService.DetectContentType(Png).Should().Be("image/png");
    }

    private static ImageService CreateService(IImageBlobRepository blobs, bool authenticated) =>
        new(
            blobs,
            new CurrentUser
            {
                IsAuthenticated = authenticated,
                UserId = authenticated ? "usr_1" : null,
            });
}
