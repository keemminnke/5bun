import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * 5BUN schema.
 *
 * Conventions
 * - ids are readable strings (`store_1`, `hold_a1b2`) so demo screenshots stay legible.
 * - timestamps are ISO-8601 UTC strings (`2026-08-12T10:04:00.000Z`); they sort lexicographically.
 * - money is stored as integer KRW (no cents in this market).
 * - the truth about stock lives here, never in a model response.
 */

const nowSql = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;

export const merchants = sqliteTable("merchants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  ownerName: text("owner_name").notNull(),
  createdAt: text("created_at").notNull().default(nowSql),
});

export const merchantUsers = sqliteTable("merchant_users", {
  id: text("id").primaryKey(),
  merchantId: text("merchant_id")
    .notNull()
    .references(() => merchants.id),
  name: text("name").notNull(),
  role: text("role", { enum: ["OWNER", "STAFF"] })
    .notNull()
    .default("STAFF"),
  createdAt: text("created_at").notNull().default(nowSql),
});

export const stores = sqliteTable("stores", {
  id: text("id").primaryKey(),
  merchantId: text("merchant_id")
    .notNull()
    .references(() => merchants.id),
  name: text("name").notNull(),
  address: text("address").notNull(),
  latitude: real("latitude").notNull(),
  longitude: real("longitude").notNull(),
  openTime: text("open_time").notNull(), // "11:00"
  closeTime: text("close_time").notNull(), // "21:00"
  hoursNote: text("hours_note"),
  phone: text("phone"),
  /** Health of the (simulated) POS connector — feeds the confidence penalty. */
  connectorStatus: text("connector_status", {
    enum: ["HEALTHY", "DEGRADED", "NONE"],
  })
    .notNull()
    .default("HEALTHY"),
  connectorKind: text("connector_kind", {
    enum: ["POS", "CSV", "MANUAL"],
  })
    .notNull()
    .default("POS"),
  createdAt: text("created_at").notNull().default(nowSql),
});

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    brand: text("brand").notNull(),
    category: text("category").notNull(),
    color: text("color").notNull(),
    size: text("size").notNull(),
    gender: text("gender", { enum: ["MEN", "WOMEN", "UNISEX"] })
      .notNull()
      .default("UNISEX"),
    price: integer("price").notNull(),
    unitCost: integer("unit_cost").notNull(),
    sku: text("sku").notNull(),
    description: text("description"),
    /**
     * JSON array of constraint tags the gift search filters on:
     * local_made · handmade · mass_produced · carry_on_safe · liquid · fragrance ·
     * packable_small · functional · minimal · neutral_tone
     */
    tags: text("tags").notNull().default("[]"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [
    index("products_category_idx").on(t.category),
    index("products_color_size_idx").on(t.color, t.size),
  ],
);

export const inventorySnapshots = sqliteTable(
  "inventory_snapshots",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    /** On-hand units at observation time. Reserved units are derived from holds. */
    quantity: integer("quantity").notNull(),
    source: text("source", {
      enum: ["POS", "MERCHANT_CONFIRMED", "CSV_UPLOAD", "MANUAL", "AGENT_RECEIVING"],
    }).notNull(),
    observedAt: text("observed_at").notNull(),
    /** Confidence computed by the server rule engine at write time (recomputed on read). */
    confidence: real("confidence").notNull(),
    connectorStatus: text("connector_status", {
      enum: ["HEALTHY", "DEGRADED", "NONE"],
    })
      .notNull()
      .default("HEALTHY"),
    note: text("note"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [
    index("snap_store_product_observed_idx").on(t.storeId, t.productId, t.observedAt),
  ],
);

export const HOLD_STATUSES = [
  "REQUESTED",
  "PENDING_MERCHANT",
  "CONFIRMED",
  "READY",
  "PICKED_UP",
  "REJECTED",
  "CANCELLED",
  "EXPIRED",
] as const;

export const holds = sqliteTable(
  "holds",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").notNull(),
    customerName: text("customer_name"),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull().default(1),
    status: text("status", { enum: HOLD_STATUSES }).notNull(),
    requestedUntil: text("requested_until").notNull(),
    expiresAt: text("expires_at").notNull(),
    pickupCode: text("pickup_code").notNull(),
    /** observed_at of the snapshot the consumer agent saw when it asked. */
    inventoryObservedAt: text("inventory_observed_at"),
    /** Machine reason code from the merchant agent decision. */
    reason: text("reason"),
    reasonDetail: text("reason_detail"),
    customerNote: text("customer_note"),
    idempotencyKey: text("idempotency_key").notNull(),
    extensionCount: integer("extension_count").notNull().default(0),
    createdAt: text("created_at").notNull().default(nowSql),
    updatedAt: text("updated_at").notNull().default(nowSql),
  },
  (t) => [
    uniqueIndex("holds_idempotency_key_uq").on(t.idempotencyKey),
    index("holds_store_status_idx").on(t.storeId, t.status),
    index("holds_product_status_idx").on(t.productId, t.status),
    index("holds_session_idx").on(t.sessionId),
  ],
);

export const holdEvents = sqliteTable(
  "hold_events",
  {
    id: text("id").primaryKey(),
    holdId: text("hold_id")
      .notNull()
      .references(() => holds.id),
    actor: text("actor", {
      enum: [
        "CONSUMER_AGENT",
        "MERCHANT_AGENT",
        "MERCHANT_USER",
        "CUSTOMER_SERVICE_AGENT",
        "SYSTEM",
      ],
    }).notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    note: text("note"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [index("hold_events_hold_idx").on(t.holdId, t.createdAt)],
);

export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    type: text("type", {
      enum: ["SALE", "RECEIVING", "ADJUSTMENT", "SHRINK", "RETURN"],
    }).notNull(),
    quantityDelta: integer("quantity_delta").notNull(),
    source: text("source", {
      enum: ["POS", "MERCHANT_USER", "MERCHANT_AGENT", "PURCHASE_ORDER", "SEED"],
    }).notNull(),
    referenceId: text("reference_id"),
    occurredAt: text("occurred_at").notNull(),
    note: text("note"),
  },
  (t) => [
    index("movements_store_product_idx").on(t.storeId, t.productId, t.occurredAt),
  ],
);

export const suppliers = sqliteTable("suppliers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  leadTimeDays: integer("lead_time_days").notNull(),
  minimumOrderQuantity: integer("minimum_order_quantity").notNull().default(1),
  contactStub: text("contact_stub").notNull(),
  createdAt: text("created_at").notNull().default(nowSql),
});

export const reorderRules = sqliteTable(
  "reorder_rules",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    reorderPoint: integer("reorder_point").notNull(),
    targetStock: integer("target_stock").notNull(),
    safetyStock: integer("safety_stock").notNull(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
  },
  (t) => [uniqueIndex("reorder_store_product_uq").on(t.storeId, t.productId)],
);

export const PO_STATUSES = [
  "DRAFT",
  "APPROVED",
  "SENT",
  "RECEIVED",
  "CANCELLED",
] as const;

export const purchaseOrders = sqliteTable(
  "purchase_orders",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => suppliers.id),
    status: text("status", { enum: PO_STATUSES }).notNull().default("DRAFT"),
    /** Human-readable "why" written by the server, quoted by the agent. */
    suggestedReason: text("suggested_reason").notNull(),
    /** JSON evidence: velocity, on-hand, safety stock, lead time, computed by code. */
    evidenceJson: text("evidence_json").notNull(),
    proposedBy: text("proposed_by").notNull().default("MERCHANT_AGENT"),
    approvedBy: text("approved_by"),
    totalCost: integer("total_cost").notNull().default(0),
    recommendationId: text("recommendation_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    /** Everything supplier-facing in this prototype is simulated, and says so. */
    transportMode: text("transport_mode").notNull().default("SIMULATED"),
    createdAt: text("created_at").notNull().default(nowSql),
    approvedAt: text("approved_at"),
    sentAt: text("sent_at"),
    receivedAt: text("received_at"),
    cancelledAt: text("cancelled_at"),
  },
  (t) => [
    uniqueIndex("po_idempotency_key_uq").on(t.idempotencyKey),
    index("po_store_status_idx").on(t.storeId, t.status),
  ],
);

export const purchaseOrderItems = sqliteTable(
  "purchase_order_items",
  {
    id: text("id").primaryKey(),
    purchaseOrderId: text("purchase_order_id")
      .notNull()
      .references(() => purchaseOrders.id),
    productId: text("product_id")
      .notNull()
      .references(() => products.id),
    quantity: integer("quantity").notNull(),
    unitCost: integer("unit_cost").notNull(),
  },
  (t) => [index("po_items_po_idx").on(t.purchaseOrderId)],
);

export const purchaseOrderEvents = sqliteTable(
  "purchase_order_events",
  {
    id: text("id").primaryKey(),
    purchaseOrderId: text("purchase_order_id")
      .notNull()
      .references(() => purchaseOrders.id),
    actor: text("actor", {
      enum: ["MERCHANT_AGENT", "MERCHANT_USER", "SYSTEM"],
    }).notNull(),
    actorUserId: text("actor_user_id"),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    note: text("note"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [index("po_events_po_idx").on(t.purchaseOrderId, t.createdAt)],
);

export const agentRecommendations = sqliteTable(
  "agent_recommendations",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    type: text("type", {
      enum: ["REORDER", "STALE_INVENTORY", "HOLD_PRIORITY", "SUBSTITUTE", "MISMATCH"],
    }).notNull(),
    productId: text("product_id"),
    title: text("title").notNull(),
    /** JSON blob of server-computed numbers. The LLM may explain it, never invent it. */
    evidenceJson: text("evidence_json").notNull(),
    confidence: real("confidence").notNull(),
    status: text("status", {
      enum: ["OPEN", "ACCEPTED", "DISMISSED", "RESOLVED"],
    })
      .notNull()
      .default("OPEN"),
    proposedBy: text("proposed_by").notNull().default("MERCHANT_AGENT"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: text("created_at").notNull().default(nowSql),
    resolvedAt: text("resolved_at"),
  },
  (t) => [
    uniqueIndex("reco_idempotency_key_uq").on(t.idempotencyKey),
    index("reco_store_status_idx").on(t.storeId, t.status),
  ],
);

export const storePolicies = sqliteTable(
  "store_policies",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    policyType: text("policy_type", {
      enum: [
        "HOLD_EXTENSION",
        "HOLD_WINDOW",
        "CANCELLATION",
        "REFUND",
        "PICKUP",
        "HOURS",
        "EXCHANGE",
      ],
    }).notNull(),
    /** Merchant-approved copy. The only text the CS agent may quote as policy. */
    approvedText: text("approved_text").notNull(),
    /** Machine-checkable rules; the decision is code, the sentence is the agent's. */
    structuredRules: text("structured_rules").notNull(),
    approvedBy: text("approved_by").notNull(),
    version: integer("version").notNull().default(1),
    effectiveAt: text("effective_at").notNull(),
  },
  (t) => [index("policies_store_type_idx").on(t.storeId, t.policyType)],
);

export const customerConversations = sqliteTable(
  "customer_conversations",
  {
    id: text("id").primaryKey(),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    customerSessionId: text("customer_session_id").notNull(),
    customerName: text("customer_name"),
    relatedHoldId: text("related_hold_id"),
    status: text("status", {
      enum: ["OPEN", "AUTO_RESOLVED", "NEEDS_HUMAN", "CLOSED"],
    })
      .notNull()
      .default("OPEN"),
    channel: text("channel", { enum: ["WEB_CHAT", "KAKAO_SIM", "PHONE_SIM"] })
      .notNull()
      .default("WEB_CHAT"),
    subject: text("subject"),
    createdAt: text("created_at").notNull().default(nowSql),
    updatedAt: text("updated_at").notNull().default(nowSql),
  },
  (t) => [index("conv_store_status_idx").on(t.storeId, t.status)],
);

export const customerMessages = sqliteTable(
  "customer_messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => customerConversations.id),
    senderType: text("sender_type", {
      enum: ["CUSTOMER", "AGENT", "MERCHANT_USER", "SYSTEM"],
    }).notNull(),
    content: text("content").notNull(),
    /** Grounding: tool results, snapshot ids and policy ids behind this message. */
    metaJson: text("meta_json"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [index("messages_conv_idx").on(t.conversationId, t.createdAt)],
);

export const customerServiceCases = sqliteTable(
  "customer_service_cases",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => customerConversations.id),
    storeId: text("store_id")
      .notNull()
      .references(() => stores.id),
    category: text("category", {
      enum: [
        "PRE_PURCHASE",
        "HOLD_STATUS",
        "PICKUP",
        "EXTENSION",
        "CANCELLATION",
        "REFUND",
        "COMPLAINT",
        "POLICY",
        "OTHER",
      ],
    }).notNull(),
    priority: text("priority", { enum: ["LOW", "NORMAL", "HIGH", "URGENT"] })
      .notNull()
      .default("NORMAL"),
    resolutionStatus: text("resolution_status", {
      enum: ["OPEN", "AUTO_RESOLVED", "NEEDS_HUMAN", "RESOLVED_BY_HUMAN"],
    })
      .notNull()
      .default("OPEN"),
    assignedTo: text("assigned_to"),
    summary: text("summary").notNull(),
    handoffReason: text("handoff_reason"),
    firstResponseSeconds: integer("first_response_seconds"),
    createdAt: text("created_at").notNull().default(nowSql),
    resolvedAt: text("resolved_at"),
  },
  (t) => [
    index("cases_store_status_idx").on(t.storeId, t.resolutionStatus),
    index("cases_conv_idx").on(t.conversationId),
  ],
);

export const agentActions = sqliteTable(
  "agent_actions",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id"),
    conversationId: text("conversation_id"),
    holdId: text("hold_id"),
    actionType: text("action_type").notNull(),
    toolName: text("tool_name").notNull(),
    inputJson: text("input_json").notNull(),
    outputJson: text("output_json").notNull(),
    approvalRequired: integer("approval_required", { mode: "boolean" })
      .notNull()
      .default(false),
    approvedBy: text("approved_by"),
    status: text("status", {
      enum: ["EXECUTED", "BLOCKED", "PENDING_APPROVAL", "FAILED"],
    })
      .notNull()
      .default("EXECUTED"),
    policyIds: text("policy_ids"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [
    index("actions_case_idx").on(t.caseId, t.createdAt),
    index("actions_conv_idx").on(t.conversationId, t.createdAt),
  ],
);

/** Per-request token/cost telemetry for every model call (or Demo Agent no-op). */
export const agentCallLogs = sqliteTable(
  "agent_call_logs",
  {
    id: text("id").primaryKey(),
    agent: text("agent", {
      enum: ["CONSUMER_AGENT", "MERCHANT_AGENT", "CUSTOMER_SERVICE_AGENT"],
    }).notNull(),
    provider: text("provider", { enum: ["XAI", "DEMO"] }).notNull(),
    model: text("model").notNull(),
    requestKind: text("request_kind").notNull(),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    totalTokens: integer("total_tokens").notNull().default(0),
    /** xAI reports cost in "ticks"; kept raw so we never fake a currency amount. */
    costInUsdTicks: integer("cost_in_usd_ticks"),
    latencyMs: integer("latency_ms").notNull().default(0),
    ok: integer("ok", { mode: "boolean" }).notNull().default(true),
    fellBackToDemo: integer("fell_back_to_demo", { mode: "boolean" })
      .notNull()
      .default(false),
    error: text("error"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [index("calls_created_idx").on(t.createdAt)],
);

/**
 * Post-MVP vision surface (시나리오 3): one person's gift-preference signals, shared with
 * another person's agent only after an explicit, per-request opt-in.
 *
 * Deliberately narrow. Purchase history, messages, photos, location and health data have
 * no column here — they are not shareable by design, not merely withheld by default.
 */
export const preferenceProfiles = sqliteTable("preference_profiles", {
  id: text("id").primaryKey(),
  personName: text("person_name").notNull(),
  /** Nothing can be requested at all unless the person turned sharing on first. */
  optInSharing: integer("opt_in_sharing", { mode: "boolean" }).notNull().default(false),
  /** JSON: { style, colorTone, categories[], excludes[], sizes } — synthetic demo data. */
  signalsJson: text("signals_json").notNull(),
  note: text("note"),
  createdAt: text("created_at").notNull().default(nowSql),
});

export const CONSENT_STATUSES = [
  "PENDING",
  "APPROVED",
  "DENIED",
  "REVOKED",
  "EXPIRED",
] as const;

export const consentRequests = sqliteTable(
  "consent_requests",
  {
    id: text("id").primaryKey(),
    requesterName: text("requester_name").notNull(),
    requesterSessionId: text("requester_session_id").notNull(),
    subjectProfileId: text("subject_profile_id")
      .notNull()
      .references(() => preferenceProfiles.id),
    /** Why the fields are being asked for, shown to the subject verbatim. */
    purpose: text("purpose").notNull(),
    requestedFieldsJson: text("requested_fields_json").notNull(),
    status: text("status", { enum: CONSENT_STATUSES }).notNull().default("PENDING"),
    /** Exactly what the subject let through, and what they held back. */
    sharedFieldsJson: text("shared_fields_json"),
    withheldFieldsJson: text("withheld_fields_json"),
    /** The payload the requester's agent actually received. */
    sharedSignalsJson: text("shared_signals_json"),
    subjectNote: text("subject_note"),
    /** Consent is single-use and time-boxed; after this the payload is unusable. */
    expiresAt: text("expires_at").notNull(),
    decidedAt: text("decided_at"),
    revokedAt: text("revoked_at"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [index("consent_subject_idx").on(t.subjectProfileId, t.status)],
);

export const consentEvents = sqliteTable(
  "consent_events",
  {
    id: text("id").primaryKey(),
    consentRequestId: text("consent_request_id")
      .notNull()
      .references(() => consentRequests.id),
    actor: text("actor", {
      enum: ["REQUESTER_AGENT", "SUBJECT_AGENT", "SUBJECT", "REQUESTER", "SYSTEM"],
    }).notNull(),
    action: text("action").notNull(),
    detail: text("detail"),
    payloadJson: text("payload_json"),
    createdAt: text("created_at").notNull().default(nowSql),
  },
  (t) => [index("consent_events_request_idx").on(t.consentRequestId, t.createdAt)],
);

/** Single row; lets the UI show "seeded 3 minutes ago" and drive Demo Reset. */
export const demoState = sqliteTable("demo_state", {
  id: text("id").primaryKey(),
  seededAt: text("seeded_at").notNull(),
  lastResetAt: text("last_reset_at"),
  note: text("note"),
});

export type Merchant = typeof merchants.$inferSelect;
export type MerchantUser = typeof merchantUsers.$inferSelect;
export type Store = typeof stores.$inferSelect;
export type Product = typeof products.$inferSelect;
export type InventorySnapshot = typeof inventorySnapshots.$inferSelect;
export type Hold = typeof holds.$inferSelect;
export type HoldEvent = typeof holdEvents.$inferSelect;
export type StockMovement = typeof stockMovements.$inferSelect;
export type Supplier = typeof suppliers.$inferSelect;
export type ReorderRule = typeof reorderRules.$inferSelect;
export type PurchaseOrder = typeof purchaseOrders.$inferSelect;
export type PurchaseOrderItem = typeof purchaseOrderItems.$inferSelect;
export type PurchaseOrderEvent = typeof purchaseOrderEvents.$inferSelect;
export type AgentRecommendation = typeof agentRecommendations.$inferSelect;
export type StorePolicy = typeof storePolicies.$inferSelect;
export type CustomerConversation = typeof customerConversations.$inferSelect;
export type CustomerMessage = typeof customerMessages.$inferSelect;
export type CustomerServiceCase = typeof customerServiceCases.$inferSelect;
export type AgentAction = typeof agentActions.$inferSelect;
export type AgentCallLog = typeof agentCallLogs.$inferSelect;

export type HoldStatus = (typeof HOLD_STATUSES)[number];
export type PurchaseOrderStatus = (typeof PO_STATUSES)[number];
export type InventorySource = InventorySnapshot["source"];
export type ConnectorStatus = Store["connectorStatus"];
