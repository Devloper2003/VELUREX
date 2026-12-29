-- ─────────────────────────────────────────────────────────────────────────────
-- VELUREX HMS v2.12.0 — Meta (Facebook/Instagram) integration + WhatsApp inbox
-- + platform WhatsApp broadcast history.
--
-- Additive only — no existing rows or columns are touched. Apply with:
--   psql "$DIRECT_URL" -f prisma/manual-migrations/v2.12.0_meta_whatsapp.sql
-- (or run `bun run db:push` from a machine holding the same credentials).
-- ─────────────────────────────────────────────────────────────────────────────

-- Guest replies arriving via the Meta WhatsApp webhook
CREATE TABLE IF NOT EXISTS "WhatsAppInbound" (
  "id"          TEXT PRIMARY KEY,
  "propertyId"  TEXT NOT NULL,
  "fromPhone"   TEXT NOT NULL,
  "text"        TEXT NOT NULL DEFAULT '',
  "waMessageId" TEXT NOT NULL DEFAULT '',
  "repliedAt"   TIMESTAMP(3),
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "WhatsAppInbound_propertyId_createdAt_idx" ON "WhatsAppInbound"("propertyId", "createdAt");

-- Platform-owner → hotel-owner WhatsApp broadcast log
CREATE TABLE IF NOT EXISTS "PlatformWhatsAppMessage" (
  "id"           TEXT PRIMARY KEY,
  "businessId"   TEXT NOT NULL DEFAULT '',
  "businessName" TEXT NOT NULL DEFAULT '',
  "toPhone"      TEXT NOT NULL,
  "toName"       TEXT NOT NULL DEFAULT '',
  "body"         TEXT NOT NULL,
  "status"       TEXT NOT NULL DEFAULT 'queued',
  "error"        TEXT NOT NULL DEFAULT '',
  "providerId"   TEXT NOT NULL DEFAULT '',
  "sentBy"       TEXT NOT NULL DEFAULT '',
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Per-tenant Meta app/page/token configuration
CREATE TABLE IF NOT EXISTS "MetaIntegration" (
  "id"             TEXT PRIMARY KEY,
  "propertyId"     TEXT NOT NULL,
  "appId"          TEXT NOT NULL DEFAULT '',
  "appSecretEnc"   TEXT NOT NULL DEFAULT '',
  "pageId"         TEXT NOT NULL DEFAULT '',
  "instagramId"    TEXT NOT NULL DEFAULT '',
  "adAccountId"    TEXT NOT NULL DEFAULT '',
  "accessTokenEnc" TEXT NOT NULL DEFAULT '',
  "verifyToken"    TEXT NOT NULL DEFAULT '',
  "status"         TEXT NOT NULL DEFAULT 'disconnected',
  "lastError"      TEXT NOT NULL DEFAULT '',
  "lastCheckedAt"  TIMESTAMP(3),
  "connectedAt"    TIMESTAMP(3),
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "MetaIntegration_propertyId_key" ON "MetaIntegration"("propertyId");

-- Lead-ads responses pulled/pushed from Meta
CREATE TABLE IF NOT EXISTS "MetaLead" (
  "id"         TEXT PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "leadgenId"  TEXT NOT NULL,
  "formId"     TEXT NOT NULL DEFAULT '',
  "formName"   TEXT NOT NULL DEFAULT '',
  "name"       TEXT NOT NULL DEFAULT '',
  "email"      TEXT NOT NULL DEFAULT '',
  "phone"      TEXT NOT NULL DEFAULT '',
  "message"    TEXT NOT NULL DEFAULT '',
  "source"     TEXT NOT NULL DEFAULT 'facebook',
  "status"     TEXT NOT NULL DEFAULT 'new',
  "notes"      TEXT NOT NULL DEFAULT '',
  "rawJson"    TEXT NOT NULL DEFAULT '{}',
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "MetaLead_leadgenId_key" ON "MetaLead"("leadgenId");
CREATE INDEX IF NOT EXISTS "MetaLead_propertyId_status_createdAt_idx" ON "MetaLead"("propertyId", "status", "createdAt");

-- Facebook / Instagram DM conversations (inbound + replies)
CREATE TABLE IF NOT EXISTS "SocialMessage" (
  "id"         TEXT PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "channel"    TEXT NOT NULL DEFAULT 'facebook',
  "direction"  TEXT NOT NULL DEFAULT 'inbound',
  "externalId" TEXT NOT NULL DEFAULT '',
  "senderId"   TEXT NOT NULL DEFAULT '',
  "senderName" TEXT NOT NULL DEFAULT '',
  "text"       TEXT NOT NULL DEFAULT '',
  "status"     TEXT NOT NULL DEFAULT 'delivered',
  "threadKey"  TEXT NOT NULL DEFAULT '',
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "SocialMessage_propertyId_channel_threadKey_createdAt_idx" ON "SocialMessage"("propertyId", "channel", "threadKey", "createdAt");

-- Ad campaigns mirrored from the Meta Marketing API on each sync
CREATE TABLE IF NOT EXISTS "MetaAdCampaign" (
  "id"              TEXT PRIMARY KEY,
  "propertyId"      TEXT NOT NULL,
  "campaignId"      TEXT NOT NULL,
  "name"            TEXT NOT NULL,
  "objective"       TEXT NOT NULL DEFAULT '',
  "status"          TEXT NOT NULL DEFAULT 'paused',
  "effectiveStatus" TEXT NOT NULL DEFAULT '',
  "dailyBudget"     DOUBLE PRECISION NOT NULL DEFAULT 0,
  "lifetimeBudget"  DOUBLE PRECISION NOT NULL DEFAULT 0,
  "spend"           DOUBLE PRECISION NOT NULL DEFAULT 0,
  "impressions"     INTEGER NOT NULL DEFAULT 0,
  "clicks"          INTEGER NOT NULL DEFAULT 0,
  "leads"           INTEGER NOT NULL DEFAULT 0,
  "reach"           INTEGER NOT NULL DEFAULT 0,
  "syncedAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "MetaAdCampaign_propertyId_campaignId_key" ON "MetaAdCampaign"("propertyId", "campaignId");
CREATE INDEX IF NOT EXISTS "MetaAdCampaign_propertyId_syncedAt_idx" ON "MetaAdCampaign"("propertyId", "syncedAt");

-- Foreign keys (no cascade — data is retained even if a property is removed)
CREATE INDEX IF NOT EXISTS "WhatsAppInbound_propertyId_fkey" ON "WhatsAppInbound"("propertyId");
CREATE INDEX IF NOT EXISTS "MetaIntegration_propertyId_fkey" ON "MetaIntegration"("propertyId");
CREATE INDEX IF NOT EXISTS "MetaLead_propertyId_fkey" ON "MetaLead"("propertyId");
CREATE INDEX IF NOT EXISTS "SocialMessage_propertyId_fkey" ON "SocialMessage"("propertyId");
CREATE INDEX IF NOT EXISTS "MetaAdCampaign_propertyId_fkey" ON "MetaAdCampaign"("propertyId");
