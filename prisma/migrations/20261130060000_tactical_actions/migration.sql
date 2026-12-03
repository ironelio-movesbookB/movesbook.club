CREATE TABLE `tactical_actions` (
  `id` VARCHAR(36) NOT NULL,
  `workspaceKind` VARCHAR(10) NOT NULL,
  `workspaceId` VARCHAR(191) NOT NULL,
  `coachId` VARCHAR(191) NOT NULL,
  `coachName` VARCHAR(255) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `title` VARCHAR(160) NOT NULL,
  `subtitle` VARCHAR(255) NOT NULL,
  `description` TEXT NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `revision` VARCHAR(36) NOT NULL,
  `media` JSON NOT NULL,
  PRIMARY KEY (`id`),
  INDEX `tactical_actions_workspace_idx` (`workspaceKind`, `workspaceId`, `createdAt`),
  INDEX `tactical_actions_coach_idx` (`workspaceKind`, `workspaceId`, `coachId`, `createdAt`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
