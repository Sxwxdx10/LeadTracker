using System.Net;
using System.Net.Sockets;
using LeadTracker.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using MimeKit;

namespace LeadTracker.UnitTests.Services;

/// <summary>
/// A mail server that keeps one message.
/// </summary>
internal static class TestMailServer
{
    /// <summary>Sends an email while answering a request in this language, or outside of any request.</summary>
    public static async Task<(bool Sent, MimeMessage? Message)> SendAsync(Func<EmailService, Task<bool>> send, string? language = null, bool refuse = false)
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var received = ReceiveAsync(listener, refuse);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Email:SmtpHost"] = "127.0.0.1", ["Email:SmtpPort"] = ((IPEndPoint)listener.LocalEndpoint).Port.ToString()
        }).Build();

        var request = new HttpContextAccessor();
        if (language != null)
        {
            request.HttpContext = new DefaultHttpContext { Request = { Headers = { AcceptLanguage = language } } };
        }

        var sent = await send(new EmailService(configuration, NullLogger<EmailService>.Instance, request));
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
