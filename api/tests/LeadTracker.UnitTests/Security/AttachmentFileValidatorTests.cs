using System.Text;
using LeadTracker.Infrastructure.Services;
using Xunit;

namespace LeadTracker.UnitTests.Security;

public class AttachmentFileValidatorTests
{
    [Fact]
    public void ValidateAndGetContentType_AcceptsPdfWithMagicBytes()
    {
        var content = Encoding.ASCII.GetBytes("%PDF-1.4 test");
        var contentType = AttachmentFileValidator.ValidateAndGetContentType("report.pdf", "application/pdf", content);
        Assert.Equal("application/pdf", contentType);
    }

    [Fact]
    public void ValidateAndGetContentType_RejectsDisallowedExtension()
    {
        var content = Encoding.ASCII.GetBytes("MZ executable");
        Assert.Throws<ArgumentException>(() =>
            AttachmentFileValidator.ValidateAndGetContentType("malware.exe", "application/octet-stream", content));
    }

    [Fact]
    public void ValidateAndGetContentType_RejectsMismatchedMagicBytes()
    {
        var content = Encoding.ASCII.GetBytes("not-a-pdf");
        Assert.Throws<ArgumentException>(() =>
            AttachmentFileValidator.ValidateAndGetContentType("report.pdf", "application/pdf", content));
    }

    [Fact]
    public void SanitizeFileName_StripsPathSegments()
    {
        var sanitized = AttachmentFileValidator.SanitizeFileName("..\\..\\windows\\notes.txt");
        Assert.DoesNotContain("..", sanitized);
        Assert.DoesNotContain("\\", sanitized);
        Assert.EndsWith("notes.txt", sanitized);
    }

    [Fact]
    public void GetSafeDownloadContentType_DoesNotEchoUnknownTypes()
    {
        var contentType = AttachmentFileValidator.GetSafeDownloadContentType("text/html", "page.html");
        Assert.Equal("application/octet-stream", contentType);
    }
}
