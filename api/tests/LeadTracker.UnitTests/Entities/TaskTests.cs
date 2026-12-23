using FluentAssertions;
using LeadTracker.Core.Entities;
using TaskEntity = LeadTracker.Core.Entities.Task;
using Xunit;

namespace LeadTracker.UnitTests.Entities;

public class TaskTests
{
    [Fact]
    public void Task_Should_Have_Default_Values()
    {
        // Arrange & Act
        var task = new TaskEntity();

        // Assert
        task.Id.Should().NotBeEmpty();
        task.Title.Should().BeEmpty();
        task.Type.Should().Be("Call");
        task.Status.Should().Be("Pending");
        task.Priority.Should().Be("Medium");
        task.CreatedAt.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromSeconds(1));
        task.UpdatedAt.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromSeconds(1));
    }

    [Theory]
    [InlineData("Completed", true)]
    [InlineData("Pending", false)]
    [InlineData("Cancelled", false)]
    [InlineData("InProgress", false)]
    public void Task_IsCompleted_Should_Check_Status(string status, bool expected)
    {
        // Arrange
        var task = new TaskEntity
        {
            Status = status
        };

        // Act & Assert
        task.IsCompleted.Should().Be(expected);
    }

    [Fact]
    public void Task_IsOverdue_Should_Check_DueDate_And_Status()
    {
        // Arrange
        var clock = FreezeUtc(2026, 12, 23, 12, 0);
        var pastDate = clock.GetUtcNow().UtcDateTime.AddDays(-1);
        var futureDate = clock.GetUtcNow().UtcDateTime.AddDays(1);

        var overdueTask = new TaskEntity
        {
            Clock = clock,
            DueDate = pastDate,
            Status = "Pending"
        };

        var completedOverdueTask = new TaskEntity
        {
            Clock = clock,
            DueDate = pastDate,
            Status = "Completed"
        };

        var futureTask = new TaskEntity
        {
            Clock = clock,
            DueDate = futureDate,
            Status = "Pending"
        };

        // Act & Assert
        overdueTask.IsOverdue.Should().BeTrue();
        completedOverdueTask.IsOverdue.Should().BeFalse();
        futureTask.IsOverdue.Should().BeFalse();
    }

    [Fact]
    public void Task_IsToday_Should_Check_DueDate()
    {
        // Arrange
        var clock = FreezeUtc(2026, 12, 23, 12, 0);
        var today = clock.GetUtcNow().UtcDateTime.Date;
        var tomorrow = today.AddDays(1);

        var todayTask = new TaskEntity
        {
            Clock = clock,
            DueDate = today
        };

        var tomorrowTask = new TaskEntity
        {
            Clock = clock,
            DueDate = tomorrow
        };

        // Act & Assert
        todayTask.IsToday.Should().BeTrue();
        tomorrowTask.IsToday.Should().BeFalse();
    }

    [Theory]
    [InlineData("Call")]
    [InlineData("Email")]
    [InlineData("Meeting")]
    [InlineData("Follow-up")]
    [InlineData("Demo")]
    public void Task_Type_Should_Accept_Valid_Values(string type)
    {
        // Arrange
        var task = new TaskEntity();

        // Act
        task.Type = type;

        // Assert
        task.Type.Should().Be(type);
    }

    [Theory]
    [InlineData("Low")]
    [InlineData("Medium")]
    [InlineData("High")]
    [InlineData("Urgent")]
    public void Task_Priority_Should_Accept_Valid_Values(string priority)
    {
        // Arrange
        var task = new TaskEntity();

        // Act
        task.Priority = priority;

        // Assert
        task.Priority.Should().Be(priority);
    }

    [Fact]
    public void Task_IsOverdue_Should_Not_Be_Overdue_When_Scheduled_For_Later_Today()
    {
        // Arrange - noon UTC, task due later the same day at 16:00 UTC
        var clock = FreezeUtc(2026, 12, 23, 12, 0);
        var scheduledTime = new DateTime(2026, 12, 23, 16, 0, 0, DateTimeKind.Utc);

        var task = new TaskEntity
        {
            Clock = clock,
            DueDate = scheduledTime,
            Status = "Pending"
        };

        // Act & Assert
        task.IsOverdue.Should().BeFalse($"Task scheduled for {scheduledTime:yyyy-MM-dd HH:mm} should not be overdue when current time is {clock.GetUtcNow().UtcDateTime:yyyy-MM-dd HH:mm}");
    }

    [Fact]
    public void Task_IsOverdue_Should_Be_Overdue_When_Scheduled_For_Earlier_Today()
    {
        // Arrange - noon UTC, task due earlier the same day at 09:00 UTC
        var clock = FreezeUtc(2026, 12, 23, 12, 0);
        var todayAt9AM = new DateTime(2026, 12, 23, 9, 0, 0, DateTimeKind.Utc);

        var task = new TaskEntity
        {
            Clock = clock,
            DueDate = todayAt9AM,
            Status = "Pending"
        };

        // Act & Assert
        task.IsOverdue.Should().BeTrue($"Task scheduled for {todayAt9AM:yyyy-MM-dd HH:mm} should be overdue when current time is {clock.GetUtcNow().UtcDateTime:yyyy-MM-dd HH:mm}");
    }

    [Fact]
    public void Task_IsOverdue_Should_Handle_Timezone_Correctly()
    {
        // Arrange - 15:23 UTC: 15:00 is past, 16:00 is still later today
        var clock = FreezeUtc(2026, 12, 23, 15, 23);
        var todayAt3PM = new DateTime(2026, 12, 23, 15, 0, 0, DateTimeKind.Utc);
        var todayAt4PM = new DateTime(2026, 12, 23, 16, 0, 0, DateTimeKind.Utc);

        var task3PM = new TaskEntity
        {
            Clock = clock,
            DueDate = todayAt3PM,
            Status = "Pending"
        };

        var task4PM = new TaskEntity
        {
            Clock = clock,
            DueDate = todayAt4PM,
            Status = "Pending"
        };

        // Act & Assert
        task3PM.IsOverdue.Should().BeTrue($"Task at 3 PM UTC should be overdue when current time is {clock.GetUtcNow().UtcDateTime:yyyy-MM-dd HH:mm} UTC");
        task4PM.IsOverdue.Should().BeFalse($"Task at 4 PM UTC should not be overdue when current time is {clock.GetUtcNow().UtcDateTime:yyyy-MM-dd HH:mm} UTC");
    }

    [Fact]
    public void Task_IsOverdue_Should_Handle_Local_Timezone_Correctly()
    {
        // Arrange - 15:23 UTC is 11:23 EDT; 3 PM and 4 PM EDT are still later today
        var clock = FreezeUtc(2026, 12, 23, 15, 23);
        var todayAt3PMEDT = new DateTime(2026, 12, 23, 19, 0, 0, DateTimeKind.Utc); // 3 PM EDT = 7 PM UTC
        var todayAt4PMEDT = new DateTime(2026, 12, 23, 20, 0, 0, DateTimeKind.Utc); // 4 PM EDT = 8 PM UTC

        var task3PMEDT = new TaskEntity
        {
            Clock = clock,
            DueDate = todayAt3PMEDT,
            Status = "Pending"
        };

        var task4PMEDT = new TaskEntity
        {
            Clock = clock,
            DueDate = todayAt4PMEDT,
            Status = "Pending"
        };

        // Act & Assert
        task3PMEDT.IsOverdue.Should().BeFalse($"Task at 3 PM EDT (7 PM UTC) should not be overdue when current time is {clock.GetUtcNow().UtcDateTime:yyyy-MM-dd HH:mm} UTC");
        task4PMEDT.IsOverdue.Should().BeFalse($"Task at 4 PM EDT (8 PM UTC) should not be overdue when current time is {clock.GetUtcNow().UtcDateTime:yyyy-MM-dd HH:mm} UTC");
    }

    private static TimeProvider FreezeUtc(int year, int month, int day, int hour, int minute)
    {
        return new FixedUtcTimeProvider(new DateTimeOffset(year, month, day, hour, minute, 0, TimeSpan.Zero));
    }

    private sealed class FixedUtcTimeProvider : TimeProvider
    {
        private readonly DateTimeOffset _utcNow;

        public FixedUtcTimeProvider(DateTimeOffset utcNow)
        {
            _utcNow = utcNow;
        }

        public override DateTimeOffset GetUtcNow() => _utcNow;
    }
}
