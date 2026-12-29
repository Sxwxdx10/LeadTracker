using FluentAssertions;
using LeadTracker.Core.Services;
using MimeKit;
using Xunit;

namespace LeadTracker.UnitTests.Services;

/// <summary>
/// The digest as a mail server receives it.
/// </summary>
public class DailyDigestEmailTests
{
    [Fact]
    public async Task Digest_ListsTheTasksInFrench_AndShowsNamesAsText()
    {
        var digest = new DailyDigestEmail
        {
            ToEmail = "ada@example.test", ToName = "Ada <b>Bold</b>", OrganizationName = "Fish & Co", Day = new DateTime(2027, 3, 1), TasksUrl = "https://app.test/my-day",
            Tasks =
            {
                new DailyDigestTask { Title = "Call <img src=x>", DueDate = new DateTime(2027, 3, 1, 9, 30, 0), Priority = "High", LeadTitle = "Lead <i>One</i>" },
                new DailyDigestTask { Title = "Write", DueDate = new DateTime(2027, 3, 1, 23, 59, 59, 999), Priority = "Medium" }
            }
        };

        var (sent, message) = await SendAsync(digest);

        sent.Should().BeTrue();
        message!.To.Mailboxes.Should().ContainSingle().Which.Address.Should().Be("ada@example.test");
        message.Subject.Should().Be("Vos tâches du 1 mars - Fish & Co");
        message.TextBody.Replace("\r", "").Should().Contain("lundi 1 mars").And.Contain("2 tâches")
            .And.Contain("- 09:30 : Call <img src=x> (Lead <i>One</i>), priorité haute\n- Dans la journée : Write, priorité moyenne")
            .And.Contain("https://app.test/my-day");
        message.HtmlBody.Should().Contain("Call &lt;img src=x&gt;").And.Contain("Lead &lt;i&gt;One&lt;/i&gt;").And.Contain("Ada &lt;b&gt;Bold&lt;/b&gt;").And.Contain("Fish &amp; Co")
            .And.Contain("href='https://app.test/my-day'").And.NotContain("<img").And.NotContain("<i>").And.NotContain("<b>");
    }

    [Fact]
    public async Task Digest_WhenTheMailServerRefusesIt_IsReportedAsNotSent()
    {
        var (sent, _) = await SendAsync(new DailyDigestEmail { ToEmail = "ada@example.test" }, refuse: true);
        sent.Should().BeFalse();
    }

    private static Task<(bool Sent, MimeMessage? Message)> SendAsync(DailyDigestEmail digest, bool refuse = false) =>
        TestMailServer.SendAsync(service => service.SendDailyDigestEmailAsync(digest), refuse: refuse);
}
