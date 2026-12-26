using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LeadTracker.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddScheduledJobMarkers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "OverdueNotifiedAt",
                table: "Tasks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "RecurrenceCreatedUntil",
                table: "Tasks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "RecurrenceStart",
                table: "Tasks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "DigestSentAt",
                table: "BusinessUsers",
                type: "timestamp with time zone",
                nullable: true);

            // Repeated tasks go on after the last instance they already have.
            migrationBuilder.Sql("""
                UPDATE "Tasks" AS task
                SET "RecurrenceStart" = task."DueDate",
                    "RecurrenceCreatedUntil" = (SELECT max(instance."DueDate") FROM "Tasks" AS instance WHERE instance."ParentTaskId" = task."Id")
                WHERE task."IsRecurring";
                """);

            // The last day was stored as its first moment. It is now its last one, so that the day is included.
            migrationBuilder.Sql("""
                UPDATE "Tasks"
                SET "RecurrenceEndDate" = "RecurrenceEndDate" + interval '1 day' - interval '1 millisecond'
                WHERE "RecurrenceEndDate" = date_trunc('day', "RecurrenceEndDate", 'UTC');
                """);

            // A late task that was just notified is not notified again.
            migrationBuilder.Sql("""
                UPDATE "Tasks" AS task
                SET "OverdueNotifiedAt" = (SELECT max(notification."CreatedAt") FROM "Notifications" AS notification
                                           WHERE notification."RelatedTaskId" = task."Id" AND notification."Type" = 'TaskOverdue');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "OverdueNotifiedAt",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "RecurrenceCreatedUntil",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "RecurrenceStart",
                table: "Tasks");

            migrationBuilder.DropColumn(
                name: "DigestSentAt",
                table: "BusinessUsers");
        }
    }
}
