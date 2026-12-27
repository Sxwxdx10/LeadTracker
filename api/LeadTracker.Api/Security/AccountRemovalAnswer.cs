using LeadTracker.Infrastructure.Services;
using Microsoft.AspNetCore.Mvc;

namespace LeadTracker.Api.Security;

public static class AccountRemovalAnswer
{
    /// <summary>
    /// The web app reads the code. A wrong password is not a 401, which would mean that the session has ended.
    /// </summary>
    public static IActionResult From(AccountRemoval removal, HttpResponse response, IHostEnvironment environment)
    {
        switch (removal)
        {
            case AccountRemoval.WrongPassword:
                return new BadRequestObjectResult(new { code = "wrongPassword", message = "The password is wrong" });
            case AccountRemoval.LockedOut:
                return new BadRequestObjectResult(new { code = "lockedOut", message = "Too many wrong passwords. Try again later" });
            case AccountRemoval.HasNoAdmin:
                return new ConflictObjectResult(new { code = "hasNoAdmin", message = "No administrator is left to take over the work" });
            case AccountRemoval.NeedsAnotherAdmin:
                return new ConflictObjectResult(new { code = "needsAnotherAdmin", message = "Give the Admin role to a colleague first" });
            case AccountRemoval.NeedsOrganizationConsent:
                return new ConflictObjectResult(new { code = "deletesOrganization", message = "Nobody else is left: the organization would be deleted too" });
            default:
                RefreshTokenCookie.Clear(response, environment);
                return new NoContentResult();
        }
    }
}
