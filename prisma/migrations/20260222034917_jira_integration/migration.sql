/*
  Warnings:

  - A unique constraint covering the columns `[external_id]` on the table `tasks` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "external_id" TEXT,
ADD COLUMN     "external_key" TEXT,
ADD COLUMN     "external_source" TEXT;

-- CreateTable
CREATE TABLE "jira_connections" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "api_token" TEXT NOT NULL,
    "project_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "jira_connections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "jira_connections_user_id_key" ON "jira_connections"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_external_id_key" ON "tasks"("external_id");

-- AddForeignKey
ALTER TABLE "jira_connections" ADD CONSTRAINT "jira_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
