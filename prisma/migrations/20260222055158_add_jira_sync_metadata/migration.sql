-- AlterTable
ALTER TABLE "jira_connections" ADD COLUMN     "last_import_count" INTEGER,
ADD COLUMN     "last_import_error" TEXT,
ADD COLUMN     "last_imported_at" TIMESTAMP(3);
