using System.Net;
using System.Text;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Stands in for Google: answers every download with the sheet a test gave it, and keeps the addresses asked for.
/// </summary>
public sealed class FakeGoogleSheets : HttpMessageHandler
{
    public HttpStatusCode StatusCode { get; set; }
    public string Sheet { get; set; } = string.Empty;
    public List<string> Requests { get; } = new();

    public void Clear()
    {
        StatusCode = HttpStatusCode.OK;
        Sheet = string.Empty;
        Requests.Clear();
    }

    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests.Add(request.RequestUri!.ToString());
        return Task.FromResult(new HttpResponseMessage(StatusCode) { Content = new StringContent(Sheet, Encoding.UTF8, "text/csv") });
    }
}
