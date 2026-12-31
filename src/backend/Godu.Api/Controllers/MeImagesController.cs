using Godu.Service.Images;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Godu.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/me/images")]
public sealed class MeImagesController : ControllerBase
{
    private readonly IImageService _images;
    private readonly ILogger<MeImagesController> _logger;

    public MeImagesController(IImageService images, ILogger<MeImagesController> logger)
    {
        _images = images;
        _logger = logger;
    }

    /// <summary>Uploads a card image for the signed-in user.</summary>
    [HttpPost]
    [RequestSizeLimit(ImageService.MaxBytes + 64 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = ImageService.MaxBytes + 64 * 1024)]
    public async Task<IActionResult> UploadAsync(
        IFormFile? file,
        CancellationToken cancellationToken = default)
    {
        try
        {
            if (file is null)
            {
                return Problem(detail: "Choose an image file to upload.", statusCode: StatusCodes.Status400BadRequest);
            }

            await using var stream = file.OpenReadStream();
            var uploaded = await _images.UploadMineAsync(
                stream,
                file.ContentType,
                file.Length,
                cancellationToken);
            return Ok(uploaded);
        }
        catch (UnauthorizedAccessException ex)
        {
            return Problem(detail: ex.Message, statusCode: StatusCodes.Status401Unauthorized);
        }
        catch (ArgumentException ex)
        {
            return Problem(detail: ex.Message, statusCode: StatusCodes.Status400BadRequest);
        }
        catch (InvalidOperationException ex)
        {
            return Problem(detail: ex.Message, statusCode: StatusCodes.Status503ServiceUnavailable);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to upload image.");
            return Problem(detail: "Unexpected error.", statusCode: StatusCodes.Status500InternalServerError);
        }
    }
}
