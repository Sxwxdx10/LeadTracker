using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace LeadTracker.IntegrationTests.TwoOrganizations;

/// <summary>
/// Attachments from upload to delete, with the files really on disk. What another organization
/// may see of them is checked in <see cref="IsolationCases"/>.
/// </summary>
public class AttachmentLifecycleTests : TwoOrganizationsTest
{
    private const int MaxFileSize = 10 * 1024 * 1024;

    public AttachmentLifecycleTests(TwoOrganizationsFixture fixture) : base(fixture)
    {
    }

    [Fact]
    public async Task UploadedFile_IsDownloadedUnchangedByItsOwnOrganizationOnly()
    {
        // Every byte value, and the largest size allowed.
        var content = Enumerable.Range(0, MaxFileSize).Select(index => (byte)index).ToArray();
        "%PDF-1.7\n"u8.CopyTo(content);

        var id = await UploadAsync("Soumission été.pdf", "application/pdf", content, ("leadId", First.Lead.Id));

        Fixture.AttachmentFiles(First).Should().ContainSingle("the file is in the folder given in the settings");
        using var client = Fixture.CreateClient(First.Member);
        using var download = await client.GetAsync($"/api/attachments/{id}/download");
        download.StatusCode.Should().Be(HttpStatusCode.OK);
        (await download.Content.ReadAsByteArrayAsync()).SequenceEqual(content).Should().BeTrue("the file must come back unchanged");
        download.Content.Headers.ContentType!.MediaType.Should().Be("application/pdf");
        download.Content.Headers.ContentDisposition!.DispositionType.Should().Be("attachment");
        download.Content.Headers.ContentDisposition.FileNameStar.Should().Be("Soumission été.pdf");
        download.Headers.GetValues("X-Content-Type-Options").Should().Equal("nosniff");

        using var other = Fixture.CreateClient(Second.Admin);
        (await other.GetAsync($"/api/attachments/{id}/download")).StatusCode.Should().Be(HttpStatusCode.NotFound);
        using var anonymous = new HttpClient(Fixture.CreateHandler()) { BaseAddress = client.BaseAddress };
        (await anonymous.GetAsync($"/api/attachments/{id}/download")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    public static TheoryData<string, string, string, byte[]> RefusedFiles => new()
    {
        { "a type that is not allowed", "program.exe", "application/octet-stream", "MZ"u8.ToArray() },
        { "a web page", "page.html", "text/html", "<html>"u8.ToArray() },
        { "no extension", "file", "text/plain", "text"u8.ToArray() },
        { "a declared type that does not match the name", "photo.png", "application/pdf", PngBytes },
        { "content that does not match the name", "photo.png", "image/png", "not a picture"u8.ToArray() },
        { "an empty file", "empty.txt", "text/plain", Array.Empty<byte>() }
    };

    [Theory]
    [MemberData(nameof(RefusedFiles))]
    public async Task Upload_OfAWrongFile_IsRefusedAndStoresNothing(string because, string name, string type, byte[] content) =>
        await ExpectRefusedAsync(because, Form(name, type, content));

    [Fact]
    public async Task Upload_OverTenMegabytes_IsRefusedAndStoresNothing() =>
        await ExpectRefusedAsync("the file is one byte too large", Form("big.txt", "text/plain", Encoding.ASCII.GetBytes(new string('a', MaxFileSize + 1))));

    [Fact]
    public async Task Upload_WithATooLongDescription_IsRefusedAndStoresNothing()
    {
        var form = Form("note.txt", "text/plain", "text"u8.ToArray());
        form.Add(new StringContent(new string('a', 501)), "description");

        await ExpectRefusedAsync("the description is too long", form);
    }

    [Fact]
    public async Task DeletingAnAttachment_RemovesOnlyItsFile()
    {
        var kept = await UploadAsync("kept.txt", "text/plain", "kept"u8.ToArray());
        var keptFile = Fixture.AttachmentFiles(First).Should().ContainSingle().Subject;
        var id = await UploadAsync("deleted.txt", "text/plain", "deleted"u8.ToArray());
        Fixture.AttachmentFiles(First).Should().HaveCount(2);

        await DeleteAsync("attachments", id);

        Fixture.AttachmentFiles(First).Should().Equal(keptFile);
        (await StoredIdsAsync()).Should().Contain(kept).And.NotContain(id);
    }

    public static TheoryData<string> Parents => new("lead", "task", "activity", "comment");

    [Theory]
    [MemberData(nameof(Parents))]
    public async Task DeletingARecord_RemovesTheFilesAttachedToItAndBelowIt(string parent)
    {
        // The seeded lead has the task and the activity, and the comment is on all three.
        var (path, id, attachedTo) = parent switch
        {
            "lead" => ("leads", First.Lead.Id, new[] { ("leadId", First.Lead.Id), ("taskId", First.Task.Id), ("activityId", First.Activity.Id), ("commentId", First.Comment.Id) }),
            "task" => ("tasks", First.Task.Id, new[] { ("taskId", First.Task.Id), ("commentId", First.Comment.Id) }),
            "activity" => ("activities", First.Activity.Id, new[] { ("activityId", First.Activity.Id), ("commentId", First.Comment.Id) }),
            _ => ("comments", First.Comment.Id, new[] { ("commentId", First.Comment.Id) })
        };
        var kept = await UploadAsync("kept.txt", "text/plain", "kept"u8.ToArray());
        var keptFile = Fixture.AttachmentFiles(First).Should().ContainSingle().Subject;
        foreach (var link in attachedTo)
        {
            await UploadAsync("deleted.txt", "text/plain", "deleted"u8.ToArray(), link);
        }

        await DeleteAsync(path, id);

        Fixture.AttachmentFiles(First).Should().Equal(keptFile);
        (await StoredIdsAsync()).Should().Equal(kept);
    }

    [Fact]
    public async Task ReplacingTheLogo_RemovesTheOldFile()
    {
        await UploadLogoAsync("logo.png", "image/png");
        await UploadLogoAsync("logo.jpg", "image/jpeg");

        var folder = Path.Combine(Fixture.UploadFolder, "organizations", First.Id.ToString());
        Directory.GetFiles(folder).Select(Path.GetFileName).Should().Equal("logo.jpg");
    }

    private static byte[] PngBytes => new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };

    private static MultipartFormDataContent Form(string name, string type, byte[] content, string field = "file")
    {
        var file = new ByteArrayContent(content);
        file.Headers.ContentType = new MediaTypeHeaderValue(type);
        return new MultipartFormDataContent { { file, field, name } };
    }

    private async Task<Guid> UploadAsync(string name, string type, byte[] content, params (string Name, Guid Id)[] links)
    {
        var form = Form(name, type, content);
        foreach (var link in links)
        {
            form.Add(new StringContent(link.Id.ToString()), link.Name);
        }

        using var client = Fixture.CreateClient(First.Member);
        using var response = await client.PostAsync("/api/attachments", form);
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.Should().Be(HttpStatusCode.Created, body);
        return JsonNode.Parse(body)!["id"]!.GetValue<Guid>();
    }

    private async Task ExpectRefusedAsync(string because, MultipartFormDataContent form)
    {
        using var client = Fixture.CreateClient(First.Member);
        using var response = await client.PostAsync("/api/attachments", form);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest, because);
        Fixture.AttachmentFiles(First).Should().BeEmpty();
        (await StoredIdsAsync()).Should().Equal(First.Attachment.Id);
    }

    private async Task DeleteAsync(string path, Guid id)
    {
        using var client = Fixture.CreateClient(First.Member);
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/{path}/{id}");
        if (path == "leads")
        {
            request.Content = JsonContent.Create(new { confirmedTaskIds = new[] { First.Task.Id }, confirmedTwice = true });
        }

        using var response = await client.SendAsync(request);
        response.StatusCode.Should().Be(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    private async Task UploadLogoAsync(string name, string type)
    {
        using var client = Fixture.CreateClient(First.Admin);
        using var response = await client.PostAsync("/api/organization/logo", Form(name, type, PngBytes, "logo"));
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task<List<Guid>> StoredIdsAsync()
    {
        await using var context = Fixture.CreateUnfilteredContext();
        return await context.Attachments.Where(attachment => attachment.OrganizationId == First.Id)
            .Select(attachment => attachment.Id).ToListAsync();
    }
}
