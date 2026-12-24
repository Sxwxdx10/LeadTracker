using LeadTracker.Core.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace LeadTracker.Api.Filters;

/// <summary>
/// Answers 404 when a service reports that a record is missing or belongs to another organization.
/// </summary>
public class RecordNotFoundFilterAttribute : ExceptionFilterAttribute
{
    public override void OnException(ExceptionContext context)
    {
        if (context.Exception is RecordNotFoundException exception)
        {
            context.HttpContext.RequestServices.GetRequiredService<ILogger<RecordNotFoundFilterAttribute>>()
                .LogWarning(exception, "{RecordType} {RecordId} is missing or belongs to another organization", exception.RecordType, exception.RecordId);
            context.Result = new NotFoundObjectResult(new { message = exception.Message });
            context.ExceptionHandled = true;
        }
    }
}
