import { cookies } from "next/headers";

export const SESSION_COOKIE = "fivebun_session";
/** Stable id so the consumer view and the merchant view agree during a demo. */
export const DEMO_SESSION_ID = "sess_demo_customer";
export const DEMO_CUSTOMER_NAME = "데모 고객";

export async function getSessionId(): Promise<string> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? DEMO_SESSION_ID;
}

/** Only callable from a Route Handler or Server Action. */
export async function ensureSessionCookie(sessionId: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

/** The store a merchant user is "logged in" as. Single-tenant for the prototype. */
export const DEMO_STORE_ID = "store_1";
export const DEMO_MERCHANT_USER_ID = "user_owner_1";
export const DEMO_MERCHANT_USER_NAME = "김성수 (점주)";
