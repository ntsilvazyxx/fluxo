CREATE TABLE `task_file_binaries` (
    `taskFileId` CHAR(36) NOT NULL,
    `content` LONGBLOB NOT NULL,
    `stagingPending` BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (`taskFileId`),
    INDEX `task_file_binaries_stagingPending_taskFileId_idx` (`stagingPending`, `taskFileId`),
    CONSTRAINT `task_file_binaries_taskFileId_fkey` FOREIGN KEY (`taskFileId`) REFERENCES `task_files` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT `task_file_binaries_size_check` CHECK (OCTET_LENGTH(`content`) BETWEEN 1 AND 20971520)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `chat_attachment_binaries` (
    `attachmentId` CHAR(36) NOT NULL,
    `content` LONGBLOB NOT NULL,
    `stagingPending` BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (`attachmentId`),
    INDEX `chat_attachment_binaries_stagingPending_attachmentId_idx` (`stagingPending`, `attachmentId`),
    CONSTRAINT `chat_attachment_binaries_attachmentId_fkey` FOREIGN KEY (`attachmentId`) REFERENCES `chat_message_attachments` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT `chat_attachment_binaries_size_check` CHECK (OCTET_LENGTH(`content`) BETWEEN 1 AND 20971520)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
