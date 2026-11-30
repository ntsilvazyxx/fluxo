-- Existing sessions have no trustworthy activity history and require a new login.
ALTER TABLE `user_sessions` ADD COLUMN `lastActivityAt` DATETIME(3) NULL;
