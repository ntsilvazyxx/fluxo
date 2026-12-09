CREATE TABLE `task_administrative_manifestations` (
  `id` CHAR(36) NOT NULL,
  `taskId` CHAR(36) NOT NULL,
  `cycleId` CHAR(36) NOT NULL,
  `registeredById` CHAR(36) NOT NULL,
  `reference` VARCHAR(255) NOT NULL,
  `description` TEXT NOT NULL,
  `occurredAt` DATETIME(3) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `task_administrative_manifestations_taskId_occurredAt_idx` (`taskId`, `occurredAt`),
  CONSTRAINT `task_administrative_manifestations_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `tasks` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_administrative_manifestations_cycleId_fkey` FOREIGN KEY (`cycleId`) REFERENCES `task_cycles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_administrative_manifestations_registeredById_fkey` FOREIGN KEY (`registeredById`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
