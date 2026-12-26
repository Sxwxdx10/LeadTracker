using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LeadTracker.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class KeepDigestDay : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "LastDigestDay",
                table: "BusinessUsers",
                type: "date",
                nullable: true);

            // The digests were sent at 11:00 UTC, with the tasks of that UTC day.
            migrationBuilder.Sql("""UPDATE "BusinessUsers" SET "LastDigestDay" = ("DigestSentAt" AT TIME ZONE 'UTC')::date;""");

            migrationBuilder.DropColumn(
                name: "DigestSentAt",
                table: "BusinessUsers");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "DigestSentAt",
                table: "BusinessUsers",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.Sql("""UPDATE "BusinessUsers" SET "DigestSentAt" = ("LastDigestDay" + time '11:00') AT TIME ZONE 'UTC';""");

            migrationBuilder.DropColumn(
                name: "LastDigestDay",
                table: "BusinessUsers");
        }
    }
}
