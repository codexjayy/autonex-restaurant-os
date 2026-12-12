-- ORDINO Step 9F — Issue 1: SubscriptionStatus Enum Parity
-- Adds missing enum values PAST_DUE and CANCELLED present in prisma/schema.prisma
-- so fresh database deployments match the development schema identically.
-- Safe and idempotent on databases that already have these enum values.

ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PAST_DUE';
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

