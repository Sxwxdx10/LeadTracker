using System.Net;
using System.Net.Sockets;
using FluentAssertions;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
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

    /// <summary>Sends the digest to a mail server that keeps one message.</summary>
    private static async Task<(bool Sent, MimeMessage? Message)> SendAsync(DailyDigestEmail digest, bool refuse = false)
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var received = ReceiveAsync(listener, refuse);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Email:SmtpHost"] = "127.0.0.1", ["Email:SmtpPort"] = ((IPEndPoint)listener.LocalEndpoint).Port.ToString()
        }).Build();

        var sent = await new EmailService(configuration, NullLogger<EmailService>.Instance).SendDailyDigestEmailAsync(digest);
        return (sent, await received.WaitAsync(TimeSpan.FromSeconds(10)));
    }

    private static async Task<MimeMessage?> ReceiveAsync(TcpListener listener, bool refuse)
    {
        using var client = await listener.AcceptTcpClientAsync();
        using var reader = new StreamReader(client.GetStream());
        await using var writer = new StreamWriter(client.GetStream()) { NewLine = "\r\n", AutoFlush = true };
        MimeMessage? message = null;
        await writer.WriteLineAsync("220 test");
        while (await reader.ReadLineAsync() is { } command && command != "QUIT")
        {
            if (command == "DATA")
            {
                await writer.WriteLineAsync("354 go on");
                using var content = new MemoryStream();
                await using var lines = new StreamWriter(content) { NewLine = "\r\n" };
                while (await reader.ReadLineAsync() is { } line && line != ".")
                {
                    await lines.WriteLineAsync(line.StartsWith('.') ? line[1..] : line);
                }
                await lines.FlushAsync();
                content.Position = 0;
                message = await MimeMessage.LoadAsync(content);
            }
            await writer.WriteLineAsync(refuse && command.StartsWith("MAIL") ? "550 no" : "250 ok");
        }
        if (client.Connected)
        {
            await writer.WriteLineAsync("221 bye");
        }
        return message;
    }
}
