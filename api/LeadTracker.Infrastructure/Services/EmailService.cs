using System.Globalization;
using System.Net;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;
using Microsoft.AspNetCore.Http;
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
    private readonly IHttpContextAccessor? _httpContextAccessor;
    private readonly string _smtpHost;
    private readonly int _smtpPort;
    private readonly string _smtpUser;
    private readonly string _smtpPassword;
    private readonly string _fromAddress;
    private readonly string _fromName;

    public EmailService(IConfiguration configuration, ILogger<EmailService> logger, IHttpContextAccessor? httpContextAccessor = null)
    {
        _httpContextAccessor = httpContextAccessor;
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

    public Task<bool> SendUserInvitationAsync(UserInvitationEmail invitation) =>
        SendAsync(invitation.ToName, invitation.ToEmail, AccountEmails.Invitation(invitation, IsInEnglish));

    public Task<bool> SendPasswordResetEmailAsync(PasswordResetEmail resetRequest) =>
        SendAsync(resetRequest.ToName, resetRequest.ToEmail, AccountEmails.PasswordReset(resetRequest, IsInEnglish));

    public Task<bool> SendEmailVerificationAsync(EmailVerificationEmail verification) =>
        SendAsync(verification.ToName, verification.ToEmail, AccountEmails.Verification(verification, IsInEnglish));

    /// <summary>
    /// The web app says which language its user chose. These emails answer that user, or go to someone they invite.
    /// French for everyone else, as in the app.
    /// </summary>
    private bool IsInEnglish =>
        _httpContextAccessor?.HttpContext?.Request.Headers.AcceptLanguage.ToString().StartsWith("en", StringComparison.OrdinalIgnoreCase) == true;

    private async Task<bool> SendAsync(string toName, string toEmail, AccountEmail email)
    {
        try
        {
            var message = new MimeMessage();
            message.From.Add(new MailboxAddress(_fromName, _fromAddress));
            message.To.Add(new MailboxAddress(toName, toEmail));
            message.Subject = email.Subject;
            message.Body = new BodyBuilder { HtmlBody = email.Html, TextBody = email.Text }.ToMessageBody();

            using var client = new SmtpClient();
            await client.ConnectAsync(_smtpHost, _smtpPort, SmtpSecurity());
            if (!string.IsNullOrEmpty(_smtpUser))
            {
                await client.AuthenticateAsync(_smtpUser, _smtpPassword);
            }

            await client.SendAsync(message);
            await client.DisconnectAsync(true);

            _logger.LogInformation("Account email sent successfully to {Email}", toEmail);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to send account email to {Email}", toEmail);
            return false;
        }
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
