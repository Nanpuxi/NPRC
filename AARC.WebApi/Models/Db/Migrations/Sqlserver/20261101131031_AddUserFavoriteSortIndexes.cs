using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AARC.WebApi.Models.Db.Migrations.Sqlserver
{
    /// <inheritdoc />
    public partial class AddUserFavoriteSortIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_UserFavorites_Type_Deleted_LastActive",
                table: "UserFavorites",
                columns: new[] { "Type", "Deleted", "LastActive" });

            migrationBuilder.CreateIndex(
                name: "IX_UserFavorites_Type_ObjectId_Deleted",
                table: "UserFavorites",
                columns: new[] { "Type", "ObjectId", "Deleted" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_UserFavorites_Type_Deleted_LastActive",
                table: "UserFavorites");

            migrationBuilder.DropIndex(
                name: "IX_UserFavorites_Type_ObjectId_Deleted",
                table: "UserFavorites");
        }
    }
}
