using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace LeadTracker.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class UseCanadianDollars : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "Currency",
                table: "Organizations",
                type: "character varying(5)",
                maxLength: 5,
                nullable: true,
                defaultValue: "CAD",
                oldClrType: typeof(string),
                oldType: "character varying(5)",
                oldMaxLength: 5,
                oldNullable: true,
                oldDefaultValue: "USD");

            // No screen ever offered a currency: "USD" is the old default, not a choice. Amounts are not converted.
            migrationBuilder.Sql("""UPDATE "Organizations" SET "Currency" = 'CAD' WHERE "Currency" = 'USD';""");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "Currency",
                table: "Organizations",
                type: "character varying(5)",
                maxLength: 5,
                nullable: true,
                defaultValue: "USD",
                oldClrType: typeof(string),
                oldType: "character varying(5)",
                oldMaxLength: 5,
                oldNullable: true,
                oldDefaultValue: "CAD");
        }
    }
}
