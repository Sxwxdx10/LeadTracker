using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using LeadTracker.Core.Entities;
using LeadTracker.Core.Services;

namespace LeadTracker.Infrastructure;

public class LeadTrackerDbContext : IdentityDbContext<ApplicationUser, IdentityRole<Guid>, Guid>
{
    private readonly ITenantFilterService? _tenantFilterService;
    private readonly bool _disableTenantFiltering;

    internal bool IsTenantFilteringDisabled => _disableTenantFiltering;

    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
    {
        optionsBuilder.ReplaceService<IModelCacheKeyFactory, LeadTrackerModelCacheKeyFactory>();
        base.OnConfiguring(optionsBuilder);
    }

    public LeadTrackerDbContext(DbContextOptions<LeadTrackerDbContext> options) : base(options)
    {
        _disableTenantFiltering = false;
    }

    public LeadTrackerDbContext(DbContextOptions<LeadTrackerDbContext> options, ITenantFilterService tenantFilterService) : base(options)
    {
        _tenantFilterService = tenantFilterService;
        _disableTenantFiltering = false;
    }

    // Constructor for testing scenarios where tenant filtering should be disabled
    public LeadTrackerDbContext(DbContextOptions<LeadTrackerDbContext> options, bool disableTenantFiltering) : base(options)
    {
        _disableTenantFiltering = disableTenantFiltering;
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        DateClosedLeads();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        DateClosedLeads();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    /// <summary>The board, the forms, the import and the assistants all change the status, so its date is kept here.</summary>
    private void DateClosedLeads()
    {
        foreach (var entry in ChangeTracker.Entries<Lead>())
        {
            var lead = entry.Entity;
            if (entry.State == EntityState.Added)
            {
                lead.ClosedAt = lead.IsClosed ? lead.ClosedAt ?? lead.CreatedAt : null;
            }
            else if (entry.State == EntityState.Modified && entry.Property(l => l.Status) is var status && status.OriginalValue != status.CurrentValue)
            {
                lead.ClosedAt = lead.IsClosed ? DateTime.UtcNow : null;
            }
        }
    }

    // Domain entities
    public DbSet<Organization> Organizations { get; set; }
    public DbSet<User> BusinessUsers { get; set; } // Renamed to avoid conflict with Identity Users
    public DbSet<Lead> Leads { get; set; }
    public DbSet<Stage> Stages { get; set; }
    public DbSet<Core.Entities.Task> Tasks { get; set; }
    public DbSet<Notification> Notifications { get; set; }
    public DbSet<UserInvitation> UserInvitations { get; set; }
    public DbSet<SavedSearchFilter> SavedSearchFilters { get; set; }
    public DbSet<Activity> Activities { get; set; }
    public DbSet<Comment> Comments { get; set; }
    public DbSet<Attachment> Attachments { get; set; }
    public DbSet<ImportHistory> ImportHistories { get; set; }
    public DbSet<RefreshToken> RefreshTokens { get; set; }
    public DbSet<AccessKey> AccessKeys { get; set; }

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        // Configure Identity table names
        builder.Entity<ApplicationUser>().ToTable("Users");
        builder.Entity<IdentityRole<Guid>>().ToTable("Roles");
        builder.Entity<IdentityUserRole<Guid>>().ToTable("UserRoles");
        builder.Entity<IdentityUserClaim<Guid>>().ToTable("UserClaims");
        builder.Entity<IdentityUserLogin<Guid>>().ToTable("UserLogins");
        builder.Entity<IdentityRoleClaim<Guid>>().ToTable("RoleClaims");
        builder.Entity<IdentityUserToken<Guid>>().ToTable("UserTokens");

        // Configure ApplicationUser
        builder.Entity<ApplicationUser>(entity =>
        {
            entity.Property(e => e.FirstName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.LastName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.JobTitle).HasMaxLength(100);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.DomainUser)
                  .WithOne()
                  .HasForeignKey<ApplicationUser>(e => e.DomainUserId)
                  .OnDelete(DeleteBehavior.SetNull);
            
            // Indexes
            entity.HasIndex(e => new { e.OrganizationId, e.Email }).IsUnique();
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.CreatedAt);
        });

        // Configure Organization
        builder.Entity<Organization>(entity =>
        {
            entity.ToTable("Organizations");
            entity.Property(e => e.Name).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Domain).HasMaxLength(100).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(500);
            entity.Property(e => e.TimeZone).HasMaxLength(50).HasDefaultValue("UTC");
            entity.Property(e => e.Currency).HasMaxLength(5).HasDefaultValue("CAD");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Indexes - Domain can be shared by multiple organizations
            entity.HasIndex(e => e.Domain);
            entity.HasIndex(e => e.CreatedAt);
        });

        // Configure User (Business Users)
        builder.Entity<User>(entity =>
        {
            entity.ToTable("BusinessUsers");
            entity.Property(e => e.FirstName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.LastName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.Email).HasMaxLength(255).IsRequired();
            entity.Property(e => e.PhoneNumber).HasMaxLength(20);
            entity.Property(e => e.JobTitle).HasMaxLength(100);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany(o => o.Users)
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
            
            // Indexes
            entity.HasIndex(e => new { e.OrganizationId, e.Email }).IsUnique();
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.CreatedAt);
        });

        // Configure Stage
        builder.Entity<Stage>(entity =>
        {
            entity.ToTable("Stages");
            entity.Property(e => e.Name).HasMaxLength(100).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(500);
            entity.Property(e => e.Color).HasMaxLength(7).HasDefaultValue("#3B82F6");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany(o => o.Stages)
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
            
            // Indexes
            entity.HasIndex(e => new { e.OrganizationId, e.Order }).IsUnique();
            entity.HasIndex(e => e.OrganizationId);
        });

        // Configure Lead
        builder.Entity<Lead>(entity =>
        {
            entity.ToTable("Leads");
            entity.Property(e => e.Title).HasMaxLength(200).IsRequired();
            entity.Property(e => e.FirstName).HasMaxLength(100);
            entity.Property(e => e.LastName).HasMaxLength(100);
            entity.Property(e => e.Email).HasMaxLength(255);
            entity.Property(e => e.PhoneNumber).HasMaxLength(20);
            entity.Property(e => e.Company).HasMaxLength(200);
            entity.Property(e => e.JobTitle).HasMaxLength(100);
            entity.Property(e => e.EstimatedValue).HasColumnType("decimal(18,2)");
            entity.Property(e => e.Notes).HasMaxLength(Lead.NotesMaxLength);
            entity.Property(e => e.Source).HasMaxLength(50);
            entity.Property(e => e.Status).HasMaxLength(20).HasDefaultValue("Open");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany(o => o.Leads)
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.Stage)
                  .WithMany(s => s.Leads)
                  .HasForeignKey(e => e.StageId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.AssignedUser)
                  .WithMany(u => u.AssignedLeads)
                  .HasForeignKey(e => e.AssignedUserId)
                  .OnDelete(DeleteBehavior.SetNull);
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.StageId);
            entity.HasIndex(e => e.AssignedUserId);
            entity.HasIndex(e => e.Email);
            entity.HasIndex(e => e.CreatedAt);
            entity.HasIndex(e => e.LastContactedAt);
            
            // Search performance indexes
            entity.HasIndex(e => new { e.OrganizationId, e.Status });
            entity.HasIndex(e => new { e.OrganizationId, e.ClosedAt });
            entity.HasIndex(e => new { e.OrganizationId, e.Source });
            entity.HasIndex(e => new { e.OrganizationId, e.IsActive });
            entity.HasIndex(e => new { e.OrganizationId, e.CreatedAt, e.IsActive });
            
            // Full-text search indexes (for better search performance)
            entity.HasIndex(e => e.FirstName).HasDatabaseName("IX_Leads_FirstName_Search");
            entity.HasIndex(e => e.LastName).HasDatabaseName("IX_Leads_LastName_Search");
            entity.HasIndex(e => e.Company).HasDatabaseName("IX_Leads_Company_Search");
            entity.HasIndex(e => e.Email).HasDatabaseName("IX_Leads_Email_Search");
            entity.HasIndex(e => e.Title).HasDatabaseName("IX_Leads_Title_Search");
        });

        // Configure Task
        builder.Entity<Core.Entities.Task>(entity =>
        {
            entity.ToTable("Tasks");
            entity.Property(e => e.Title).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(2000);
            entity.Property(e => e.Type).HasMaxLength(20).HasDefaultValue("Call");
            entity.Property(e => e.Status).HasMaxLength(20).HasDefaultValue("Pending");
            entity.Property(e => e.Priority).HasMaxLength(20).HasDefaultValue("Medium");
            entity.Property(e => e.Notes).HasMaxLength(1000);
            entity.Property(e => e.HasReminder).HasDefaultValue(true);
            entity.Property(e => e.ReminderMinutesBefore).HasDefaultValue(60);
            entity.Property(e => e.ReminderSent).HasDefaultValue(false);
            entity.Property(e => e.IsRecurring).HasDefaultValue(false);
            entity.Property(e => e.RecurrencePattern).HasMaxLength(20);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Ignore(e => e.Clock);
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.Lead)
                  .WithMany(l => l.Tasks)
                  .HasForeignKey(e => e.LeadId)
                  .OnDelete(DeleteBehavior.Cascade); // LeadService asks for confirmation first
                  
            entity.HasOne(e => e.AssignedUser)
                  .WithMany(u => u.AssignedTasks)
                  .HasForeignKey(e => e.AssignedUserId)
                  .OnDelete(DeleteBehavior.Restrict); // Changed from SetNull to Restrict since it's now required
                  
            entity.HasOne(e => e.ParentTask)
                  .WithMany(t => t.RecurringInstances)
                  .HasForeignKey(e => e.ParentTaskId)
                  .OnDelete(DeleteBehavior.SetNull); // Keep the tasks a repeating task created
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.LeadId);
            entity.HasIndex(e => e.AssignedUserId);
            entity.HasIndex(e => e.DueDate);
            entity.HasIndex(e => e.Status);
            entity.HasIndex(e => e.ReminderAt); // For efficient reminder queries
            entity.HasIndex(e => e.ParentTaskId); // For recurring task queries
            entity.HasIndex(e => e.CreatedAt);
            entity.HasIndex(e => new { e.AssignedUserId, e.DueDate, e.Status }); // For "My Day" queries
        });

        // Configure Notification
        builder.Entity<Notification>(entity =>
        {
            entity.ToTable("Notifications");
            entity.Property(e => e.Type).HasMaxLength(50).IsRequired();
            entity.Property(e => e.Title).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Message).HasMaxLength(1000).IsRequired();
            entity.Property(e => e.IsRead).HasDefaultValue(false);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.User)
                  .WithMany()
                  .HasForeignKey(e => e.UserId)
                  .OnDelete(DeleteBehavior.Cascade); // Delete notifications when user is deleted
                  
            entity.HasOne(e => e.RelatedTask)
                  .WithMany()
                  .HasForeignKey(e => e.RelatedTaskId)
                  .OnDelete(DeleteBehavior.Cascade); // Delete notification when task is deleted
                  
            entity.HasOne(e => e.RelatedLead)
                  .WithMany()
                  .HasForeignKey(e => e.RelatedLeadId)
                  .OnDelete(DeleteBehavior.Cascade); // Delete notification when lead is deleted
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.UserId);
            entity.HasIndex(e => e.RelatedTaskId);
            entity.HasIndex(e => e.RelatedLeadId);
            entity.HasIndex(e => e.IsRead);
            entity.HasIndex(e => e.Type);
            entity.HasIndex(e => e.CreatedAt);
            entity.HasIndex(e => new { e.UserId, e.IsRead, e.CreatedAt }); // For user notification queries
        });

        // Configure SavedSearchFilter
        builder.Entity<SavedSearchFilter>(entity =>
        {
            entity.ToTable("SavedSearchFilters");
            entity.Property(e => e.Name).HasMaxLength(100).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(500);
            entity.Property(e => e.SearchCriteriaJson).IsRequired();
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.LastUsedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.CreatedByUser)
                  .WithMany()
                  .HasForeignKey(e => e.CreatedByUserId)
                  .OnDelete(DeleteBehavior.Restrict);
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.CreatedByUserId);
            entity.HasIndex(e => e.LastUsedAt);
            entity.HasIndex(e => new { e.OrganizationId, e.CreatedByUserId });
        });

        // Configure Activity
        builder.Entity<Activity>(entity =>
        {
            entity.ToTable("Activities");
            entity.Property(e => e.Title).HasMaxLength(200).IsRequired();
            entity.Property(e => e.Description).HasMaxLength(2000);
            entity.Property(e => e.Type).HasMaxLength(50).HasDefaultValue("Note");
            entity.Property(e => e.Status).HasMaxLength(20).HasDefaultValue("Planned");
            entity.Property(e => e.Location).HasMaxLength(500);
            entity.Property(e => e.Outcome).HasMaxLength(2000);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.Lead)
                  .WithMany()
                  .HasForeignKey(e => e.LeadId)
                  .OnDelete(DeleteBehavior.Cascade);
                  
            entity.HasOne(e => e.User)
                  .WithMany()
                  .HasForeignKey(e => e.UserId)
                  .OnDelete(DeleteBehavior.Restrict);
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.LeadId);
            entity.HasIndex(e => e.UserId);
            entity.HasIndex(e => e.ScheduledAt);
            entity.HasIndex(e => e.Status);
            entity.HasIndex(e => e.Type);
            entity.HasIndex(e => e.CreatedAt);
        });

        // Configure Comment
        builder.Entity<Comment>(entity =>
        {
            entity.ToTable("Comments");
            entity.Property(e => e.Content).HasMaxLength(5000).IsRequired();
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.Lead)
                  .WithMany()
                  .HasForeignKey(e => e.LeadId)
                  .OnDelete(DeleteBehavior.Cascade);
                  
            entity.HasOne(e => e.Task)
                  .WithMany()
                  .HasForeignKey(e => e.TaskId)
                  .OnDelete(DeleteBehavior.Cascade);
                  
            entity.HasOne(e => e.Activity)
                  .WithMany(a => a.Comments)
                  .HasForeignKey(e => e.ActivityId)
                  .OnDelete(DeleteBehavior.Cascade);
                  
            entity.HasOne(e => e.ParentComment)
                  .WithMany(c => c.Replies)
                  .HasForeignKey(e => e.ParentCommentId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.User)
                  .WithMany()
                  .HasForeignKey(e => e.UserId)
                  .OnDelete(DeleteBehavior.Restrict);
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.LeadId);
            entity.HasIndex(e => e.TaskId);
            entity.HasIndex(e => e.ActivityId);
            entity.HasIndex(e => e.ParentCommentId);
            entity.HasIndex(e => e.UserId);
            entity.HasIndex(e => e.CreatedAt);
        });

        // Configure Attachment
        builder.Entity<Attachment>(entity =>
        {
            entity.ToTable("Attachments");
            entity.Property(e => e.FileName).HasMaxLength(255).IsRequired();
            entity.Property(e => e.OriginalFileName).HasMaxLength(255).IsRequired();
            entity.Property(e => e.ContentType).HasMaxLength(100).IsRequired();
            entity.Property(e => e.FilePath).HasMaxLength(500).IsRequired();
            entity.Property(e => e.ThumbnailPath).HasMaxLength(500);
            entity.Property(e => e.Description).HasMaxLength(500);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.Lead)
                  .WithMany()
                  .HasForeignKey(e => e.LeadId)
                  .OnDelete(DeleteBehavior.Cascade);
                  
            entity.HasOne(e => e.Task)
                  .WithMany()
                  .HasForeignKey(e => e.TaskId)
                  .OnDelete(DeleteBehavior.Cascade);
                  
            entity.HasOne(e => e.Activity)
                  .WithMany(a => a.Attachments)
                  .HasForeignKey(e => e.ActivityId)
                  .OnDelete(DeleteBehavior.Cascade);
                  
            entity.HasOne(e => e.Comment)
                  .WithMany(c => c.Attachments)
                  .HasForeignKey(e => e.CommentId)
                  .OnDelete(DeleteBehavior.Cascade);
                  
            entity.HasOne(e => e.UploadedByUser)
                  .WithMany()
                  .HasForeignKey(e => e.UploadedByUserId)
                  .OnDelete(DeleteBehavior.Restrict);
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.LeadId);
            entity.HasIndex(e => e.TaskId);
            entity.HasIndex(e => e.ActivityId);
            entity.HasIndex(e => e.CommentId);
            entity.HasIndex(e => e.UploadedByUserId);
            entity.HasIndex(e => e.ContentType);
            entity.HasIndex(e => e.CreatedAt);
        });

        // Configure ImportHistory
        builder.Entity<ImportHistory>(entity =>
        {
            entity.ToTable("ImportHistories");
            entity.Property(e => e.FileName).HasMaxLength(255).IsRequired();
            entity.Property(e => e.Source).IsRequired();
            entity.Property(e => e.Status).IsRequired().HasDefaultValue(ImportStatus.Pending);
            entity.Property(e => e.ImportedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.ImportedByUser)
                  .WithMany()
                  .HasForeignKey(e => e.ImportedByUserId)
                  .OnDelete(DeleteBehavior.Restrict);
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.ImportedByUserId);
            entity.HasIndex(e => e.Source);
            entity.HasIndex(e => e.Status);
            entity.HasIndex(e => e.ImportedAt);
            entity.HasIndex(e => e.CreatedAt);
        });

        // Configure UserInvitation
        builder.Entity<UserInvitation>(entity =>
        {
            entity.ToTable("UserInvitations");
            entity.Property(e => e.Email).HasMaxLength(255).IsRequired();
            entity.Property(e => e.FirstName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.LastName).HasMaxLength(100).IsRequired();
            entity.Property(e => e.JobTitle).HasMaxLength(100);
            entity.Property(e => e.Role).HasMaxLength(50).IsRequired().HasDefaultValue("User");
            entity.Property(e => e.InvitationToken).HasMaxLength(500).IsRequired();
            entity.Property(e => e.Message).HasMaxLength(1000);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            
            // Relationships
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.InvitedByUser)
                  .WithMany()
                  .HasForeignKey(e => e.InvitedByUserId)
                  .OnDelete(DeleteBehavior.Restrict);
                  
            entity.HasOne(e => e.AcceptedUser)
                  .WithMany()
                  .HasForeignKey(e => e.AcceptedUserId)
                  .OnDelete(DeleteBehavior.SetNull);
            
            // Indexes
            entity.HasIndex(e => e.OrganizationId);
            entity.HasIndex(e => e.InvitedByUserId);
            entity.HasIndex(e => e.Email);
            entity.HasIndex(e => e.InvitationToken).IsUnique();
            entity.HasIndex(e => e.ExpiresAt);
            entity.HasIndex(e => new { e.OrganizationId, e.Email, e.IsAccepted });
        });

        // Configure RefreshToken (not tenant-filtered; looked up by hash)
        builder.Entity<RefreshToken>(entity =>
        {
            entity.ToTable("RefreshTokens");
            entity.Property(e => e.TokenHash).HasMaxLength(128).IsRequired();
            entity.Property(e => e.ReplacedByTokenHash).HasMaxLength(128);
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
            entity.HasIndex(e => e.TokenHash).IsUnique();
            entity.HasIndex(e => e.UserId);
            entity.HasIndex(e => e.ExpiresAt);
            entity.HasOne(e => e.User)
                  .WithMany()
                  .HasForeignKey(e => e.UserId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        // Configure AccessKey
        builder.Entity<AccessKey>(entity =>
        {
            entity.ToTable("AccessKeys");
            entity.HasIndex(e => e.KeyHash).IsUnique();
            entity.HasIndex(e => new { e.OrganizationId, e.UserId });
            entity.HasOne(e => e.Organization)
                  .WithMany()
                  .HasForeignKey(e => e.OrganizationId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(e => e.User)
                  .WithMany()
                  .HasForeignKey(e => e.UserId)
                  .OnDelete(DeleteBehavior.Restrict);
        });

        // Apply global query filters for multi-tenant entities
        // Note: Tenant filtering is disabled in testing mode to allow test data access
        if (!IsTestingMode())
        {
            ApplyTenantFilters(builder);
        }
    }

    /// <summary>
    /// Applies global query filters for multi-tenant entities
    /// </summary>
    private void ApplyTenantFilters(ModelBuilder builder)
    {
        // Skip tenant filtering in testing mode to allow performance tests to access all data
        if (IsTestingMode())
        {
            return;
        }
        
        // Apply tenant filtering - queries will only return data for current organization
        // NOTE: Auth operations (register/login) must use .IgnoreQueryFilters() to bypass these
        builder.Entity<Lead>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<User>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<Stage>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<Core.Entities.Task>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<Activity>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<Comment>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<Attachment>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<Notification>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<ImportHistory>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<SavedSearchFilter>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<UserInvitation>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
        builder.Entity<AccessKey>().HasQueryFilter(e => CurrentTenantId != null && e.OrganizationId == CurrentTenantId);
    }

    private Guid? CurrentTenantId => _tenantFilterService?.GetCurrentOrganizationId();

    private bool IsTestingMode()
    {
        // Use the explicit constructor flag to determine if tenant filtering should be disabled
        return _disableTenantFiltering;
    }

    /// <summary>
    /// Gets the current organization ID for tenant filtering
    /// </summary>
    public Guid? GetCurrentOrganizationId()
    {
        if (_tenantFilterService == null)
        {
            return null;
        }

        return _tenantFilterService.GetCurrentOrganizationId();
    }

    /// <summary>
    /// Gets leads filtered by current organization
    /// </summary>
    public IQueryable<Lead> GetLeadsForCurrentTenant()
    {
        var orgId = GetCurrentOrganizationId();
        if (!orgId.HasValue)
        {
            return Leads.Where(l => false); // Return empty query if no tenant context
        }
        return Leads.Where(l => l.OrganizationId == orgId.Value);
    }

    /// <summary>
    /// Gets business users filtered by current organization
    /// </summary>
    public IQueryable<User> GetUsersForCurrentTenant()
    {
        var orgId = GetCurrentOrganizationId();
        if (!orgId.HasValue)
        {
            return BusinessUsers.Where(u => false); // Return empty query if no tenant context
        }

        return BusinessUsers.Where(u => u.OrganizationId == orgId.Value);
    }

    /// <summary>
    /// Gets stages filtered by current organization
    /// </summary>
    public IQueryable<Stage> GetStagesForCurrentTenant()
    {
        var orgId = GetCurrentOrganizationId();
        if (!orgId.HasValue)
        {
            return Stages.Where(s => false); // Return empty query if no tenant context
        }
        return Stages.Where(s => s.OrganizationId == orgId.Value);
    }

    /// <summary>
    /// Gets tasks filtered by current organization
    /// </summary>
    public IQueryable<Core.Entities.Task> GetTasksForCurrentTenant()
    {
        var orgId = GetCurrentOrganizationId();
        if (!orgId.HasValue)
        {
            return Tasks.Where(t => false); // Return empty query if no tenant context
        }
        return Tasks.Where(t => t.OrganizationId == orgId.Value);
    }

    /// <summary>
    /// Gets organization for current tenant (returns single organization)
    /// </summary>
    public IQueryable<Organization> GetOrganizationForCurrentTenant()
    {
        var orgId = GetCurrentOrganizationId();
        if (!orgId.HasValue)
        {
            return Organizations.Where(o => false); // Return empty query if no tenant context
        }
        return Organizations.Where(o => o.Id == orgId.Value);
    }

    /// <summary>
    /// Gets notifications filtered by current organization
    /// </summary>
    public IQueryable<Notification> GetNotificationsForCurrentTenant()
    {
        var orgId = GetCurrentOrganizationId();
        if (!orgId.HasValue)
        {
            return Notifications.Where(n => false); // Return empty query if no tenant context
        }
        return Notifications.Where(n => n.OrganizationId == orgId.Value);
    }

    /// <summary>
    /// Refuses a link to a record that is missing or belongs to another organization.
    /// Call it for every ID a request wants to store. No ID means no link, which is allowed.
    /// </summary>
    public async System.Threading.Tasks.Task EnsureInCurrentTenantAsync<T>(Guid? id) where T : TenantEntity
    {
        if (id == null)
        {
            return;
        }

        var orgId = GetCurrentOrganizationId();
        if (!orgId.HasValue || !await Set<T>().AnyAsync(e => e.Id == id && e.OrganizationId == orgId.Value))
        {
            throw new RecordNotFoundException(typeof(T).Name, id.Value);
        }
    }

    /// <summary>
    /// Work can't be given to someone who can no longer sign in.
    /// </summary>
    public async System.Threading.Tasks.Task EnsureCanBeAssignedAsync(Guid? userId)
    {
        await EnsureInCurrentTenantAsync<User>(userId);
        if (userId != null && !await BusinessUsers.AnyAsync(user => user.Id == userId && user.IsActive))
        {
            throw new RecordNotFoundException(nameof(User), userId.Value);
        }
    }
}
