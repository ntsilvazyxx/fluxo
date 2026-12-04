CREATE TABLE `task_links` (
  `id` CHAR(36) NOT NULL,
  `taskId` CHAR(36) NOT NULL,
  `url` VARCHAR(2048) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  INDEX `task_links_taskId_createdAt_idx` (`taskId`, `createdAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `task_links_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `tasks` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
