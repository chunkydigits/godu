using System.Security.Claims;
using Godu.Service.Identity;

namespace Godu.Api.Middleware;

public sealed class CurrentUserMiddleware
{
    private readonly RequestDelegate _next;

    public CurrentUserMiddleware(RequestDelegate next)
    {
        _next = next;
    }

    public async Task InvokeAsync(
        HttpContext context,
        ICurrentUser currentUser,
        IUserProvisioningService provisioning)
    {
        if (context.User.Identity?.IsAuthenticated == true && currentUser is CurrentUser mutable)
        {
            var subject = context.User.FindFirstValue("sub")
                ?? context.User.FindFirstValue(ClaimTypes.NameIdentifier);

            if (!string.IsNullOrWhiteSpace(subject))
            {
                var givenName = context.User.FindFirstValue("https://godu.uk/given_name")
                    ?? context.User.FindFirstValue("given_name")
                    ?? context.User.FindFirstValue(ClaimTypes.GivenName);
                var familyName = context.User.FindFirstValue("https://godu.uk/family_name")
                    ?? context.User.FindFirstValue("family_name")
                    ?? context.User.FindFirstValue(ClaimTypes.Surname);
                var name = context.User.FindFirstValue("https://godu.uk/name")
                    ?? context.User.FindFirstValue("name")
                    ?? context.User.FindFirstValue("nickname")
                    ?? context.User.FindFirstValue(ClaimTypes.Name);
                var email = context.User.FindFirstValue("https://godu.uk/email")
                    ?? context.User.FindFirstValue(ClaimTypes.Email)
                    ?? context.User.FindFirstValue("email");
                var displayName = !string.IsNullOrWhiteSpace(givenName)
                    ? string.Join(" ", new[] { givenName, familyName }.Where(value => !string.IsNullOrWhiteSpace(value)))
                    : !string.IsNullOrWhiteSpace(name) ? name : email;

                var userId = await provisioning.EnsureUserAsync(
                    "auth0",
                    subject,
                    displayName,
                    email,
                    context.RequestAborted);

                mutable.IsAuthenticated = true;
                mutable.UserId = userId;
            }
        }

        await _next(context);
    }
}
