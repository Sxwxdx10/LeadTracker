using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using LeadTracker.Core.Services;
using Microsoft.Extensions.Configuration;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Sends a voice note to a service with the OpenAI transcription API, OVHcloud AI Endpoints by default. The service gets
/// the audio only: not who recorded it, their organization, or the name of the file.
/// </summary>
public class TranscriptionService : ITranscriptionService
{
    /// <summary>Above both limits, Whisper itself takes a segment for silence. It invents sentences there.</summary>
    private const double SilenceProbability = 0.6;
    private const double UnsureLogProbability = -1;

    private readonly HttpClient _http;
    private readonly string? _apiKey;
    private readonly string? _baseUrl;
    private readonly string _model;

    public TranscriptionService(HttpClient http, IConfiguration configuration)
    {
        _http = http;
        _apiKey = configuration["Transcription:ApiKey"];
        _baseUrl = configuration["Transcription:BaseUrl"];
        _model = configuration["Transcription:Model"] ?? string.Empty;
    }

    public async Task<string> TranscribeAsync(byte[] audio, string fileName, string? contentType, CancellationToken cancellationToken = default)
    {
        var type = AttachmentFileValidator.ValidateAndGetContentType(fileName, contentType, audio);
        if (!type.StartsWith("audio/", StringComparison.Ordinal))
        {
            throw new ArgumentException("The file is not an audio file");
        }

        if (string.IsNullOrWhiteSpace(_apiKey) || !Uri.TryCreate(_baseUrl, UriKind.Absolute, out var baseUrl) || baseUrl.Scheme != Uri.UriSchemeHttps)
        {
            throw new TranscriptionException("Transcription:ApiKey or an https Transcription:BaseUrl is missing");
        }

        var file = new ByteArrayContent(audio);
        file.Headers.ContentType = new MediaTypeHeaderValue(type);
        using var form = new MultipartFormDataContent
        {
            { file, "file", "note" + Path.GetExtension(fileName).ToLowerInvariant() },
            { new StringContent(_model), "model" },
            { new StringContent("verbose_json"), "response_format" },
            { new StringContent("0"), "temperature" }
        };
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl.ToString().TrimEnd('/')}/audio/transcriptions") { Content = form };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _apiKey);

        try
        {
            using var response = await _http.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                throw new TranscriptionException($"The transcription service answered {(int)response.StatusCode}");
            }

            var transcript = await response.Content.ReadFromJsonAsync<Transcript>(cancellationToken);
            if (transcript?.Text == null)
            {
                throw new TranscriptionException("The transcription service answered without a text");
            }

            return ReadText(transcript);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException
            || (ex is OperationCanceledException && !cancellationToken.IsCancellationRequested))
        {
            throw new TranscriptionException("The transcription service did not give a usable answer", ex);
        }
    }

    private static string ReadText(Transcript transcript)
    {
        if (transcript.Segments is not { Count: > 0 } segments || !segments.Any(IsSilence))
        {
            return transcript.Text!.Trim();
        }

        return string.Join(' ', segments.Where(segment => !IsSilence(segment)).Select(segment => segment.Text?.Trim()).Where(text => !string.IsNullOrEmpty(text)));
    }

    private static bool IsSilence(Segment segment) =>
        segment.NoSpeechProbability > SilenceProbability && segment.LogProbability < UnsureLogProbability;

    private sealed record Transcript(
        [property: JsonPropertyName("text")] string? Text,
        [property: JsonPropertyName("segments")] List<Segment>? Segments);

    private sealed record Segment(
        [property: JsonPropertyName("text")] string? Text,
        [property: JsonPropertyName("no_speech_prob")] double? NoSpeechProbability,
        [property: JsonPropertyName("avg_logprob")] double? LogProbability);
}
