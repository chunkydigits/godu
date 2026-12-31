using Godu.Service.Images;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Godu.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/images")]
public sealed class ImagesController : ControllerBase
{
    private readonly IImageService _images;
    private readonly ILogger<ImagesController> _logger;

    public ImagesController(IImageService images, ILogger<ImagesController> logger)
    {
        _images = images;
        _logger = logger;
    }

    /// <summary>Returns a stored image by id so cards can load it in an img tag.</summary>
    [HttpGet("{imageId}")]
    [ResponseCache(Duration = 31536000, Location = ResponseCacheLocation.Any)]
    public async Task<IActionResult> GetAsync(string imageId, CancellationToken cancellationToken = default)
    {
        try
        {
            var image = await _images.GetAsync(imageId, cancellationToken);
            if (image is null)
            {
                return NotFound();
            }

            return File(image.Content, image.ContentType);
        }
        catch (InvalidOperationException ex)
        {
            return Problem(detail: ex.Message, statusCode: StatusCodes.Status503ServiceUnavailable);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to read image {ImageId}.", imageId);
            return Problem(detail: "Unexpected error.", statusCode: StatusCodes.Status500InternalServerError);
        }
    }
}
