using System.Security.Claims;
using LeadTracker.Infrastructure;
using LeadTracker.Infrastructure.Configuration;
using LeadTracker.Core.Services;
using LeadTracker.Infrastructure.Middleware;
using LeadTracker.Infrastructure.Services;
using LeadTracker.Api.Filters;
using LeadTracker.Core.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Serilog;
using Serilog.Events;
using Hangfire;
using Hangfire.PostgreSql;
using Microsoft.OpenApi;
using System.Reflection;
using FluentValidation;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using LeadTracker.Api.Assistants;
using LeadTracker.Api.Security;
using Microsoft.AspNetCore.Authentication;

// Configure Serilog bootstrap logger
Log.Logger = new LoggerConfiguration()
    .WriteTo.Console()
    .CreateBootstrapLogger();

try
{
    var builder = WebApplication.CreateBuilder(args);
    
    // Configure Serilog based on environment
    if (!builder.Environment.IsEnvironment("Testing"))
    {
        builder.Host.UseSerilog((context, services, configuration) => configuration
            .ReadFrom.Configuration(context.Configuration)
            .ReadFrom.Services(services)
            .Enrich.FromLogContext()
            .WriteTo.Console()
            .WriteTo.File("logs/leadtracker-.txt", rollingInterval: RollingInterval.Day));
    }

    // Add services to the container
    builder.Services.AddHttpContextAccessor(); // Required for Serilog enrichers
    builder.Services.AddControllers(options =>
    {
        // Temporarily disabled - causes model binding exception
        // options.Filters.Add<FluentValidationFilter>();
    })
        .AddJsonOptions(options =>
        {
            // Configure JSON serialization to handle circular references
            options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
            options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
            options.JsonSerializerOptions.PropertyNameCaseInsensitive = true;
            options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        });
    
    // Add SignalR
    builder.Services.AddSignalR();
    
    builder.Services.AddEndpointsApiExplorer();
    
    // Configure Swagger/OpenAPI
    builder.Services.AddSwaggerGen(c =>
    {
        c.SwaggerDoc("v1", new OpenApiInfo 
        { 
            Title = "Relansly API",
            Version = "v1",
            Description = "Multi-tenant Lead Management System API",
            Contact = new OpenApiContact
            {
                Name = "Relansly Team",
                Email = "support@leadtracker.com"
            }
        });
        
        // Add JWT authentication to Swagger
        c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
        {
            Description = "JWT Authorization header using the Bearer scheme. Example: \"Authorization: Bearer {token}\"",
            Name = "Authorization",
            In = ParameterLocation.Header,
            Type = SecuritySchemeType.ApiKey,
            Scheme = "Bearer"
        });
        
        c.AddSecurityRequirement(document => new OpenApiSecurityRequirement
        {
            [new OpenApiSecuritySchemeReference("Bearer", document)] = new List<string>()
        });
        
        // Include XML comments
        var xmlFile = $"{Assembly.GetExecutingAssembly().GetName().Name}.xml";
        var xmlPath = Path.Combine(AppContext.BaseDirectory, xmlFile);
        if (File.Exists(xmlPath))
        {
            c.IncludeXmlComments(xmlPath);
        }
    });

    // Register TenantFilterService BEFORE DbContext
    builder.Services.AddScoped<ITenantContext, TenantContext>();
    builder.Services.AddScoped<ITenantFilterService, TenantFilterService>();
    
    // Database Configuration
    builder.Services.AddDbContext<LeadTrackerDbContext>((services, options) =>
    {
        options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection"),
            b => b.MigrationsAssembly("LeadTracker.Infrastructure"));
        options.AddInterceptors(services.GetRequiredService<LeadTracker.Infrastructure.Data.BoardChangeInterceptor>());

        if (builder.Environment.IsDevelopment())
        {
            options.EnableDetailedErrors()
                   .EnableSensitiveDataLogging();
        }
    });

    // Identity Configuration
    builder.Services.AddIdentity<ApplicationUser, IdentityRole<Guid>>(options =>
    {
        // Password settings
        options.Password.RequireDigit = true;
        options.Password.RequireLowercase = true;
        options.Password.RequireNonAlphanumeric = false;
        options.Password.RequireUppercase = true;
        options.Password.RequiredLength = 8;
        options.Password.RequiredUniqueChars = 1;

        // Lockout settings
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.AllowedForNewUsers = true;

        // User settings
        // The user name is the email address, which has its own validation. Empty means any character.
        options.User.AllowedUserNameCharacters = string.Empty;
        options.User.RequireUniqueEmail = true;
    })
    .AddEntityFrameworkStores<LeadTrackerDbContext>()
    .AddDefaultTokenProviders();

    // JWT Authentication
    var jwtSettings = builder.Configuration.GetSection("JWT");
    var secretKey = JwtSecretValidator.Validate(jwtSettings["SecretKey"], builder.Environment);
    
    builder.Services.AddAuthentication(options =>
    {
        options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
        options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
        options.DefaultScheme = JwtBearerDefaults.AuthenticationScheme;
    })
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtSettings["Issuer"],
            ValidAudience = jwtSettings["Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secretKey)),
            ClockSkew = TimeSpan.Zero
        };
        
        // Configure JWT Bearer for SignalR
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                
                // If the request is for SignalR hub and has access_token in query string
                if (!string.IsNullOrEmpty(accessToken) &&
                    (path.StartsWithSegments("/kanbanhub") || path.StartsWithSegments("/kanban-hub")))
                {
                    context.Token = accessToken;
                }
                // Also check Authorization header
                else if (context.Request.Headers.ContainsKey("Authorization"))
                {
                    var authHeader = context.Request.Headers["Authorization"].ToString();
                    if (authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                    {
                        context.Token = authHeader.Substring("Bearer ".Length).Trim();
                    }
                }
                
                return System.Threading.Tasks.Task.CompletedTask;
            }
        };
    })
    .AddScheme<AuthenticationSchemeOptions, AccessKeyAuthenticationHandler>(AccessKeyAuthenticationHandler.SchemeName, null);

    // Authorization: deny by default unless an endpoint is explicitly anonymous.
    builder.Services.AddAuthorization(options =>
    {
        options.FallbackPolicy = new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .Build();
        // An access key opens the AI assistants' endpoint and nothing else, and a session doesn't open that endpoint
        options.AddPolicy(AccessKeyAuthenticationHandler.SchemeName, policy => policy
            .AddAuthenticationSchemes(AccessKeyAuthenticationHandler.SchemeName)
            .RequireAuthenticatedUser());
    });

    // What an AI assistant can do for a user, over the Model Context Protocol
    builder.Services.AddMcpServer(options =>
    {
        options.ServerInfo = new() { Name = "relansly", Title = "Relansly", Version = "1.0.0" };
        options.ServerInstructions = LeadTools.Instructions;
    })
        .WithHttpTransport()
        .WithTools<LeadTools>();

    // CORS - Configuration permissive pour le développement
    builder.Services.AddCors(options =>
    {
        options.AddPolicy("DefaultPolicy", policy =>
        {
            var allowedOrigins = builder.Configuration.GetSection("CORS:AllowedOrigins").Get<string[]>() 
                ?? new[] { "http://localhost:3000", "https://localhost:3000", "http://localhost:3001", "https://localhost:3001" };
            
            // The developers' own addresses are in appsettings.json: a deployed API must not trust them
            if (!builder.Environment.IsDevelopment() && !builder.Environment.IsEnvironment("Testing") && !builder.Environment.IsEnvironment("Test"))
            {
                allowedOrigins = allowedOrigins.Where(origin => !new Uri(origin).IsLoopback).ToArray();
            }

            // Always use WithOrigins to allow credentials (required for SignalR)
            policy.WithOrigins(allowedOrigins)
                  .AllowAnyMethod()
                  .AllowAnyHeader()
                  .AllowCredentials(); // Required for SignalR authentication
        });
    });

    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        options.KnownIPNetworks.Clear();
        options.KnownProxies.Clear();
        var knownProxy = builder.Configuration["ForwardedHeaders:KnownProxy"];
        if (!string.IsNullOrWhiteSpace(knownProxy) && System.Net.IPAddress.TryParse(knownProxy, out var proxyAddress))
        {
            options.KnownProxies.Add(proxyAddress);
        }
    });

    builder.Services.AddRateLimiter(options =>
    {
        options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
        options.AddPolicy("auth", httpContext =>
            RateLimitPartition.GetFixedWindowLimiter(
                partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                factory: _ => new FixedWindowRateLimiterOptions
                {
                    AutoReplenishment = true,
                    PermitLimit = builder.Configuration.GetValue("RateLimit:AuthRequestsPerMinute", 10),
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0
                }));

        // Each voice note costs money
        options.AddPolicy("transcription", httpContext =>
            RateLimitPartition.GetFixedWindowLimiter(
                partitionKey: httpContext.User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                    ?? httpContext.Connection.RemoteIpAddress?.ToString()
                    ?? "unknown",
                factory: _ => new FixedWindowRateLimiterOptions
                {
                    AutoReplenishment = true,
                    PermitLimit = builder.Configuration.GetValue("RateLimit:TranscriptionsPerHour", 30),
                    Window = TimeSpan.FromHours(1),
                    QueueLimit = 0
                }));

        options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
            RateLimitPartition.GetFixedWindowLimiter(
                partitionKey: context.User?.Identity?.Name
                    ?? context.Connection.RemoteIpAddress?.ToString()
                    ?? "anonymous",
                factory: _ => new FixedWindowRateLimiterOptions
                {
                    AutoReplenishment = true,
                    PermitLimit = builder.Configuration.GetValue("RateLimit:RequestsPerMinute", 100),
                    Window = TimeSpan.FromMinutes(1),
                    QueueLimit = 0
                }));
    });

    // Hangfire configuration - only if enabled and not in testing environment
    var isHangfireEnabled = builder.Configuration.GetValue<bool>("Hangfire:Enabled", true);
    var isHangfireDisabledForTesting = builder.Configuration.GetValue<bool>("Hangfire:DisableForTesting", false);
    var skipDatabaseConnection = builder.Configuration.GetValue<bool>("Hangfire:SkipDatabaseConnection", false);
    var isTestingEnvironment = builder.Environment.IsEnvironment("Testing") || 
                              builder.Environment.IsEnvironment("Test") ||
                              Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") == "Testing" ||
                              Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") == "Test" ||
                              Environment.GetEnvironmentVariable("DISABLE_HANGFIRE") == "true";
    
    // Only configure Hangfire if it's enabled and not in testing environment
    if (isHangfireEnabled && !isTestingEnvironment && !isHangfireDisabledForTesting && !skipDatabaseConnection)
    {
        // For production environment, use production database
        builder.Services.AddHangfire(config => config
            .SetDataCompatibilityLevel(CompatibilityLevel.Version_170)
            .UseSimpleAssemblyNameTypeSerializer()
            .UseRecommendedSerializerSettings()
            .UsePostgreSqlStorage(options =>
            {
                options.UseNpgsqlConnection(builder.Configuration.GetConnectionString("DefaultConnection"));
            }));
        
        builder.Services.AddHangfireServer();
    }
    // For testing environment, Hangfire is completely disabled

    // Application Insights
    builder.Services.AddApplicationInsightsTelemetry();

    // Health Checks
    builder.Services.AddHealthChecks()
        .AddNpgSql(builder.Configuration.GetConnectionString("DefaultConnection")!);

    // Redis Cache
    var redisConnectionString = builder.Configuration.GetConnectionString("Redis");
    if (!string.IsNullOrEmpty(redisConnectionString))
    {
        builder.Services.AddStackExchangeRedisCache(options =>
        {
            options.Configuration = redisConnectionString;
        });
    }
    else
    {
        builder.Services.AddMemoryCache();
    }

    // MediatR
    builder.Services.AddMediatR(cfg => cfg.RegisterServicesFromAssembly(Assembly.GetExecutingAssembly()));

    // FluentValidation
    builder.Services.AddValidatorsFromAssembly(Assembly.GetExecutingAssembly());
    builder.Services.AddValidatorsFromAssembly(typeof(LeadTracker.Core.Validators.RegisterRequestValidator).Assembly);
    builder.Services.AddScoped<FluentValidationFilter>();
    

    // Custom Services
    builder.Services.AddScoped<ITenantContext, TenantContext>();
    builder.Services.AddScoped<ITenantFilterService, TenantFilterService>();
    builder.Services.AddScoped<ICurrentUserService, CurrentUserService>();
    builder.Services.AddScoped<IJwtService, JwtService>();
    builder.Services.AddScoped<IAuthService, LeadTracker.Infrastructure.Services.AuthService>();
    builder.Services.AddScoped<ILeadService, LeadService>();
    builder.Services.AddHttpClient<ILeadImportService, LeadTracker.Infrastructure.Services.LeadImportService>(googleSheets =>
    {
        googleSheets.Timeout = TimeSpan.FromSeconds(30);
        googleSheets.MaxResponseContentBufferSize = 50 * 1024 * 1024; // same limit as an uploaded file
    });
    builder.Services.AddHttpClient<ITranscriptionService, LeadTracker.Infrastructure.Services.TranscriptionService>(transcription =>
    {
        transcription.Timeout = TimeSpan.FromSeconds(25); // The proxy gives up after 30
        transcription.MaxResponseContentBufferSize = 5 * 1024 * 1024;
    });
    builder.Services.AddScoped<IKanbanService, LeadTracker.Infrastructure.Services.KanbanService>();
    builder.Services.AddScoped<IEmailService, LeadTracker.Infrastructure.Services.EmailService>();
    builder.Services.AddScoped<IUserInvitationService, LeadTracker.Infrastructure.Services.UserInvitationService>();
    builder.Services.AddScoped<ILeadSeederService, LeadTracker.Infrastructure.Services.LeadSeederService>();
    builder.Services.AddScoped<IMonitoringService, LeadTracker.Infrastructure.Services.MonitoringService>();
    builder.Services.AddScoped<IAlertService, LeadTracker.Infrastructure.Services.AlertService>();
    builder.Services.AddScoped<IAnalyticsService, LeadTracker.Infrastructure.Services.AnalyticsService>();
    builder.Services.AddScoped<IOrganizationService, LeadTracker.Infrastructure.Services.OrganizationService>();
    // Kanban services
    builder.Services.AddScoped<IKanbanService, LeadTracker.Infrastructure.Services.KanbanService>();
    builder.Services.AddSingleton<IBoardNotifier, LeadTracker.Api.Services.BoardNotifier>();
    builder.Services.AddScoped<LeadTracker.Infrastructure.Data.BoardChangeInterceptor>();
    builder.Services.AddSingleton<LeadTracker.Api.Hubs.KanbanConnections>();
    
    // Activity, Comment, Attachment, and Task services
    builder.Services.AddScoped<IActivityService, ActivityService>();
    builder.Services.AddScoped<ICommentService, CommentService>();
    builder.Services.AddSingleton<UploadStorage>();
    builder.Services.AddScoped<RecordRemover>();
    builder.Services.AddScoped<AccountRemover>();
    builder.Services.AddScoped<AccessKeyService>();
    builder.Services.AddScoped<IAttachmentService, AttachmentService>();
    builder.Services.AddScoped<ITaskService, TaskService>();
    builder.Services.AddScoped<INotificationService, NotificationService>();
    builder.Services.AddSingleton(TimeProvider.System);
    builder.Services.AddScoped<ITaskReminderService, TaskReminderService>();
    
    // Add controllers
    builder.Services.AddScoped<LeadTracker.Api.Controllers.MonitoringController>();
    
    // SignalR
    builder.Services.AddSignalR();

    var app = builder.Build();

    // Configure the HTTP request pipeline
    // DISABLED - causes issues with external requests
    // app.UseDeveloperExceptionPage();
    
    if (app.Environment.IsDevelopment())
    {
        app.UseSwagger();
        app.UseSwaggerUI(c =>
        {
            c.SwaggerEndpoint("/swagger/v1/swagger.json", "Relansly API v1");
            c.RoutePrefix = "swagger";
        });
    }

    app.UseForwardedHeaders();

    if (!app.Environment.IsDevelopment() && !app.Environment.IsEnvironment("Testing") && !app.Environment.IsEnvironment("Test"))
    {
        app.UseHsts();
        app.UseHttpsRedirection();
    }

    app.Use(async (context, next) =>
    {
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        context.Response.Headers["X-Frame-Options"] = "DENY";
        context.Response.Headers["Referrer-Policy"] = "no-referrer";
        context.Response.Headers["X-XSS-Protection"] = "1; mode=block";
        await next();
    });

    app.UseCors("DefaultPolicy");

    // Custom Middleware
    app.UseMiddleware<RequestCorrelationMiddleware>();
    app.UseMiddleware<GlobalExceptionMiddleware>();

    app.UseAuthentication();
    app.UseAuthorization();
    if (!app.Environment.IsEnvironment("Testing") && !app.Environment.IsEnvironment("Test"))
    {
        app.UseRateLimiter();
    }
    
    // Tenant resolution MUST be after authentication
    app.UseMiddleware<TenantResolutionMiddleware>();


    // Hangfire Dashboard - only in non-testing environments
    var hangfireDashboardDefault = app.Environment.IsDevelopment();
    var isHangfireDashboardEnabled = builder.Configuration.GetValue<bool>("Hangfire:EnableDashboard", hangfireDashboardDefault);
    var isHangfireEnabledForDashboard = builder.Configuration.GetValue<bool>("Hangfire:Enabled", true);
    var isHangfireDisabledForTestingDashboard = builder.Configuration.GetValue<bool>("Hangfire:DisableForTesting", false);
    var skipDatabaseConnectionForDashboard = builder.Configuration.GetValue<bool>("Hangfire:SkipDatabaseConnection", false);
    
    if (isHangfireEnabledForDashboard && !isHangfireDisabledForTestingDashboard && !skipDatabaseConnectionForDashboard && !isTestingEnvironment)
    {
        if (isHangfireDashboardEnabled)
        {
            app.UseHangfireDashboard("/hangfire", new DashboardOptions
            {
                Authorization = new[] { new HangfireAuthorizationFilter() }
            });
        }

        // From the services: the static RecurringJob has no storage until the dashboard is mapped,
        // so without the dashboard the API would stop here
        var recurringJobs = app.Services.GetRequiredService<IRecurringJobManager>();

        recurringJobs.AddOrUpdate<ITaskReminderService>(
            "check-overdue-tasks",
            service => service.CheckOverdueTasksAsync(),
            "*/15 * * * *" // Every 15 minutes
        );

        recurringJobs.AddOrUpdate<ITaskReminderService>(
            "process-recurring-tasks",
            service => service.ProcessRecurringTasksAsync(),
            "0 0 * * *" // Daily at midnight UTC
        );

        recurringJobs.AddOrUpdate<ITaskReminderService>(
            "daily-digest",
            service => service.SendDailyDigestAsync(),
            "*/15 * * * *" // Each organization gets it once, at 7:00 in its time zone
        );

        recurringJobs.AddOrUpdate<INotificationService>(
            "cleanup-old-notifications",
            service => service.DeleteOldReadNotificationsAsync(30),
            "0 2 * * *" // Daily at 2:00 AM UTC
        );
    }

    // Health Checks
    app.MapHealthChecks("/health").AllowAnonymous();
    app.MapHealthChecks("/health/ready").AllowAnonymous();
    app.MapHealthChecks("/health/live").AllowAnonymous();

    app.MapControllers();

    // Single SignalR hub route used by the frontend client.
    app.MapHub<LeadTracker.Api.Hubs.KanbanHub>("/kanbanhub");

    app.MapMcp("/mcp").RequireAuthorization(AccessKeyAuthenticationHandler.SchemeName);

    // Database Migration and Role Initialization
    using (var scope = app.Services.CreateScope())
    {
        var context = scope.ServiceProvider.GetRequiredService<LeadTrackerDbContext>();
        var roleManager = scope.ServiceProvider.GetRequiredService<RoleManager<IdentityRole<Guid>>>();
        var logger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
        
        try
        {
            // Only run migrations for non-testing environments
            if (!app.Environment.IsEnvironment("Testing"))
            {
                logger.LogInformation("Applying database migrations...");
                context.Database.SetCommandTimeout(TimeSpan.FromMinutes(5)); // It waits for a backup that is running
                await context.Database.MigrateAsync();
                logger.LogInformation("Database migrations applied successfully.");
                
                // Initialize default roles if they don't exist
                logger.LogInformation("Initializing default roles...");
                await EnsureRoleExistsAsync(roleManager, "Admin", logger);
                await EnsureRoleExistsAsync(roleManager, "User", logger);
                logger.LogInformation("Default roles initialized successfully.");
            }
            
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "An error occurred while migrating the database or initializing roles");
            throw;
        }
    }
    
    // Helper method to ensure a role exists
    static async System.Threading.Tasks.Task EnsureRoleExistsAsync(RoleManager<IdentityRole<Guid>> roleManager, string roleName, Microsoft.Extensions.Logging.ILogger logger)
    {
        if (!await roleManager.RoleExistsAsync(roleName))
        {
            logger.LogInformation("Creating role {RoleName}...", roleName);
            var role = new IdentityRole<Guid> { Name = roleName };
            var result = await roleManager.CreateAsync(role);
            if (result.Succeeded)
            {
                logger.LogInformation("Role {RoleName} created successfully", roleName);
            }
            else
            {
                logger.LogWarning("Failed to create role {RoleName}: {Errors}", 
                    roleName, string.Join(", ", result.Errors.Select(e => e.Description)));
            }
        }
        else
        {
            logger.LogDebug("Role {RoleName} already exists", roleName);
        }
    }

    if (!app.Environment.IsEnvironment("Testing"))
    {
        Log.Information("Starting Relansly API");
    }
    
    // Force listening on all interfaces
    var urls = Environment.GetEnvironmentVariable("ASPNETCORE_URLS") ?? "http://0.0.0.0:8080";
    app.Urls.Add(urls);
    Log.Information($"API will listen on: {urls}");
    
    await app.RunAsync();
}
catch (Exception ex)
{
    if (!args.Contains("--environment") || !args.Contains("Testing"))
    {
        Log.Fatal(ex, "Application terminated unexpectedly");
    }
    throw; // Re-throw the exception for proper error handling
}
finally
{
    if (!args.Contains("--environment") || !args.Contains("Testing"))
    {
        Log.CloseAndFlush();
    }
}

// Public Program class for testing
public partial class Program { }