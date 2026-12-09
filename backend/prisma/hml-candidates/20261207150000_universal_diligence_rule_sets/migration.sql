-- CreateTable: centralized, versioned, independent diligence rule sets
CREATE TABLE `diligence_rule_sets` (
  `id` CHAR(36) NOT NULL,
  `code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(160) NOT NULL,
  `version` INTEGER UNSIGNED NOT NULL DEFAULT 1,
  `status` VARCHAR(24) NOT NULL DEFAULT 'APPROVED',
  `isDefault` BOOLEAN NOT NULL DEFAULT false,
  `fictional` BOOLEAN NOT NULL DEFAULT false,
  `maxDiligences` INTEGER UNSIGNED NOT NULL,
  `suspendOnDispatch` BOOLEAN NOT NULL DEFAULT true,
  `timeoutPolicy` VARCHAR(24) NOT NULL DEFAULT 'RESUME_ON_CLOSE',
  `effectiveFrom` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `diligence_rule_sets_code_version_key`(`code`, `version`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable: ordered steps for each diligence rule set
CREATE TABLE `diligence_rule_steps` (
  `id` CHAR(36) NOT NULL,
  `ruleSetId` CHAR(36) NOT NULL,
  `position` INTEGER UNSIGNED NOT NULL,
  `days` INTEGER UNSIGNED NOT NULL,
  `unit` VARCHAR(24) NOT NULL,

  UNIQUE INDEX `diligence_rule_steps_ruleSetId_position_key`(`ruleSetId`, `position`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable: bind rule set to execution cycle (preventing mid-cycle rule switching)
ALTER TABLE `task_cycles`
  ADD COLUMN `diligenceRuleSetId` CHAR(36) NULL;

-- AlterTable: decouple task_diligences from mandatory administrative_rule_versions and bind per-cycle uniqueness
ALTER TABLE `task_diligences`
  MODIFY COLUMN `ruleVersionId` CHAR(36) NULL,
  ADD COLUMN `diligenceRuleSetId` CHAR(36) NULL,
  ADD INDEX `task_diligences_taskId_idx`(`taskId`),
  DROP INDEX `task_diligences_taskId_ordinal_key`,
  ADD UNIQUE INDEX `task_diligences_cycleId_ordinal_key`(`cycleId`, `ordinal`);

-- AddForeignKey
ALTER TABLE `diligence_rule_steps`
  ADD CONSTRAINT `diligence_rule_steps_ruleSetId_fkey`
  FOREIGN KEY (`ruleSetId`) REFERENCES `diligence_rule_sets`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `task_cycles`
  ADD CONSTRAINT `task_cycles_diligenceRuleSetId_fkey`
  FOREIGN KEY (`diligenceRuleSetId`) REFERENCES `diligence_rule_sets`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE `task_diligences`
  ADD CONSTRAINT `task_diligences_diligenceRuleSetId_fkey`
  FOREIGN KEY (`diligenceRuleSetId`) REFERENCES `diligence_rule_sets`(`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Seed centralized operational default rule (7 / 5 / 3 business days, max 3 per cycle; provisional operational standard)
INSERT INTO `diligence_rule_sets` (`id`, `code`, `name`, `version`, `status`, `isDefault`, `fictional`, `maxDiligences`, `suspendOnDispatch`, `timeoutPolicy`, `effectiveFrom`)
VALUES (
  '00000000-0000-4000-8000-000000000101',
  'OPERATIONAL_DEFAULT',
  'Padrão operacional de diligências (7 / 5 / 3 dias úteis)',
  1,
  'APPROVED',
  true,
  false,
  3,
  true,
  'RESUME_ON_CLOSE',
  '2026-01-01 00:00:00.000'
);

INSERT INTO `diligence_rule_steps` (`id`, `ruleSetId`, `position`, `days`, `unit`)
VALUES
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000101', 1, 7, 'BUSINESS_DAYS'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000101', 2, 5, 'BUSINESS_DAYS'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000101', 3, 3, 'BUSINESS_DAYS');
