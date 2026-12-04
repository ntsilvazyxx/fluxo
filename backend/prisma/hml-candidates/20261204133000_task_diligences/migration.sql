CREATE TABLE `task_diligences` (
  `id` CHAR(36) NOT NULL,
  `taskId` CHAR(36) NOT NULL,
  `cycleId` CHAR(36) NOT NULL,
  `ruleVersionId` CHAR(36) NOT NULL,
  `createdById` CHAR(36) NOT NULL,
  `recipientId` CHAR(36) NULL,
  `recipientName` VARCHAR(160) NOT NULL,
  `recipientType` VARCHAR(16) NOT NULL,
  `recipientEmail` VARCHAR(254) NULL,
  `status` VARCHAR(24) NOT NULL,
  `ordinal` INTEGER UNSIGNED NULL,
  `days` INTEGER UNSIGNED NOT NULL,
  `unit` VARCHAR(24) NOT NULL,
  `sentAt` DATETIME(3) NULL,
  `dueAt` DATETIME(3) NULL,
  `responseAt` DATETIME(3) NULL,
  `receivedAt` DATETIME(3) NULL,
  `suspendFrom` DATETIME(3) NULL,
  `suspendUntil` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `task_diligences_taskId_ordinal_key` (`taskId`, `ordinal`),
  CONSTRAINT `task_diligences_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `tasks` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_diligences_cycleId_fkey` FOREIGN KEY (`cycleId`) REFERENCES `task_cycles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_diligences_ruleVersionId_fkey` FOREIGN KEY (`ruleVersionId`) REFERENCES `administrative_rule_versions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_diligences_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_diligences_recipientId_fkey` FOREIGN KEY (`recipientId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `task_diligence_events` (
  `id` CHAR(36) NOT NULL,
  `diligenceId` CHAR(36) NOT NULL,
  `actorId` CHAR(36) NOT NULL,
  `kind` VARCHAR(24) NOT NULL,
  `details` TEXT NOT NULL,
  `officialReference` VARCHAR(255) NULL,
  `occurredAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  CONSTRAINT `task_diligence_events_diligenceId_fkey` FOREIGN KEY (`diligenceId`) REFERENCES `task_diligences` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_diligence_events_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `task_diligence_attachments` (
  `eventId` CHAR(36) NOT NULL,
  `attachmentId` CHAR(36) NOT NULL,
  PRIMARY KEY (`eventId`, `attachmentId`),
  UNIQUE INDEX `task_diligence_attachments_attachmentId_key` (`attachmentId`),
  CONSTRAINT `task_diligence_attachments_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `task_diligence_events` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_diligence_attachments_attachmentId_fkey` FOREIGN KEY (`attachmentId`) REFERENCES `task_attachments` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
