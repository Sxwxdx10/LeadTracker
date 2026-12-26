using System.Net;
using System.Text;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Stands in for the transcription service: gives the answer a test chose, and keeps what it was sent.
/// </summary>
public sealed class FakeTranscription : HttpMessageHandler
{
    public HttpStatusCode StatusCode { get; set; }
    public string Answer { get; set; } = string.Empty;
    public bool IsDown { get; set; }
    public List<(string Url, string? Key, string Body)> Requests { get; } = new();

    public void Clear()
    {
        StatusCode = HttpStatusCode.OK;
        Answer = """{"text":" Call Ada on Thursday. ","segments":[]}""";
        IsDown = false;
        Requests.Clear();
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests.Add((request.RequestUri!.ToString(), request.Headers.Authorization?.ToString(), await request.Content!.ReadAsStringAsync(cancellationToken)));
        return IsDown
            ? throw new HttpRequestException("No route to host")
            : new HttpResponseMessage(StatusCode) { Content = new StringContent(Answer, Encoding.UTF8, "application/json") };
    }
}
