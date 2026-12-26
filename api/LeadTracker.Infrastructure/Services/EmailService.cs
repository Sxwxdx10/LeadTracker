using System.Globalization;
using System.Net;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using LeadTracker.Core.Services;

namespace LeadTracker.Infrastructure.Services;

/// <summary>
/// Email service implementation using MailKit
/// </summary>
public class EmailService : IEmailService
{
    private readonly IConfiguration _configuration;
    private readonly ILogger<EmailService> _logger;
    private readonly string _smtpHost;
    private readonly int _smtpPort;
    private readonly string _smtpUser;
    private readonly string _smtpPassword;
    private readonly string _fromAddress;
    private readonly string _fromName;

    public EmailService(IConfiguration configuration, ILogger<EmailService> logger)
    {
        _configuration = configuration;
        _logger = logger;
        
        _smtpHost = _configuration["Email:SmtpHost"] ?? "localhost";
        _smtpPort = _configuration.GetValue<int>("Email:SmtpPort", 1025);
        _smtpUser = _configuration["Email:SmtpUser"] ?? string.Empty;
        _smtpPassword = _configuration["Email:SmtpPassword"] ?? string.Empty;
        _fromAddress = _configuration["Email:FromAddress"] ?? "noreply@leadtracker.local";
        _fromName = _configuration["Email:FromName"] ?? "Relansly";
    }

    private SecureSocketOptions SmtpSecurity()
    {
        var localCatcher = _smtpPort == 1025
            || string.Equals(_smtpHost, "localhost", StringComparison.OrdinalIgnoreCase)
            || string.Equals(_smtpHost, "127.0.0.1", StringComparison.OrdinalIgnoreCase)
            || string.Equals(_smtpHost, "mailhog", StringComparison.OrdinalIgnoreCase);
        if (localCatcher)
        {
            return SecureSocketOptions.None;
        }

        return _smtpPort == 465 ? SecureSocketOptions.SslOnConnect : SecureSocketOptions.StartTls;
    }

    public async Task<bool> SendUserInvitationAsync(UserInvitationEmail invitation)
    {
        try
        {
            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(_fromName, _fromAddress));
            message.To.Add(new MailboxAddress(invitation.ToName, invitation.ToEmail));
            message.Subject = $"Invitation to join {invitation.OrganizationName} on Relansly";

            var bodyBuilder = new BodyBuilder();
            bodyBuilder.HtmlBody = GenerateInvitationEmailHtml(invitation);
            bodyBuilder.TextBody = GenerateInvitationEmailText(invitation);
            
            message.Body = bodyBuilder.ToMessageBody();

            using var client = new SmtpClient();
            await client.ConnectAsync(_smtpHost, _smtpPort, SmtpSecurity());
            
            if (!string.IsNullOrEmpty(_smtpUser))
            {
                await client.AuthenticateAsync(_smtpUser, _smtpPassword);
            }
            
            await client.SendAsync(message);
            await client.DisconnectAsync(true);

            _logger.LogInformation("User invitation email sent successfully to {Email}", invitation.ToEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send user invitation email to {Email}", invitation.ToEmail);
            return false;
        }
    }

    public async Task<bool> SendPasswordResetEmailAsync(PasswordResetEmail resetRequest)
    {
        try
        {
            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(_fromName, _fromAddress));
            message.To.Add(new MailboxAddress(resetRequest.ToName, resetRequest.ToEmail));
            message.Subject = "Reset your Relansly password";

            var bodyBuilder = new BodyBuilder();
            bodyBuilder.HtmlBody = GeneratePasswordResetEmailHtml(resetRequest);
            bodyBuilder.TextBody = GeneratePasswordResetEmailText(resetRequest);
            
            message.Body = bodyBuilder.ToMessageBody();

            using var client = new SmtpClient();
            await client.ConnectAsync(_smtpHost, _smtpPort, SmtpSecurity());
            
            if (!string.IsNullOrEmpty(_smtpUser))
            {
                await client.AuthenticateAsync(_smtpUser, _smtpPassword);
            }
            
            await client.SendAsync(message);
            await client.DisconnectAsync(true);

            _logger.LogInformation("Password reset email sent successfully to {Email}", resetRequest.ToEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send password reset email to {Email}", resetRequest.ToEmail);
            return false;
        }
    }

    public async Task<bool> SendEmailVerificationAsync(EmailVerificationEmail verification)
    {
        try
        {
            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(_fromName, _fromAddress));
            message.To.Add(new MailboxAddress(verification.ToName, verification.ToEmail));
            message.Subject = "Verify your Relansly email address";

            var bodyBuilder = new BodyBuilder();
            bodyBuilder.HtmlBody = GenerateEmailVerificationHtml(verification);
            bodyBuilder.TextBody = GenerateEmailVerificationText(verification);
            
            message.Body = bodyBuilder.ToMessageBody();

            using var client = new SmtpClient();
            await client.ConnectAsync(_smtpHost, _smtpPort, SmtpSecurity());
            
            if (!string.IsNullOrEmpty(_smtpUser))
            {
                await client.AuthenticateAsync(_smtpUser, _smtpPassword);
            }
            
            await client.SendAsync(message);
            await client.DisconnectAsync(true);

            _logger.LogInformation("Email verification sent successfully to {Email}", verification.ToEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send email verification to {Email}", verification.ToEmail);
            return false;
        }
    }

    private string GenerateInvitationEmailHtml(UserInvitationEmail invitation)
    {
        return $@"
<!DOCTYPE html>
<html>
<head>
    <meta charset='utf-8'>
    <title>Invitation to join {invitation.OrganizationName}</title>
    <style>
        body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; }}
        .container {{ max-width: 600px; margin: 0 auto; padding: 20px; }}
        .header {{ background-color: #4F46E5; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }}
        .content {{ background-color: #f9f9f9; padding: 30px; border-radius: 0 0 8px 8px; }}
        .button {{ display: inline-block; background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 20px 0; }}
        .footer {{ text-align: center; margin-top: 30px; color: #666; font-size: 14px; }}
    </style>
</head>
<body>
    <div class='container'>
        <div class='header'>
            <h1>You're invited to join {invitation.OrganizationName}</h1>
        </div>
        <div class='content'>
            <p>Hello {invitation.ToName},</p>
            <p>{invitation.InviterName} has invited you to join <strong>{invitation.OrganizationName}</strong> on Relansly as a <strong>{invitation.Role}</strong>.</p>
            <p>Relansly is a powerful CRM tool that will help you manage your leads and grow your business.</p>
            <p>Click the button below to accept your invitation and get started:</p>
            <p style='text-align: center;'>
                <a href='{invitation.InvitationUrl}' class='button'>Accept Invitation</a>
            </p>
            <p>If the button doesn't work, you can copy and paste this link into your browser:</p>
            <p style='word-break: break-all; background-color: #e9ecef; padding: 10px; border-radius: 4px;'>{invitation.InvitationUrl}</p>
            <p>This invitation will expire in 7 days.</p>
        </div>
        <div class='footer'>
            <p>If you didn't expect this invitation, you can safely ignore this email.</p>
            <p>© {DateTime.UtcNow.Year} Relansly. All rights reserved.</p>
        </div>
    </div>
</body>
</html>";
    }

    private string GenerateInvitationEmailText(UserInvitationEmail invitation)
    {
        return $@"
You're invited to join {invitation.OrganizationName}

Hello {invitation.ToName},

{invitation.InviterName} has invited you to join {invitation.OrganizationName} on Relansly as a {invitation.Role}.

Relansly is a powerful CRM tool that will help you manage your leads and grow your business.

To accept your invitation, click this link:
{invitation.InvitationUrl}

This invitation will expire in 7 days.

If you didn't expect this invitation, you can safely ignore this email.

© {DateTime.UtcNow.Year} Relansly. All rights reserved.";
    }

    private string GeneratePasswordResetEmailHtml(PasswordResetEmail resetRequest)
    {
        return $@"
<!DOCTYPE html>
<html>
<head>
    <meta charset='utf-8'>
    <title>Reset your password</title>
    <style>
        body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; }}
        .container {{ max-width: 600px; margin: 0 auto; padding: 20px; }}
        .header {{ background-color: #4F46E5; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }}
        .content {{ background-color: #f9f9f9; padding: 30px; border-radius: 0 0 8px 8px; }}
        .button {{ display: inline-block; background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 20px 0; }}
        .footer {{ text-align: center; margin-top: 30px; color: #666; font-size: 14px; }}
    </style>
</head>
<body>
    <div class='container'>
        <div class='header'>
            <h1>Reset your password</h1>
        </div>
        <div class='content'>
            <p>Hello {resetRequest.ToName},</p>
            <p>We received a request to reset your password for your Relansly account.</p>
            <p>Click the button below to reset your password:</p>
            <p style='text-align: center;'>
                <a href='{resetRequest.ResetUrl}' class='button'>Reset Password</a>
            </p>
            <p>If the button doesn't work, you can copy and paste this link into your browser:</p>
            <p style='word-break: break-all; background-color: #e9ecef; padding: 10px; border-radius: 4px;'>{resetRequest.ResetUrl}</p>
            <p>This link will expire in 1 hour for security reasons.</p>
            <p>If you didn't request a password reset, you can safely ignore this email.</p>
        </div>
        <div class='footer'>
            <p>© {DateTime.UtcNow.Year} Relansly. All rights reserved.</p>
        </div>
    </div>
</body>
</html>";
    }

    private string GeneratePasswordResetEmailText(PasswordResetEmail resetRequest)
    {
        return $@"
Reset your password

Hello {resetRequest.ToName},

We received a request to reset your password for your Relansly account.

To reset your password, click this link:
{resetRequest.ResetUrl}

This link will expire in 1 hour for security reasons.

If you didn't request a password reset, you can safely ignore this email.

© {DateTime.UtcNow.Year} Relansly. All rights reserved.";
    }

    private string GenerateEmailVerificationHtml(EmailVerificationEmail verification)
    {
        return $@"
<!DOCTYPE html>
<html>
<head>
    <meta charset='utf-8'>
    <title>Verify your email address</title>
    <style>
        body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; }}
        .container {{ max-width: 600px; margin: 0 auto; padding: 20px; }}
        .header {{ background-color: #4F46E5; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }}
        .content {{ background-color: #f9f9f9; padding: 30px; border-radius: 0 0 8px 8px; }}
        .button {{ display: inline-block; background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 20px 0; }}
        .footer {{ text-align: center; margin-top: 30px; color: #666; font-size: 14px; }}
    </style>
</head>
<body>
    <div class='container'>
        <div class='header'>
            <h1>Verify your email address</h1>
        </div>
        <div class='content'>
            <p>Hello {verification.ToName},</p>
            <p>Welcome to Relansly! Please verify your email address to complete your account setup.</p>
            <p>Click the button below to verify your email:</p>
            <p style='text-align: center;'>
                <a href='{verification.VerificationUrl}' class='button'>Verify Email</a>
            </p>
            <p>If the button doesn't work, you can copy and paste this link into your browser:</p>
            <p style='word-break: break-all; background-color: #e9ecef; padding: 10px; border-radius: 4px;'>{verification.VerificationUrl}</p>
            <p>This verification link will expire in 24 hours.</p>
        </div>
        <div class='footer'>
            <p>© {DateTime.UtcNow.Year} Relansly. All rights reserved.</p>
        </div>
    </div>
</body>
</html>";
    }

    private string GenerateEmailVerificationText(EmailVerificationEmail verification)
    {
        return $@"
Verify your email address

Hello {verification.ToName},

Welcome to Relansly! Please verify your email address to complete your account setup.

To verify your email, click this link:
{verification.VerificationUrl}

This verification link will expire in 24 hours.

© {DateTime.UtcNow.Year} Relansly. All rights reserved.";
    }

    public async Task<bool> SendTaskReminderEmailAsync(TaskReminderEmail reminder)
    {
        try
        {
            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(_fromName, _fromAddress));
            message.To.Add(new MailboxAddress(reminder.ToName, reminder.ToEmail));
            message.Subject = $"Rappel: {reminder.TaskTitle} - {reminder.OrganizationName}";

            var bodyBuilder = new BodyBuilder();
            bodyBuilder.HtmlBody = GenerateTaskReminderEmailHtml(reminder);
            bodyBuilder.TextBody = GenerateTaskReminderEmailText(reminder);
            
            message.Body = bodyBuilder.ToMessageBody();

            using var client = new SmtpClient();
            await client.ConnectAsync(_smtpHost, _smtpPort, SmtpSecurity());
            
            if (!string.IsNullOrEmpty(_smtpUser))
            {
                await client.AuthenticateAsync(_smtpUser, _smtpPassword);
            }
            
            await client.SendAsync(message);
            await client.DisconnectAsync(true);

            _logger.LogInformation("Task reminder email sent successfully to {Email}", reminder.ToEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send task reminder email to {Email}", reminder.ToEmail);
            return false;
        }
    }

    private string GenerateTaskReminderEmailHtml(TaskReminderEmail reminder)
    {
        var priorityColor = reminder.TaskPriority switch
        {
            "Urgent" => "#EF4444",
            "High" => "#F97316",
            "Medium" => "#F59E0B",
            _ => "#10B981"
        };

        var leadInfo = !string.IsNullOrEmpty(reminder.LeadTitle) 
            ? $"<p><strong>Lead:</strong> {reminder.LeadTitle}</p>" 
            : "";

        return $@"
<!DOCTYPE html>
<html>
<head>
    <meta charset='utf-8'>
    <title>Rappel de tâche</title>
    <style>
        body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; }}
        .container {{ max-width: 600px; margin: 0 auto; padding: 20px; }}
        .header {{ background-color: #4F46E5; color: white; padding: 20px; text-align: center; border-radius: 8px 8px 0 0; }}
        .content {{ background-color: #f9f9f9; padding: 30px; border-radius: 0 0 8px 8px; }}
        .task-card {{ background-color: white; padding: 20px; border-left: 4px solid {priorityColor}; border-radius: 6px; margin: 20px 0; }}
        .priority-badge {{ display: inline-block; background-color: {priorityColor}; color: white; padding: 4px 12px; border-radius: 4px; font-size: 12px; font-weight: bold; }}
        .type-badge {{ display: inline-block; background-color: #6B7280; color: white; padding: 4px 12px; border-radius: 4px; font-size: 12px; margin-left: 8px; }}
        .button {{ display: inline-block; background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 20px 0; }}
        .footer {{ text-align: center; margin-top: 30px; color: #666; font-size: 14px; }}
        .due-date {{ font-size: 18px; font-weight: bold; color: #4F46E5; }}
    </style>
</head>
<body>
    <div class='container'>
        <div class='header'>
            <h1>🔔 Rappel de tâche</h1>
        </div>
        <div class='content'>
            <p>Bonjour {reminder.ToName},</p>
            <p>Ceci est un rappel pour votre tâche à venir :</p>
            
            <div class='task-card'>
                <h2>{reminder.TaskTitle}</h2>
                <div style='margin: 10px 0;'>
                    <span class='priority-badge'>{reminder.TaskPriority}</span>
                    <span class='type-badge'>{reminder.TaskType}</span>
                </div>
                
                <p><strong>Échéance:</strong> <span class='due-date'>{reminder.TaskDueDate:dd/MM/yyyy à HH:mm}</span></p>
                
                {leadInfo}
                
                {(string.IsNullOrEmpty(reminder.TaskDescription) ? "" : $"<p><strong>Description:</strong></p><p>{reminder.TaskDescription}</p>")}
            </div>
            
            <p style='text-align: center;'>
                <a href='{reminder.TaskUrl}' class='button'>Voir la tâche</a>
            </p>
            
            <p style='color: #666; font-size: 14px;'>Assurez-vous de compléter cette tâche avant l'échéance pour rester organisé et productif.</p>
        </div>
        <div class='footer'>
            <p>Vous recevez cet email car vous êtes assigné à cette tâche dans {reminder.OrganizationName}.</p>
            <p>© {DateTime.UtcNow.Year} Relansly. Tous droits réservés.</p>
        </div>
    </div>
</body>
</html>";
    }

    private string GenerateTaskReminderEmailText(TaskReminderEmail reminder)
    {
        var leadInfo = !string.IsNullOrEmpty(reminder.LeadTitle) 
            ? $"\nLead: {reminder.LeadTitle}" 
            : "";

        var description = !string.IsNullOrEmpty(reminder.TaskDescription) 
            ? $"\n\nDescription:\n{reminder.TaskDescription}" 
            : "";

        return $@"
Rappel de tâche

Bonjour {reminder.ToName},

Ceci est un rappel pour votre tâche à venir :

{reminder.TaskTitle}

Priorité: {reminder.TaskPriority}
Type: {reminder.TaskType}
Échéance: {reminder.TaskDueDate:dd/MM/yyyy à HH:mm}{leadInfo}{description}

Pour voir les détails complets de la tâche, visitez:
{reminder.TaskUrl}

Assurez-vous de compléter cette tâche avant l'échéance pour rester organisé et productif.

---
Vous recevez cet email car vous êtes assigné à cette tâche dans {reminder.OrganizationName}.

© {DateTime.UtcNow.Year} Relansly. Tous droits réservés.";
    }

    public async Task<bool> SendDailyDigestEmailAsync(DailyDigestEmail digest)
    {
        try
        {
            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(_fromName, _fromAddress));
            message.To.Add(new MailboxAddress(digest.ToName, digest.ToEmail));
            message.Subject = $"Vos tâches du {digest.Day.ToString("d MMMM", French)} - {digest.OrganizationName}";
            message.Body = new BodyBuilder
            {
                HtmlBody = GenerateDailyDigestEmailHtml(digest),
                TextBody = GenerateDailyDigestEmailText(digest)
            }.ToMessageBody();

            using var client = new SmtpClient();
            await client.ConnectAsync(_smtpHost, _smtpPort, SmtpSecurity());
            if (!string.IsNullOrEmpty(_smtpUser))
            {
                await client.AuthenticateAsync(_smtpUser, _smtpPassword);
            }

            await client.SendAsync(message);
            await client.DisconnectAsync(true);

            _logger.LogInformation("Daily digest email sent successfully to {Email}", digest.ToEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send daily digest email to {Email}", digest.ToEmail);
            return false;
        }
    }

    private static readonly CultureInfo French = CultureInfo.GetCultureInfo("fr-CA");

    /// <summary>A task with no time is stored at the last minute of its day.</summary>
    private static string TimeOf(DailyDigestTask task) =>
        task.DueDate is { Hour: 23, Minute: 59 } ? "Dans la journée" : task.DueDate.ToString("HH:mm", CultureInfo.InvariantCulture);

    private static string PriorityOf(DailyDigestTask task) => task.Priority switch
    {
        "Urgent" => "Urgente",
        "High" => "Haute",
        "Low" => "Basse",
        _ => "Moyenne"
    };

    private static string GenerateDailyDigestEmailHtml(DailyDigestEmail digest)
    {
        static string Encode(string text) => WebUtility.HtmlEncode(text);

        var tasks = string.Concat(digest.Tasks.Select(task => $@"
                <tr>
                    <td style='padding: 12px 8px; border-bottom: 1px solid #E5E7EB; white-space: nowrap;'>{TimeOf(task)}</td>
                    <td style='padding: 12px 8px; border-bottom: 1px solid #E5E7EB;'><strong>{Encode(task.Title)}</strong>{(task.LeadTitle == null ? "" : $"<br>{Encode(task.LeadTitle)}")}</td>
                    <td style='padding: 12px 8px; border-bottom: 1px solid #E5E7EB;'>{PriorityOf(task)}</td>
                </tr>"));

        return $@"
<!DOCTYPE html>
<html lang='fr'>
<head>
    <meta charset='utf-8'>
    <title>Vos tâches du jour</title>
</head>
<body style='font-family: Arial, sans-serif; line-height: 1.6; color: #333;'>
    <div style='max-width: 600px; margin: 0 auto; padding: 20px;'>
        <h1 style='font-size: 22px;'>Vos tâches du {digest.Day.ToString("dddd d MMMM", French)}</h1>
        <p>Bonjour {Encode(digest.ToName)}, vous avez {CountOf(digest)} à faire aujourd'hui.</p>
        <table style='width: 100%; border-collapse: collapse; text-align: left;'>
            <tbody>{tasks}
            </tbody>
        </table>
        <p style='text-align: center;'>
            <a href='{Encode(digest.TasksUrl)}' style='display: inline-block; background-color: #047857; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 20px 0;'>Voir ma journée</a>
        </p>
        <p style='color: #666; font-size: 14px;'>Vous recevez cet email car des tâches vous sont assignées dans {Encode(digest.OrganizationName)}.</p>
    </div>
</body>
</html>";
    }

    private static string GenerateDailyDigestEmailText(DailyDigestEmail digest)
    {
        var tasks = string.Join("\n", digest.Tasks.Select(task =>
            $"- {TimeOf(task)} : {task.Title}{(task.LeadTitle == null ? "" : $" ({task.LeadTitle})")}, priorité {PriorityOf(task).ToLowerInvariant()}"));

        return $@"Vos tâches du {digest.Day.ToString("dddd d MMMM", French)}

Bonjour {digest.ToName}, vous avez {CountOf(digest)} à faire aujourd'hui.

{tasks}

Voir ma journée : {digest.TasksUrl}

---
Vous recevez cet email car des tâches vous sont assignées dans {digest.OrganizationName}.";
    }

    private static string CountOf(DailyDigestEmail digest) => digest.Tasks.Count == 1 ? "1 tâche" : $"{digest.Tasks.Count} tâches";
}
