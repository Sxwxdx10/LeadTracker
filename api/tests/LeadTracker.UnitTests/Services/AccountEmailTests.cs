using FluentAssertions;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure.Services;
using Xunit;

namespace LeadTracker.UnitTests.Services;

/// <summary>
/// The invitation, password and address emails, as a mail server receives them.
/// </summary>
public class AccountEmailTests
{
    private const string Url = "https://app.test/go?email=ada%40example.test&token=a%2Bb";

    private static readonly UserInvitationEmail Invitation = new()
    {
        ToEmail = "ada@example.test", ToName = "Ada", InviterName = "Bob <b>Bold</b>", OrganizationName = "Fish & Co", InvitationUrl = Url, Role = "SalesRep"
    };

    [Theory]
    [InlineData(null, "Invitation à rejoindre Fish & Co sur Relansly", "Bonjour Ada,", "représentant")]
    [InlineData("fr", "Invitation à rejoindre Fish & Co sur Relansly", "Bonjour Ada,", "représentant")]
    [InlineData("en", "Invitation to join Fish & Co on Relansly", "Hello Ada,", "sales representative")]
    public async Task Invitation_IsInTheLanguageOfTheOneWhoInvites(string? language, string subject, string hello, string role)
    {
        var (sent, message) = await TestMailServer.SendAsync(service => service.SendUserInvitationAsync(Invitation), language);

        sent.Should().BeTrue();
        message!.To.Mailboxes.Should().ContainSingle().Which.Address.Should().Be("ada@example.test");
        message.Subject.Should().Be(subject);
        message.TextBody.Should().Contain(hello).And.Contain(role).And.Contain(Url);
        message.HtmlBody.Should().Contain($"lang='{language ?? "fr"}'").And.Contain("href='https://app.test/go?email=ada%40example.test&amp;token=a%2Bb'")
            .And.Contain("Fish &amp; Co").And.Contain("Bob &lt;b&gt;Bold&lt;/b&gt;").And.NotContain("<b>");
    }

    [Theory]
    [InlineData("fr", "Réinitialisez votre mot de passe Relansly", "1 heure")]
    [InlineData("en", "Reset your Relansly password", "1 hour")]
    public async Task PasswordReset_IsInTheLanguageOfTheApp(string language, string subject, string expiry)
    {
        var (_, message) = await TestMailServer.SendAsync(
            service => service.SendPasswordResetEmailAsync(new PasswordResetEmail { ToEmail = "ada@example.test", ToName = "Ada", ResetUrl = Url }), language);

        message!.Subject.Should().Be(subject);
        message.TextBody.Should().Contain(expiry).And.Contain(Url);
    }

    [Theory]
    [InlineData("fr", "Confirmez votre adresse courriel pour Relansly", "24 heures")]
    [InlineData("en", "Confirm your email address for Relansly", "24 hours")]
    public async Task Verification_IsInTheLanguageOfTheApp(string language, string subject, string expiry)
    {
        var (_, message) = await TestMailServer.SendAsync(
            service => service.SendEmailVerificationAsync(new EmailVerificationEmail { ToEmail = "ada@example.test", VerificationUrl = Url }), language);

        message!.Subject.Should().Be(subject);
        message.TextBody.Should().Contain(expiry).And.Contain(Url);
    }

    [Fact]
    public async Task WhenTheMailServerRefusesIt_IsReportedAsNotSent()
    {
        var (sent, _) = await TestMailServer.SendAsync(service => service.SendUserInvitationAsync(Invitation), refuse: true);
        sent.Should().BeFalse();
    }
}
