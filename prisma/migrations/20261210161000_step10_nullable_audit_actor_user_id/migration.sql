-- ORDINO Step 10 — Task 4: Allow nullable actor_user_id on audit_logs
-- Unauthenticated QR table guests and payment webhooks are not rows in `users`.
-- Dropping NOT NULL on `audit_logs.actor_user_id` preserves the Restrict FK for
-- authenticated staff users while allowing guest/webhook audit trails with
-- structured identity metadata in `after_json` (e.g. guestId, guestName).

ALTER TABLE "audit_logs" ALTER COLUMN "actor_user_id" DROP NOT NULL;

