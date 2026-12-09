CREATE TABLE `process_categories` (
  `id` CHAR(36) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `process_categories_name_key` (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `process_types` (
  `id` CHAR(36) NOT NULL,
  `categoryId` CHAR(36) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `process_types_categoryId_name_key` (`categoryId`, `name`),
  CONSTRAINT `process_types_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `process_categories` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `administrative_actions` (
  `id` CHAR(36) NOT NULL,
  `processTypeId` CHAR(36) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `administrative_actions_processTypeId_name_key` (`processTypeId`, `name`),
  CONSTRAINT `administrative_actions_processTypeId_fkey` FOREIGN KEY (`processTypeId`) REFERENCES `process_types` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `administrative_rule_versions` (
  `id` CHAR(36) NOT NULL,
  `actionId` CHAR(36) NOT NULL,
  `authorId` CHAR(36) NOT NULL,
  `approvedById` CHAR(36) NULL,
  `revision` INTEGER UNSIGNED NOT NULL,
  `status` VARCHAR(24) NOT NULL,
  `analysisDays` INTEGER UNSIGNED NULL,
  `unit` VARCHAR(24) NOT NULL,
  `startEvent` VARCHAR(32) NOT NULL,
  `effectiveFrom` DATETIME(3) NULL,
  `approvedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `reference` VARCHAR(255) NOT NULL,
  `justification` TEXT NOT NULL,
  `pendingDefinition` TEXT NULL,
  `transitionNotes` TEXT NULL,
  `suspendOnDispatch` BOOLEAN NOT NULL,
  `timeoutPolicy` VARCHAR(32) NOT NULL,
  `extensionLimit` INTEGER UNSIGNED NOT NULL,
  `extensionDays` INTEGER UNSIGNED NULL,
  `noticeBeforeDays` INTEGER UNSIGNED NOT NULL,
  `validityLeadDays` INTEGER UNSIGNED NULL,
  `fictional` BOOLEAN NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `administrative_rule_versions_actionId_revision_key` (`actionId`, `revision`),
  UNIQUE INDEX `administrative_rule_versions_actionId_effectiveFrom_key` (`actionId`, `effectiveFrom`),
  CONSTRAINT `administrative_rule_versions_actionId_fkey` FOREIGN KEY (`actionId`) REFERENCES `administrative_actions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `administrative_rule_versions_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `administrative_rule_versions_approvedById_fkey` FOREIGN KEY (`approvedById`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `administrative_diligence_steps` (
  `id` CHAR(36) NOT NULL,
  `ruleVersionId` CHAR(36) NOT NULL,
  `position` INTEGER UNSIGNED NOT NULL,
  `days` INTEGER UNSIGNED NULL,
  `unit` VARCHAR(24) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE INDEX `administrative_diligence_steps_ruleVersionId_position_key` (`ruleVersionId`, `position`),
  CONSTRAINT `administrative_diligence_steps_ruleVersionId_fkey` FOREIGN KEY (`ruleVersionId`) REFERENCES `administrative_rule_versions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
