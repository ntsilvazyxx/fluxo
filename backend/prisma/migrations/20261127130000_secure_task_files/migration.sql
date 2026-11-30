-- Existing file metadata has no approval record. Preserve it and its bytes.
CREATE TABLE `task_file_gate` (
    `id` TINYINT UNSIGNED NOT NULL,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `task_file_gate` (`id`) VALUES (1);

CREATE TABLE `task_files` (
    `id` CHAR(36) NOT NULL,
    `storageKey` VARCHAR(512) NOT NULL,
    `uploadedById` CHAR(36) NOT NULL,
    `state` VARCHAR(16) NOT NULL,
    `sizeBytes` BIGINT UNSIGNED NOT NULL,
    `checksum` CHAR(64) NULL,
    `expiresAt` DATETIME(3) NULL,
    UNIQUE INDEX `task_files_storageKey_key` (`storageKey`),
    INDEX `task_files_state_expiresAt_idx` (`state`, `expiresAt`),
    INDEX `task_files_uploadedById_state_idx` (`uploadedById`, `state`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
