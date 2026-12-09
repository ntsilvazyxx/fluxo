CREATE TABLE `task_process_bindings` (
  `taskId` CHAR(36) NOT NULL,
  `ruleVersionId` CHAR(36) NOT NULL,
  `calendarVersionId` CHAR(36) NOT NULL,
  `incidenceAt` DATETIME(3) NOT NULL,
  `analysisStartAt` DATETIME(3) NULL,
  `originalDeadlineAt` DATETIME(3) NULL,
  `validityEndsAt` DATETIME(3) NULL,
  PRIMARY KEY (`taskId`),
  CONSTRAINT `task_process_bindings_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `tasks` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_process_bindings_ruleVersionId_fkey` FOREIGN KEY (`ruleVersionId`) REFERENCES `administrative_rule_versions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `task_process_bindings_calendarVersionId_fkey` FOREIGN KEY (`calendarVersionId`) REFERENCES `calendar_versions` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
