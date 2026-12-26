using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// A voice note becomes a text to review, and nothing is stored before that review.
/// </summary>
public class VoiceNoteTests : TwoOrganizationsTest
{
    private static readonly byte[] Webm = [0x1A, 0x45, 0xDF, 0xA3, 1, 2, 3];

    public VoiceNoteTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task VoiceNote_BecomesText_AndIsNotStored()
    {
        var before = await CountAttachmentsAsync();
        var filesBefore = Fixture.AttachmentFiles(First);

        var answer = await SendAsync(Webm, "Ada Lovelace.webm");

        answer.StatusCode.Should().Be(HttpStatusCode.OK, await answer.Content.ReadAsStringAsync());
        (await answer.Content.ReadFromJsonAsync<JsonObject>())!["text"]!.GetValue<string>().Should().Be("Call Ada on Thursday.");
        Fixture.AttachmentFiles(First).Should().Equal(filesBefore);
        (await CountAttachmentsAsync()).Should().Be(before);
    }

    [Fact]
    public async Task Service_GetsTheAudioAndTheKey_ButNobodysName()
    {
        await SendAsync(Webm, "Ada Lovelace.webm");

        var (url, key, body) = Fixture.Transcription.Requests.Should().ContainSingle().Subject;
        url.Should().StartWith("https://").And.EndWith("/audio/transcriptions");
        key.Should().Be("Bearer test-key");
        body.Should().Contain("note.webm").And.Contain("whisper-large-v3-turbo").And.Contain("audio/webm");
        body.Should().NotContain("Ada").And.NotContain(First.Id.ToString()).And.NotContain(First.Member.BusinessUser.Email);
    }

    [Theory]
    [InlineData("note.m4a", "audio/x-m4a", "0000ftypM4A ")]
    [InlineData("note.ogg", "audio/ogg; codecs=opus", "OggS")]
    [InlineData("note.webm", "video/webm", "\u001AE\u00DF\u00A3")]
    [InlineData("note.mp3", "audio/mpeg", "ID3")]
    [InlineData("note.wav", "audio/wav", "RIFF0000WAVE")]
    public async Task UsualAudioFiles_AreAccepted(string name, string type, string start)
    {
        (await SendAsync(Encoding.Latin1.GetBytes(start), name, type)).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("note.txt", "text/plain", "hello")]
    [InlineData("note.webm", "audio/webm", "hello")]
    [InlineData("note.exe", "audio/webm", "MZ")]
    [InlineData("note.webm", "audio/webm", "")]
    public async Task OtherFiles_AreRefused_BeforeTheyLeaveTheServer(string name, string type, string content)
    {
        (await SendAsync(Encoding.ASCII.GetBytes(content), name, type)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        Fixture.Transcription.Requests.Should().BeEmpty();
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, "{}", false)]
    [InlineData(HttpStatusCode.TooManyRequests, "{}", false)]
    [InlineData(HttpStatusCode.OK, "<html>", false)]
    [InlineData(HttpStatusCode.OK, "{}", false)]
    [InlineData(HttpStatusCode.OK, "", true)]
    public async Task ServiceThatFails_IsReportedAsUnavailable(HttpStatusCode status, string body, bool isDown)
    {
        Fixture.Transcription.StatusCode = status;
        Fixture.Transcription.Answer = body;
        Fixture.Transcription.IsDown = isDown;

        var answer = await SendAsync(Webm, "note.webm");

        answer.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        (await answer.Content.ReadAsStringAsync()).Should().NotContain("test-key");
    }

    [Fact]
    public async Task SentencesInventedDuringASilence_AreLeftOut()
    {
        Fixture.Transcription.Answer = """
            {"text":"Call Ada. Thank you for watching!","segments":[
              {"text":" Call Ada.","no_speech_prob":0.7,"avg_logprob":-0.2},
              {"text":" Thank you for watching!","no_speech_prob":0.9,"avg_logprob":-1.4}]}
            """;

        var answer = await SendAsync(Webm, "note.webm");

        (await answer.Content.ReadFromJsonAsync<JsonObject>())!["text"]!.GetValue<string>().Should().Be("Call Ada.");
    }

    [Fact]
    public async Task OnlyMembers_CanUseIt()
    {
        using var form = Form(Webm, "note.webm", "audio/webm");

        (await Fixture.CreateAnonymousClient().PostAsync("/api/leads/capture/transcript", form)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        Fixture.Transcription.Requests.Should().BeEmpty();
    }

    [Fact]
    public async Task KeptRecording_IsOnlyForItsOrganization()
    {
        using var form = Form(Webm, "note.webm", "audio/webm");
        form.Add(new StringContent(First.Lead.Id.ToString()), "leadId");
        var stored = await Fixture.CreateClient(First.Member).PostAsync("/api/attachments", form);
        stored.StatusCode.Should().Be(HttpStatusCode.Created, await stored.Content.ReadAsStringAsync());
        var url = $"/api/attachments/{(await stored.Content.ReadFromJsonAsync<JsonObject>())!["id"]}/download";

        var own = await Fixture.CreateClient(First.Member).GetAsync(url);
        own.Content.Headers.ContentType!.MediaType.Should().Be("audio/webm");
        (await own.Content.ReadAsByteArrayAsync()).Should().Equal(Webm);
        (await Fixture.CreateClient(Second.Admin).GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    private async Task<int> CountAttachmentsAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Attachments.CountAsync(attachment => attachment.OrganizationId == First.Id);
    }

    private Task<HttpResponseMessage> SendAsync(byte[] audio, string name, string type = "audio/webm;codecs=opus") =>
        Fixture.CreateClient(First.Member).PostAsync("/api/leads/capture/transcript", Form(audio, name, type));

    private static MultipartFormDataContent Form(byte[] audio, string name, string type)
    {
        var file = new ByteArrayContent(audio);
        file.Headers.ContentType = MediaTypeHeaderValue.Parse(type);
        return new MultipartFormDataContent { { file, "file", name } };
    }
}
