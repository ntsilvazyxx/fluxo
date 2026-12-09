CREATE TABLE `task_deliberations` (
  `id` CHAR(36) NOT NULL,
  `cycleId` CHAR(36) NOT NULL,
  `requestedById` CHAR(36) NOT NULL,
  `authorityId` CHAR(36) NOT NULL,
  `status` VARCHAR(24) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `task_deliberations_cycleId_createdAt_idx` (`cycleId`, `createdAt`),
  INDEX `task_deliberations_authorityId_status_idx` (`authorityId`, `status`),
  CONSTRAINT `task_deliberations_cycleId_fkey` FOREIGN KEY (`cycleId`) REFERENCES `task_cycles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_deliberations_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_deliberations_authorityId_fkey` FOREIGN KEY (`authorityId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `task_deliberation_events` (
  `id` CHAR(36) NOT NULL,
  `deliberationId` CHAR(36) NOT NULL,
  `actorId` CHAR(36) NOT NULL,
  `kind` VARCHAR(24) NOT NULL,
  `description` TEXT NOT NULL,
  `reason` TEXT NOT NULL,
  `sequence` INTEGER UNSIGNED NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE INDEX `task_deliberation_events_deliberationId_sequence_key` (`deliberationId`, `sequence`),
  CONSTRAINT `task_deliberation_events_deliberationId_fkey` FOREIGN KEY (`deliberationId`) REFERENCES `task_deliberations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_deliberation_events_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `task_deliberation_attachments` (
  `eventId` CHAR(36) NOT NULL,
  `attachmentId` CHAR(36) NOT NULL,
  PRIMARY KEY (`eventId`, `attachmentId`),
  UNIQUE INDEX `task_deliberation_attachments_attachmentId_key` (`attachmentId`),
  CONSTRAINT `task_deliberation_attachments_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `task_deliberation_events` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_deliberation_attachments_attachmentId_fkey` FOREIGN KEY (`attachmentId`) REFERENCES `task_attachments` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
