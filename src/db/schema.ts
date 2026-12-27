import { pgTable, uuid, text, timestamp, jsonb, boolean, real, integer, index } from "drizzle-orm/pg-core";
import type { AirEvent } from "@/lib/types";

export const events = pgTable("air_events", {
  id: uuid("id").primaryKey(),
  type: text("type").notNull(),
  regionId: text("region_id").notNull(),
  confidence: real("confidence").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  shadowMode: boolean("shadow_mode").notNull().default(false),
  demo: boolean("demo").notNull().default(false),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  payload: jsonb("payload").$type<AirEvent>().notNull(),
}, (table) => [index("air_events_active_idx").on(table.isActive, table.shadowMode), index("air_events_updated_idx").on(table.updatedAt)]);

export const sourceHealth = pgTable("air_source_health", {
  source: text("source").primaryKey(),
  status: text("status").notNull(),
  qualityScore: real("quality_score").notNull().default(1),
  failures: integer("failures").notNull().default(0),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  payload: jsonb("payload").notNull(),
});

export const clientMetrics = pgTable("air_client_metrics", {
  id: uuid("id").primaryKey(),
  displayLatencyMs: integer("display_latency_ms").notNull(),
  clientVersion: text("client_version").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable("air_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
