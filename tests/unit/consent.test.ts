import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  decideConsent,
  getConsentView,
  listProfiles,
  requestConsent,
  revokeConsent,
  usableSignals,
} from "@/lib/consent/service";
import { NEVER_SHARED_FIELDS } from "@/lib/types";
import type { ConsentField } from "@/lib/types";

const THREE_FIELDS: ConsentField[] = [
  "color_preference",
  "category_preference",
  "allergy_constraints",
];

function ask(fields: ConsentField[] = THREE_FIELDS, subject = "prof_jiwon", ttlMinutes?: number) {
  return requestConsent({
    requesterName: "Alex",
    requesterSessionId: "sess_alex_test",
    subjectProfileId: subject,
    purpose: "8만원 이하 선물 추천",
    requestedFields: fields,
    ttlMinutes,
  });
}

describe("consent gate", () => {
  beforeEach(() => {
    db.run(sql`DELETE FROM consent_events`);
    db.run(sql`DELETE FROM consent_requests`);
  });

  it("lists the synthetic demo profiles and whether each opted in", () => {
    const profiles = listProfiles();
    expect(profiles.find((p) => p.id === "prof_jiwon")?.optInSharing).toBe(true);
    expect(profiles.find((p) => p.id === "prof_minseo")?.optInSharing).toBe(false);
  });

  it("refuses to even create a request against someone who has not opted in", () => {
    const result = ask(THREE_FIELDS, "prof_minseo");
    expect(result.ok).toBe(false);
    expect(result.request).toBeNull();

    // and nothing was written — the refusal happens before any read of their data
    const rows = db.all<{ c: number }>(sql`SELECT COUNT(*) AS c FROM consent_requests`);
    expect(rows[0].c).toBe(0);
  });

  it("creates a pending request that shares nothing yet", () => {
    const { ok, request } = ask();
    expect(ok).toBe(true);
    expect(request!.status).toBe("PENDING");
    expect(request!.sharedSignals).toBeNull();
    expect(request!.sharedFields).toEqual([]);
    expect(usableSignals(request!.id)).toBeNull();
  });

  it("will not approve a field that was never requested", () => {
    const { request } = ask(["color_preference", "category_preference"]);
    const overreach = decideConsent({
      consentRequestId: request!.id,
      approve: true,
      approvedFields: ["color_preference", "allergy_constraints"],
    });
    expect(overreach.ok).toBe(false);
    expect(getConsentView(request!.id)!.status).toBe("PENDING");
  });

  it("shares exactly the approved subset and records what was held back", () => {
    const { request } = ask();
    const decided = decideConsent({
      consentRequestId: request!.id,
      approve: true,
      approvedFields: ["color_preference", "category_preference"],
      note: "향수는 제외해줘",
    });

    expect(decided.ok).toBe(true);
    const view = decided.request!;
    expect(view.status).toBe("APPROVED");
    expect(view.sharedFields.sort()).toEqual(["category_preference", "color_preference"]);
    expect(view.withheldFields).toContain("allergy_constraints");
    expect(view.subjectNote).toBe("향수는 제외해줘");
  });

  it("hands the requester a payload with nothing but the agreed signals", () => {
    const { request } = ask();
    decideConsent({
      consentRequestId: request!.id,
      approve: true,
      approvedFields: THREE_FIELDS,
    });

    const signals = usableSignals(request!.id);
    expect(signals).not.toBeNull();
    expect(signals!.colorTone).toBe("neutral");
    expect(signals!.categories.sort()).toEqual(["design_accessory", "stationery"]);
    expect(signals!.excludes).toContain("fragrance");

    // nothing that is not shareable can appear, by any route
    const serialised = JSON.stringify(signals);
    for (const forbidden of NEVER_SHARED_FIELDS) {
      expect(serialised).not.toContain(forbidden);
    }
    expect(serialised).not.toContain("지원");
  });

  it("stops working the moment consent is withdrawn", () => {
    const { request } = ask();
    decideConsent({ consentRequestId: request!.id, approve: true, approvedFields: THREE_FIELDS });
    expect(usableSignals(request!.id)).not.toBeNull();

    const revoked = revokeConsent(request!.id);
    expect(revoked.ok).toBe(true);
    expect(revoked.request!.status).toBe("REVOKED");
    expect(usableSignals(request!.id)).toBeNull();
  });

  it("expires on its own without anyone doing anything", () => {
    const { request } = ask(THREE_FIELDS, "prof_jiwon", 30);
    decideConsent({ consentRequestId: request!.id, approve: true, approvedFields: THREE_FIELDS });

    const later = new Date(Date.now() + 31 * 60_000).toISOString();
    expect(usableSignals(request!.id, later)).toBeNull();
  });

  it("shares nothing when the subject declines", () => {
    const { request } = ask();
    const denied = decideConsent({ consentRequestId: request!.id, approve: false });
    expect(denied.ok).toBe(true);
    expect(denied.request!.status).toBe("DENIED");
    expect(usableSignals(request!.id)).toBeNull();
  });

  it("keeps an audit trail of every step", () => {
    const { request } = ask();
    decideConsent({ consentRequestId: request!.id, approve: true, approvedFields: THREE_FIELDS });
    usableSignals(request!.id);
    revokeConsent(request!.id);

    const actions = getConsentView(request!.id)!.events.map((e) => e.action);
    expect(actions).toContain("REQUESTED");
    expect(actions).toContain("APPROVED");
    expect(actions).toContain("REVOKED");
  });
});
