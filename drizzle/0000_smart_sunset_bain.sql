CREATE TABLE `agent_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`case_id` text,
	`conversation_id` text,
	`hold_id` text,
	`action_type` text NOT NULL,
	`tool_name` text NOT NULL,
	`input_json` text NOT NULL,
	`output_json` text NOT NULL,
	`approval_required` integer DEFAULT false NOT NULL,
	`approved_by` text,
	`status` text DEFAULT 'EXECUTED' NOT NULL,
	`policy_ids` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `actions_case_idx` ON `agent_actions` (`case_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `actions_conv_idx` ON `agent_actions` (`conversation_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `agent_call_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`agent` text NOT NULL,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	`request_kind` text NOT NULL,
	`prompt_tokens` integer DEFAULT 0 NOT NULL,
	`completion_tokens` integer DEFAULT 0 NOT NULL,
	`total_tokens` integer DEFAULT 0 NOT NULL,
	`cost_in_usd_ticks` integer,
	`latency_ms` integer DEFAULT 0 NOT NULL,
	`ok` integer DEFAULT true NOT NULL,
	`fell_back_to_demo` integer DEFAULT false NOT NULL,
	`error` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `calls_created_idx` ON `agent_call_logs` (`created_at`);--> statement-breakpoint
CREATE TABLE `agent_recommendations` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`type` text NOT NULL,
	`product_id` text,
	`title` text NOT NULL,
	`evidence_json` text NOT NULL,
	`confidence` real NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`proposed_by` text DEFAULT 'MERCHANT_AGENT' NOT NULL,
	`idempotency_key` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reco_idempotency_key_uq` ON `agent_recommendations` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `reco_store_status_idx` ON `agent_recommendations` (`store_id`,`status`);--> statement-breakpoint
CREATE TABLE `customer_conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`customer_session_id` text NOT NULL,
	`customer_name` text,
	`related_hold_id` text,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`channel` text DEFAULT 'WEB_CHAT' NOT NULL,
	`subject` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `conv_store_status_idx` ON `customer_conversations` (`store_id`,`status`);--> statement-breakpoint
CREATE TABLE `customer_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`sender_type` text NOT NULL,
	`content` text NOT NULL,
	`meta_json` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`conversation_id`) REFERENCES `customer_conversations`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `messages_conv_idx` ON `customer_messages` (`conversation_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `customer_service_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`store_id` text NOT NULL,
	`category` text NOT NULL,
	`priority` text DEFAULT 'NORMAL' NOT NULL,
	`resolution_status` text DEFAULT 'OPEN' NOT NULL,
	`assigned_to` text,
	`summary` text NOT NULL,
	`handoff_reason` text,
	`first_response_seconds` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`conversation_id`) REFERENCES `customer_conversations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `cases_store_status_idx` ON `customer_service_cases` (`store_id`,`resolution_status`);--> statement-breakpoint
CREATE INDEX `cases_conv_idx` ON `customer_service_cases` (`conversation_id`);--> statement-breakpoint
CREATE TABLE `demo_state` (
	`id` text PRIMARY KEY NOT NULL,
	`seeded_at` text NOT NULL,
	`last_reset_at` text,
	`note` text
);
--> statement-breakpoint
CREATE TABLE `hold_events` (
	`id` text PRIMARY KEY NOT NULL,
	`hold_id` text NOT NULL,
	`actor` text NOT NULL,
	`from_status` text,
	`to_status` text NOT NULL,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`hold_id`) REFERENCES `holds`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `hold_events_hold_idx` ON `hold_events` (`hold_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `holds` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`customer_name` text,
	`store_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	`status` text NOT NULL,
	`requested_until` text NOT NULL,
	`expires_at` text NOT NULL,
	`pickup_code` text NOT NULL,
	`inventory_observed_at` text,
	`reason` text,
	`reason_detail` text,
	`customer_note` text,
	`idempotency_key` text NOT NULL,
	`extension_count` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `holds_idempotency_key_uq` ON `holds` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `holds_store_status_idx` ON `holds` (`store_id`,`status`);--> statement-breakpoint
CREATE INDEX `holds_product_status_idx` ON `holds` (`product_id`,`status`);--> statement-breakpoint
CREATE INDEX `holds_session_idx` ON `holds` (`session_id`);--> statement-breakpoint
CREATE TABLE `inventory_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`source` text NOT NULL,
	`observed_at` text NOT NULL,
	`confidence` real NOT NULL,
	`connector_status` text DEFAULT 'HEALTHY' NOT NULL,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `snap_store_product_observed_idx` ON `inventory_snapshots` (`store_id`,`product_id`,`observed_at`);--> statement-breakpoint
CREATE TABLE `merchant_users` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`name` text NOT NULL,
	`role` text DEFAULT 'STAFF' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `merchants` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`owner_name` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`brand` text NOT NULL,
	`category` text NOT NULL,
	`color` text NOT NULL,
	`size` text NOT NULL,
	`gender` text DEFAULT 'UNISEX' NOT NULL,
	`price` integer NOT NULL,
	`unit_cost` integer NOT NULL,
	`sku` text NOT NULL,
	`description` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `products_category_idx` ON `products` (`category`);--> statement-breakpoint
CREATE INDEX `products_color_size_idx` ON `products` (`color`,`size`);--> statement-breakpoint
CREATE TABLE `purchase_order_events` (
	`id` text PRIMARY KEY NOT NULL,
	`purchase_order_id` text NOT NULL,
	`actor` text NOT NULL,
	`actor_user_id` text,
	`from_status` text,
	`to_status` text NOT NULL,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `po_events_po_idx` ON `purchase_order_events` (`purchase_order_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `purchase_order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`purchase_order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_cost` integer NOT NULL,
	FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `po_items_po_idx` ON `purchase_order_items` (`purchase_order_id`);--> statement-breakpoint
CREATE TABLE `purchase_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`suggested_reason` text NOT NULL,
	`evidence_json` text NOT NULL,
	`proposed_by` text DEFAULT 'MERCHANT_AGENT' NOT NULL,
	`approved_by` text,
	`total_cost` integer DEFAULT 0 NOT NULL,
	`recommendation_id` text,
	`idempotency_key` text NOT NULL,
	`transport_mode` text DEFAULT 'SIMULATED' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`approved_at` text,
	`sent_at` text,
	`received_at` text,
	`cancelled_at` text,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `po_idempotency_key_uq` ON `purchase_orders` (`idempotency_key`);--> statement-breakpoint
CREATE INDEX `po_store_status_idx` ON `purchase_orders` (`store_id`,`status`);--> statement-breakpoint
CREATE TABLE `reorder_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`product_id` text NOT NULL,
	`reorder_point` integer NOT NULL,
	`target_stock` integer NOT NULL,
	`safety_stock` integer NOT NULL,
	`supplier_id` text NOT NULL,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reorder_store_product_uq` ON `reorder_rules` (`store_id`,`product_id`);--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`product_id` text NOT NULL,
	`type` text NOT NULL,
	`quantity_delta` integer NOT NULL,
	`source` text NOT NULL,
	`reference_id` text,
	`occurred_at` text NOT NULL,
	`note` text,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `movements_store_product_idx` ON `stock_movements` (`store_id`,`product_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `store_policies` (
	`id` text PRIMARY KEY NOT NULL,
	`store_id` text NOT NULL,
	`policy_type` text NOT NULL,
	`approved_text` text NOT NULL,
	`structured_rules` text NOT NULL,
	`approved_by` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`effective_at` text NOT NULL,
	FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `policies_store_type_idx` ON `store_policies` (`store_id`,`policy_type`);--> statement-breakpoint
CREATE TABLE `stores` (
	`id` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`name` text NOT NULL,
	`address` text NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`open_time` text NOT NULL,
	`close_time` text NOT NULL,
	`hours_note` text,
	`phone` text,
	`connector_status` text DEFAULT 'HEALTHY' NOT NULL,
	`connector_kind` text DEFAULT 'POS' NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchants`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`lead_time_days` integer NOT NULL,
	`minimum_order_quantity` integer DEFAULT 1 NOT NULL,
	`contact_stub` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
