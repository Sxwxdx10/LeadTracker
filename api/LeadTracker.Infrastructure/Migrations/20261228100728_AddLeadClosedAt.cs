using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LeadTracker.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddLeadClosedAt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "ClosedAt",
                table: "Leads",
                type: "timestamp with time zone",
                nullable: true);

            // The day a lead was won or lost was never kept. Its last change is the closest known date.
            migrationBuilder.Sql("""UPDATE "Leads" SET "ClosedAt" = "UpdatedAt" WHERE "Status" IN ('Won', 'Lost');""");

            migrationBuilder.CreateIndex(
                name: "IX_Leads_OrganizationId_ClosedAt",
                table: "Leads",
                columns: new[] { "OrganizationId", "ClosedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Leads_OrganizationId_ClosedAt",
                table: "Leads");

            migrationBuilder.DropColumn(
                name: "ClosedAt",
                table: "Leads");
        }
    }
}
