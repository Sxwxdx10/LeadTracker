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

    [Theory]
    [InlineData("Acme Inc..png", "Acme Inc.png")]
    [InlineData("..png", "png")]
    [InlineData("report.pdf", "report.pdf")]
    public void SanitizeFileName_KeepsTheExtension_WithoutRepeatedDots(string name, string expected)
    {
        Assert.Equal(expected, AttachmentFileValidator.SanitizeFileName(name));
    }

    [Fact]
    public void SanitizeFileName_CutsALongName_BeforeItsExtension()
    {
        var sanitized = AttachmentFileValidator.SanitizeFileName(new string('a', 250) + ".png");

        Assert.Equal(new string('a', 196) + ".png", sanitized);
    }

    [Theory]
    [InlineData("")]
    [InlineData("..")]
    public void SanitizeFileName_RefusesANameMadeOfNothing(string name)
    {
        Assert.Throws<ArgumentException>(() => AttachmentFileValidator.SanitizeFileName(name));
    }

    [Fact]
    public void GetSafeDownloadContentType_DoesNotEchoUnknownTypes()
    {
        var contentType = AttachmentFileValidator.GetSafeDownloadContentType("text/html", "page.html");
        Assert.Equal("application/octet-stream", contentType);
    }
}
