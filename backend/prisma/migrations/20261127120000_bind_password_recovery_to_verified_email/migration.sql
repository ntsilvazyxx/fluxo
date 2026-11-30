-- Existing accounts and previously issued tokens remain unverified.
ALTER TABLE `users`
  ADD COLUMN `recoveryEmailVerified` VARCHAR(254) NULL,
  ADD COLUMN `recoveryEmailVerifiedAt` DATETIME(3) NULL;

ALTER TABLE `password_reset_tokens`
  ADD COLUMN `recoveryEmail` VARCHAR(254) NULL,
  ADD COLUMN `recoveryEmailVerifiedAt` DATETIME(3) NULL;

CREATE TRIGGER `trg_users_clear_recovery_email_verification`
BEFORE UPDATE ON `users` FOR EACH ROW
SET NEW.recoveryEmailVerified = IF(BINARY NEW.emailNormalized = BINARY OLD.emailNormalized, NEW.recoveryEmailVerified, NULL),
    NEW.recoveryEmailVerifiedAt = IF(BINARY NEW.emailNormalized = BINARY OLD.emailNormalized, NEW.recoveryEmailVerifiedAt, NULL);
