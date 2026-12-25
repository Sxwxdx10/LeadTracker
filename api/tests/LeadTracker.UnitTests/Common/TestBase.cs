using LeadTracker.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

namespace LeadTracker.UnitTests.Common;

/// <summary>
/// Base class for unit tests with an isolated database per test instance.
/// Relational constraint tests can opt into PostgreSQL; other tests use EF InMemory.
/// </summary>
public abstract class TestBase : IDisposable
{
    protected readonly DbContextOptions<LeadTrackerDbContext> DbContextOptions;
    protected readonly LeadTrackerDbContext Context;
    protected readonly string DatabaseName;
    private readonly bool _usePostgreSql;

    protected TestBase(bool usePostgreSql = false, bool disableTenantFiltering = true)
    {
        _usePostgreSql = usePostgreSql;
        DatabaseName = "testdb_" + Guid.NewGuid().ToString("N");

        var optionsBuilder = new DbContextOptionsBuilder<LeadTrackerDbContext>();
        if (usePostgreSql)
        {
            optionsBuilder.UseNpgsql(CreatePostgresDatabase(DatabaseName));
        }
        else
        {
            optionsBuilder.UseInMemoryDatabase(DatabaseName)
                .ConfigureWarnings(warnings => warnings.Ignore(InMemoryEventId.TransactionIgnoredWarning));
        }

        DbContextOptions = optionsBuilder.Options;
        Context = new LeadTrackerDbContext(DbContextOptions, disableTenantFiltering);
        Context.Database.EnsureCreated();
    }

    /// <summary>
    /// Clean up test data before each test method
    /// </summary>
    protected virtual async Task CleanupAsync()
    {
        try
        {
            Context.RefreshTokens.RemoveRange(Context.RefreshTokens);
            Context.BusinessUsers.RemoveRange(Context.BusinessUsers);
            Context.Users.RemoveRange(Context.Users);
            Context.Organizations.RemoveRange(Context.Organizations);
            Context.Leads.RemoveRange(Context.Leads);
            Context.Stages.RemoveRange(Context.Stages);
            Context.Tasks.RemoveRange(Context.Tasks);

            Context.UserRoles.RemoveRange(Context.UserRoles);
            Context.UserClaims.RemoveRange(Context.UserClaims);
            Context.UserLogins.RemoveRange(Context.UserLogins);
            Context.UserTokens.RemoveRange(Context.UserTokens);
            Context.RoleClaims.RemoveRange(Context.RoleClaims);
            Context.Roles.RemoveRange(Context.Roles);
            Context.Users.RemoveRange(Context.Users);

            await Context.SaveChangesAsync();
        }
        catch (Exception)
        {
            // Ignore cleanup errors
        }
    }

    /// <summary>
    /// Clean up test data after each test method
    /// </summary>
    protected virtual async Task CleanupAfterTestAsync()
    {
        await CleanupAsync();
    }

    public virtual void Dispose()
    {
        try
        {
            CleanupAsync().Wait();
        }
        catch (Exception)
        {
            // Ignore cleanup errors during disposal
        }
        finally
        {
            Context.Dispose();

            if (_usePostgreSql)
            {
                TryDropPostgresDatabase(DatabaseName);
            }
        }
    }

    private static string CreatePostgresDatabase(string databaseName)
    {
        var adminConnectionString = ResolveAdminConnectionString();
        using var connection = new NpgsqlConnection(adminConnectionString);
        connection.Open();
        using var command = connection.CreateCommand();
        command.CommandText = $"CREATE DATABASE \"{databaseName}\"";
        command.ExecuteNonQuery();

        var builder = new NpgsqlConnectionStringBuilder(adminConnectionString)
        {
            Database = databaseName
        };
        return builder.ConnectionString;
    }

    private static void TryDropPostgresDatabase(string databaseName)
    {
        try
        {
            var adminConnectionString = ResolveAdminConnectionString();
            using var connection = new NpgsqlConnection(adminConnectionString);
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = $"DROP DATABASE IF EXISTS \"{databaseName}\" WITH (FORCE)";
            command.ExecuteNonQuery();
        }
        catch (Exception)
        {
            // Ignore database drop errors
        }
    }

    private static string ResolveAdminConnectionString()
    {
        foreach (var candidate in CandidateConnectionStrings())
        {
            try
            {
                var builder = new NpgsqlConnectionStringBuilder(candidate)
                {
                    Database = "postgres"
                };
                using var connection = new NpgsqlConnection(builder.ConnectionString);
                connection.Open();
                return builder.ConnectionString;
            }
            catch
            {
                // Try the next candidate.
            }
        }

        throw new InvalidOperationException(
            "PostgreSQL is required for relational unit tests. Set ConnectionStrings__DefaultConnection or start local Postgres.");
    }

    private static IEnumerable<string> CandidateConnectionStrings()
    {
        var configured = Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            yield return configured;
        }

        yield return "Host=localhost;Port=5432;Database=leadtracker_test;Username=postgres;Password=postgres";
        yield return "Host=localhost;Port=5433;Database=leadtracker_test;Username=test;Password=test";
    }
}
