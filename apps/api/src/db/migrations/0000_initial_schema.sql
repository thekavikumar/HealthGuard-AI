-- Migration: 0000_initial_schema
-- HealthGuard AI initial database schema

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Users
CREATE TABLE IF NOT EXISTS "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "auth0_sub" text NOT NULL UNIQUE,
  "email" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "users_auth0_sub_idx" ON "users" ("auth0_sub");

-- Portal connections
CREATE TABLE IF NOT EXISTS "portal_connections" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "portal_id" text NOT NULL,
  "vault_connection_id" text NOT NULL,
  "scopes" jsonb NOT NULL,
  "last_synced_at" timestamptz,
  "status" text NOT NULL DEFAULT 'active'
);

CREATE UNIQUE INDEX IF NOT EXISTS "portal_connections_user_portal_idx"
  ON "portal_connections" ("user_id", "portal_id");
CREATE INDEX IF NOT EXISTS "portal_connections_user_id_idx"
  ON "portal_connections" ("user_id");

-- Health graph entries
CREATE TABLE IF NOT EXISTS "health_graph_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "resource_type" text NOT NULL,
  "source_portal" text NOT NULL,
  "fhir_resource_id" text NOT NULL,
  "data" jsonb NOT NULL,
  "is_canonical" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "health_graph_user_resource_idx"
  ON "health_graph_entries" ("user_id", "resource_type");
CREATE INDEX IF NOT EXISTS "health_graph_user_portal_idx"
  ON "health_graph_entries" ("user_id", "source_portal");
CREATE UNIQUE INDEX IF NOT EXISTS "health_graph_fhir_id_idx"
  ON "health_graph_entries" ("user_id", "source_portal", "fhir_resource_id");

-- Function to auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER health_graph_updated_at
  BEFORE UPDATE ON "health_graph_entries"
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Conflicts
CREATE TABLE IF NOT EXISTS "conflicts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "resource_type" text NOT NULL,
  "field" text NOT NULL,
  "source_a_portal" text NOT NULL,
  "source_a_value" jsonb NOT NULL,
  "source_b_portal" text NOT NULL,
  "source_b_value" jsonb NOT NULL,
  "resolved_at" timestamptz,
  "resolution" jsonb DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS "conflicts_user_unresolved_idx"
  ON "conflicts" ("user_id", "resolved_at");

-- Alerts
CREATE TABLE IF NOT EXISTS "alerts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "type" text NOT NULL,
  "severity" text NOT NULL,
  "payload" jsonb NOT NULL,
  "acknowledged_at" timestamptz,
  "step_up_required" boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS "alerts_user_active_idx"
  ON "alerts" ("user_id", "acknowledged_at");
CREATE INDEX IF NOT EXISTS "alerts_user_severity_idx"
  ON "alerts" ("user_id", "severity");

-- Pre-visit briefs
CREATE TABLE IF NOT EXISTS "pre_visit_briefs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "appointment_id" text NOT NULL,
  "appointment_date" timestamptz NOT NULL,
  "provider_name" text NOT NULL,
  "specialty" text NOT NULL,
  "generated_at" timestamptz NOT NULL DEFAULT now(),
  "gcs_pdf_path" text,
  "gemini_questions" jsonb NOT NULL,
  "health_summary" text NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "briefs_user_appointment_idx"
  ON "pre_visit_briefs" ("user_id", "appointment_id");
CREATE INDEX IF NOT EXISTS "briefs_appointment_date_idx"
  ON "pre_visit_briefs" ("appointment_date");

-- Doctor shares
CREATE TABLE IF NOT EXISTS "doctor_shares" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "share_token" text NOT NULL UNIQUE,
  "scopes" jsonb NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "revoked_at" timestamptz,
  "last_accessed_at" timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS "doctor_shares_token_idx"
  ON "doctor_shares" ("share_token");
CREATE INDEX IF NOT EXISTS "doctor_shares_user_idx"
  ON "doctor_shares" ("user_id");

-- Audit log
CREATE TABLE IF NOT EXISTS "audit_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "actor" text NOT NULL,
  "action" text NOT NULL,
  "resource" text NOT NULL,
  "portal" text,
  "metadata" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "audit_log_user_created_idx"
  ON "audit_log" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "audit_log_actor_idx"
  ON "audit_log" ("actor");
