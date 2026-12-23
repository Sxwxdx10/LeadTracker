using Npgsql;
using Testcontainers.PostgreSql;

namespace LeadTracker.IntegrationTests.Infrastructure;

/// <summary>
/// Resolves a PostgreSQL server for integration tests.
/// Prefers the CI/service connection string, then local developer databases,
/// and only starts Testcontainers when Docker is available.
/// Each caller should use <see cref="CreateDatabase"/> so collections do not share data.
/// </summary>
public static class TestPostgres
{
    private static readonly object Sync = new();
    private static string? _adminConnectionString;
    private static PostgreSqlContainer? _container;

    public static string GetAdminConnectionString()
    {
        lock (Sync)
        {
            _adminConnectionString ??= ResolveAdminConnectionString();
            return _adminConnectionString;
        }
    }

    public static string CreateDatabase(string? prefix = null)
    {
        var adminConnectionString = GetAdminConnectionString();
        var databaseName = $"{SanitizePrefix(prefix)}_{Guid.NewGuid():N}";

        using var connection = new NpgsqlConnection(adminConnectionString);
        connection.Open();
        using var command = connection.CreateCommand();
        command.CommandText = $"CREATE DATABASE \"{databaseName}\"";
        command.ExecuteNonQuery();

        return ReplaceDatabase(adminConnectionString, databaseName);
    }

    public static async Task<string> CreateDatabaseAsync(string? prefix = null)
    {
        var adminConnectionString = GetAdminConnectionString();
        var databaseName = $"{SanitizePrefix(prefix)}_{Guid.NewGuid():N}";

        await using var connection = new NpgsqlConnection(adminConnectionString);
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = $"CREATE DATABASE \"{databaseName}\"";
        await command.ExecuteNonQueryAsync();

        return ReplaceDatabase(adminConnectionString, databaseName);
    }

    private static string ResolveAdminConnectionString()
    {
        foreach (var candidate in CandidateConnectionStrings())
        {
            if (CanConnect(candidate))
            {
                return ToAdminConnectionString(candidate);
            }
        }

        try
        {
            _container = new PostgreSqlBuilder()
                .WithImage("postgres:15")
                .WithDatabase("leadtracker_test")
                .WithUsername("test")
                .WithPassword("test")
                .Build();
            _container.StartAsync().GetAwaiter().GetResult();
            return ToAdminConnectionString(_container.GetConnectionString());
        }
        catch (Exception ex)
        {
            throw new InvalidOperationException(
                "Unable to connect to PostgreSQL for integration tests. Start the CI Postgres service, local Postgres, or Docker.",
                ex);
        }
    }

    private static IEnumerable<string> CandidateConnectionStrings()
    {
        var configured = Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")
            ?? Environment.GetEnvironmentVariable("TEST_CONNECTION_STRING");
        if (!string.IsNullOrWhiteSpace(configured))
        {
            yield return configured;
        }

        yield return "Host=localhost;Port=5432;Database=leadtracker_test;Username=postgres;Password=postgres";
        yield return "Host=localhost;Port=5433;Database=leadtracker_test;Username=test;Password=test";
    }

    private static bool CanConnect(string connectionString)
    {
        try
        {
            using var connection = new NpgsqlConnection(ToAdminConnectionString(connectionString));
            connection.Open();
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static string ToAdminConnectionString(string connectionString)
    {
        var builder = new NpgsqlConnectionStringBuilder(connectionString)
        {
            Database = "postgres"
        };
        return builder.ConnectionString;
    }

    private static string ReplaceDatabase(string connectionString, string databaseName)
    {
        var builder = new NpgsqlConnectionStringBuilder(connectionString)
        {
            Database = databaseName
        };
        return builder.ConnectionString;
    }

    private static string SanitizePrefix(string? prefix)
    {
        var value = string.IsNullOrWhiteSpace(prefix) ? "leadtracker_test" : prefix;
        var cleaned = new string(value.Where(ch => char.IsLetterOrDigit(ch) || ch == '_').ToArray());
        return string.IsNullOrWhiteSpace(cleaned) ? "leadtracker_test" : cleaned.ToLowerInvariant();
    }
}
