using System.Net;
using LeadTracker.Core.Services;

namespace LeadTracker.Infrastructure.Services;

public sealed record AccountEmail(string Subject, string Html, string Text);

/// <summary>
/// The emails about an account, in French or in English: invitation, password and address.
/// </summary>
public static class AccountEmails
{
    public static AccountEmail Invitation(UserInvitationEmail email, bool isInEnglish) => isInEnglish
        ? Create(isInEnglish, email.ToName, email.InvitationUrl,
            subject: $"Invitation to join {email.OrganizationName} on Relansly",
            intro: $"{email.InviterName} invites you to join {email.OrganizationName} on Relansly, as {RoleOf(email.Role, isInEnglish)}.",
            button: "Accept the invitation",
            outro: "This invitation expires in 7 days. If you were not expecting it, you can ignore this email.")
        : Create(isInEnglish, email.ToName, email.InvitationUrl,
            subject: $"Invitation à rejoindre {email.OrganizationName} sur Relansly",
            intro: $"{email.InviterName} vous invite à rejoindre {email.OrganizationName} sur Relansly. Votre rôle : {RoleOf(email.Role, isInEnglish)}.",
            button: "Accepter l'invitation",
            outro: "Cette invitation expire dans 7 jours. Si vous ne l'attendiez pas, ignorez ce courriel.");

    public static AccountEmail PasswordReset(PasswordResetEmail email, bool isInEnglish) => isInEnglish
        ? Create(isInEnglish, email.ToName, email.ResetUrl,
            subject: "Reset your Relansly password",
            intro: "You asked to reset the password of your Relansly account.",
            button: "Choose a new password",
            outro: "This link expires in 1 hour. If you did not ask for it, ignore this email: your password stays the same.")
        : Create(isInEnglish, email.ToName, email.ResetUrl,
            subject: "Réinitialisez votre mot de passe Relansly",
            intro: "Vous avez demandé à réinitialiser le mot de passe de votre compte Relansly.",
            button: "Choisir un nouveau mot de passe",
            outro: "Ce lien expire dans 1 heure. Si vous n'avez rien demandé, ignorez ce courriel : votre mot de passe reste le même.");

    public static AccountEmail Verification(EmailVerificationEmail email, bool isInEnglish) => isInEnglish
        ? Create(isInEnglish, email.ToName, email.VerificationUrl,
            subject: "Confirm your email address for Relansly",
            intro: "Welcome to Relansly! Confirm your email address to finish creating your account.",
            button: "Confirm my address",
            outro: "This link expires in 24 hours.")
        : Create(isInEnglish, email.ToName, email.VerificationUrl,
            subject: "Confirmez votre adresse courriel pour Relansly",
            intro: "Bienvenue sur Relansly ! Confirmez votre adresse courriel pour terminer la création de votre compte.",
            button: "Confirmer mon adresse",
            outro: "Ce lien expire dans 24 heures.");

    private static string RoleOf(string role, bool isInEnglish) => role switch
    {
        "Admin" => isInEnglish ? "administrator" : "administrateur",
        "Manager" => isInEnglish ? "manager" : "gestionnaire",
        "SalesRep" => isInEnglish ? "sales representative" : "représentant",
        _ => isInEnglish ? "user" : "utilisateur"
    };

    private static AccountEmail Create(bool isInEnglish, string toName, string url, string subject, string intro, string button, string outro)
    {
        static string Encode(string text) => WebUtility.HtmlEncode(text);

        var hello = $"{(isInEnglish ? "Hello" : "Bonjour")} {toName}".TrimEnd() + ",";
        var copyLink = isInEnglish
            ? "If the button does not work, copy this link into your browser:"
            : "Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :";

        return new AccountEmail(subject, $@"
<!DOCTYPE html>
<html lang='{(isInEnglish ? "en" : "fr")}'>
<head>
    <meta charset='utf-8'>
    <title>{Encode(subject)}</title>
</head>
<body style='font-family: Arial, sans-serif; line-height: 1.6; color: #333;'>
    <div style='max-width: 600px; margin: 0 auto; padding: 20px;'>
        <h1 style='font-size: 22px;'>{Encode(subject)}</h1>
        <p>{Encode(hello)}</p>
        <p>{Encode(intro)}</p>
        <p style='text-align: center;'>
            <a href='{Encode(url)}' style='display: inline-block; background-color: #047857; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 20px 0;'>{Encode(button)}</a>
        </p>
        <p style='color: #666; font-size: 14px;'>{copyLink}<br><span style='word-break: break-all;'>{Encode(url)}</span></p>
        <p style='color: #666; font-size: 14px;'>{Encode(outro)}</p>
    </div>
</body>
</html>", $@"{hello}

{intro}

{button}{(isInEnglish ? "" : " ")}:
{url}

{outro}

Relansly");
    }
}
