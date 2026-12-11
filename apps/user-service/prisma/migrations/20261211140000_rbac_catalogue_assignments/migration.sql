-- CreateEnum
CREATE TYPE "RoleScope" AS ENUM ('PLATFORM', 'EVENT');

-- CreateEnum
CREATE TYPE "EventAssignmentStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateTable
CREATE TABLE "Role" (
    "id" UUID NOT NULL,
    "scope" "RoleScope" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Permission" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "scope" "RoleScope" NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RolePermission" (
    "id" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformRole" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "assignedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlatformRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventAssignment" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "status" "EventAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "assignedById" UUID,
    "revokedAt" TIMESTAMPTZ(3),
    "revocationReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "EventAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Role_scope_name_key" ON "Role"("scope", "name");

-- CreateIndex
CREATE INDEX "Permission_scope_idx" ON "Permission"("scope");

-- CreateIndex
CREATE UNIQUE INDEX "Permission_code_key" ON "Permission"("code");

-- CreateIndex
CREATE UNIQUE INDEX "RolePermission_roleId_permissionId_key" ON "RolePermission"("roleId", "permissionId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformRole_userId_roleId_key" ON "PlatformRole"("userId", "roleId");

-- CreateIndex
CREATE INDEX "EventAssignment_userId_status_idx" ON "EventAssignment"("userId", "status");

-- CreateIndex
CREATE INDEX "EventAssignment_eventId_status_idx" ON "EventAssignment"("eventId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EventAssignment_eventId_userId_roleId_key" ON "EventAssignment"("eventId", "userId", "roleId");

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformRole" ADD CONSTRAINT "PlatformRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformRole" ADD CONSTRAINT "PlatformRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAssignment" ADD CONSTRAINT "EventAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAssignment" ADD CONSTRAINT "EventAssignment_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed canonical Design.md §7.2 system roles and permission catalogue
INSERT INTO "Permission" ("id", "code", "scope", "description") VALUES
  ('10000000-0000-4000-8000-000000000001', 'users.manage', 'PLATFORM', 'Create, update, activate, and deactivate platform users'),
  ('10000000-0000-4000-8000-000000000002', 'roles.read', 'PLATFORM', 'Read role and permission catalogue definitions'),
  ('10000000-0000-4000-8000-000000000003', 'roles.manage', 'PLATFORM', 'Create and update platform/event roles within delegation ceiling'),
  ('10000000-0000-4000-8000-000000000004', 'events.create', 'PLATFORM', 'Create new wedding events'),
  ('10000000-0000-4000-8000-000000000005', 'audit.read.platform', 'PLATFORM', 'Read platform-wide security and operational audit entries'),
  ('10000000-0000-4000-8000-000000000006', 'settings.platform.manage', 'PLATFORM', 'Manage platform configuration settings'),
  ('20000000-0000-4000-8000-000000000001', 'events.read', 'EVENT', 'View assigned wedding event details'),
  ('20000000-0000-4000-8000-000000000002', 'events.update', 'EVENT', 'Update assigned wedding event metadata'),
  ('20000000-0000-4000-8000-000000000003', 'events.transition', 'EVENT', 'Transition event lifecycle state including archive and reopen'),
  ('20000000-0000-4000-8000-000000000004', 'settings.event.manage', 'EVENT', 'Manage event-level currency and operational settings'),
  ('20000000-0000-4000-8000-000000000005', 'staff.manage', 'EVENT', 'Manage event staff assignments within delegation ceiling'),
  ('20000000-0000-4000-8000-000000000006', 'guests.read', 'EVENT', 'Read event guest directory and groups'),
  ('20000000-0000-4000-8000-000000000007', 'guests.write', 'EVENT', 'Create and update event guests'),
  ('20000000-0000-4000-8000-000000000008', 'guests.archive', 'EVENT', 'Archive event guest entries'),
  ('20000000-0000-4000-8000-000000000009', 'guests.import', 'EVENT', 'Import event guest CSV batches'),
  ('20000000-0000-4000-8000-000000000010', 'groups.manage', 'EVENT', 'Manage guest categories and groups'),
  ('20000000-0000-4000-8000-000000000011', 'invitations.manage', 'EVENT', 'Create, send, resend, and cancel invitations'),
  ('20000000-0000-4000-8000-000000000012', 'rsvp.read', 'EVENT', 'Read invitation RSVP status and history'),
  ('20000000-0000-4000-8000-000000000013', 'rsvp.write', 'EVENT', 'Record staff-managed RSVP responses'),
  ('20000000-0000-4000-8000-000000000014', 'gifts.read', 'EVENT', 'Read event gifts and verification history'),
  ('20000000-0000-4000-8000-000000000015', 'gifts.submit', 'EVENT', 'Submit new cash or physical gift records'),
  ('20000000-0000-4000-8000-000000000016', 'gifts.verify', 'EVENT', 'Verify, reject, or request correction on pending gifts'),
  ('20000000-0000-4000-8000-000000000017', 'gifts.correct.request', 'EVENT', 'Request correction revisions on verified gifts'),
  ('20000000-0000-4000-8000-000000000018', 'gifts.correct.approve', 'EVENT', 'Approve or reject gift correction requests'),
  ('20000000-0000-4000-8000-000000000019', 'gifts.categories.manage', 'EVENT', 'Manage event gift categories'),
  ('20000000-0000-4000-8000-000000000020', 'collection.manage', 'EVENT', 'Create, open, close, and reopen collection sessions'),
  ('20000000-0000-4000-8000-000000000021', 'collection.assign', 'EVENT', 'Assign collectors to collection sessions'),
  ('20000000-0000-4000-8000-000000000022', 'dashboard.read', 'EVENT', 'Read event summary dashboards'),
  ('20000000-0000-4000-8000-000000000023', 'reports.read', 'EVENT', 'Read detailed event gift reports'),
  ('20000000-0000-4000-8000-000000000024', 'reports.export', 'EVENT', 'Generate and download authorized event exports'),
  ('20000000-0000-4000-8000-000000000025', 'files.upload', 'EVENT', 'Create private file upload intents and complete uploads'),
  ('20000000-0000-4000-8000-000000000026', 'files.download', 'EVENT', 'Download private event attachments'),
  ('20000000-0000-4000-8000-000000000027', 'files.delete', 'EVENT', 'Delete removable file attachments'),
  ('20000000-0000-4000-8000-000000000028', 'audit.read.event', 'EVENT', 'Read event-scoped audit logs')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "Role" ("id", "scope", "name", "description", "isSystem", "version", "updatedAt") VALUES
  ('30000000-0000-4000-8000-000000000001', 'PLATFORM', 'PLATFORM_ADMIN', 'Platform administrator managing accounts, roles, and platform settings without private event access', true, 1, CURRENT_TIMESTAMP),
  ('30000000-0000-4000-8000-000000000002', 'EVENT', 'OWNER', 'Wedding event owner holding complete event-scoped authority', true, 1, CURRENT_TIMESTAMP),
  ('30000000-0000-4000-8000-000000000003', 'EVENT', 'EVENT_ADMIN', 'Delegated wedding administrator without lifecycle transition or destructive file authority', true, 1, CURRENT_TIMESTAMP),
  ('30000000-0000-4000-8000-000000000004', 'EVENT', 'COLLECTOR', 'Wedding gift collector permitted guest lookup/entry and gift submission', true, 1, CURRENT_TIMESTAMP),
  ('30000000-0000-4000-8000-000000000005', 'EVENT', 'VIEWER', 'Read-only event observer permitted authorized dashboards and reports', true, 1, CURRENT_TIMESTAMP)
ON CONFLICT ("scope", "name") DO NOTHING;

-- PLATFORM_ADMIN receives all PLATFORM permissions
INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT
  ('40000000-0000-4000-8000-' || lpad(row_number() over (order by "code")::text, 12, '0'))::uuid,
  '30000000-0000-4000-8000-000000000001'::uuid,
  "id"
FROM "Permission"
WHERE "scope" = 'PLATFORM'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- OWNER receives all EVENT permissions
INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT
  ('41000000-0000-4000-8000-' || lpad(row_number() over (order by "code")::text, 12, '0'))::uuid,
  '30000000-0000-4000-8000-000000000002'::uuid,
  "id"
FROM "Permission"
WHERE "scope" = 'EVENT'
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- EVENT_ADMIN receives delegated EVENT operational permissions (excludes events.transition and files.delete)
INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT
  ('42000000-0000-4000-8000-' || lpad(row_number() over (order by "code")::text, 12, '0'))::uuid,
  '30000000-0000-4000-8000-000000000003'::uuid,
  "id"
FROM "Permission"
WHERE "scope" = 'EVENT' AND "code" NOT IN ('events.transition', 'files.delete')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- COLLECTOR defaults
INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT
  ('43000000-0000-4000-8000-' || lpad(row_number() over (order by "code")::text, 12, '0'))::uuid,
  '30000000-0000-4000-8000-000000000004'::uuid,
  "id"
FROM "Permission"
WHERE "code" IN ('events.read', 'guests.read', 'guests.write', 'gifts.read', 'gifts.submit', 'files.upload')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;

-- VIEWER defaults
INSERT INTO "RolePermission" ("id", "roleId", "permissionId")
SELECT
  ('44000000-0000-4000-8000-' || lpad(row_number() over (order by "code")::text, 12, '0'))::uuid,
  '30000000-0000-4000-8000-000000000005'::uuid,
  "id"
FROM "Permission"
WHERE "code" IN ('events.read', 'guests.read', 'gifts.read', 'dashboard.read', 'reports.read')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
