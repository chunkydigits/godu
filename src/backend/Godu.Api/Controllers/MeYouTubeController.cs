using Godu.Service.YouTube;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Godu.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/me/youtube")]
public sealed class MeYouTubeController : ControllerBase
{
    private readonly IYouTubeMetadataService _youtube;
    private readonly ILogger<MeYouTubeController> _logger;

    public MeYouTubeController(IYouTubeMetadataService youtube, ILogger<MeYouTubeController> logger)
    {
        _youtube = youtube;
        _logger = logger;
    }

    /// <summary>
    /// Public YouTube title, description, channel, duration, and description chapters.
    /// The description fills the Godu, and chapter timings become the editor's first steps.
    /// This does not verify ownership.
    /// </summary>
    [HttpGet("metadata")]
    public async Task<IActionResult> LookupMetadataAsync(
        [FromQuery] string url,
        CancellationToken cancellationToken = default)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(url))
            {
                return Problem(detail: "url is required.", statusCode: StatusCodes.Status400BadRequest);
            }

            var metadata = await _youtube.LookupAsync(url, cancellationToken);
            if (metadata is null)
            {
                return Problem(detail: "YouTube video metadata not found.", statusCode: StatusCodes.Status404NotFound);
            }

            return Ok(metadata);
        }
        catch (ArgumentException ex)
        {
            return Problem(detail: ex.Message, statusCode: StatusCodes.Status400BadRequest);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "YouTube metadata lookup failed.");
            return Problem(detail: "Unexpected error.", statusCode: StatusCodes.Status500InternalServerError);
        }
    }
}
