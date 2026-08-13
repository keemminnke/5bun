CREATE TABLE `consent_events` (
	`id` text PRIMARY KEY NOT NULL,
	`consent_request_id` text NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`detail` text,
	`payload_json` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`consent_request_id`) REFERENCES `consent_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `consent_events_request_idx` ON `consent_events` (`consent_request_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `consent_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`requester_name` text NOT NULL,
	`requester_session_id` text NOT NULL,
	`subject_profile_id` text NOT NULL,
	`purpose` text NOT NULL,
	`requested_fields_json` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`shared_fields_json` text,
	`withheld_fields_json` text,
	`shared_signals_json` text,
	`subject_note` text,
	`expires_at` text NOT NULL,
	`decided_at` text,
	`revoked_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`subject_profile_id`) REFERENCES `preference_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `consent_subject_idx` ON `consent_requests` (`subject_profile_id`,`status`);--> statement-breakpoint
CREATE TABLE `preference_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`person_name` text NOT NULL,
	`opt_in_sharing` integer DEFAULT false NOT NULL,
	`signals_json` text NOT NULL,
	`note` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `products` ADD `tags` text DEFAULT '[]' NOT NULL;