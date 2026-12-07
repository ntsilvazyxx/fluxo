-- Qualification candidate for the reference schema with a proven missing guard.
CREATE TRIGGER `trg_audit_events_append_only_update`
BEFORE UPDATE ON `audit_events`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Audit events are append-only';
END;
