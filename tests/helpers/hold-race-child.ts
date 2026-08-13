/**
 * One competitor in the concurrent-hold test. Two of these run as separate OS processes
 * against the same SQLite file, so the race is real rather than simulated in one thread.
 *
 * argv: <startAtMs> <storeId> <productId> <sessionId> <idempotencyKey> <requestedUntil>
 */
const [, , startAtMs, storeId, productId, sessionId, idempotencyKey, requestedUntil] =
  process.argv;

async function main() {
  const { requestHold } = await import("@/lib/holds/service");
  const { uuid } = await import("@/lib/ids");

  // Both processes are booted; converge on the same instant before touching the DB.
  const target = Number(startAtMs);
  while (Date.now() < target) {
    /* spin */
  }

  try {
    const response = requestHold({
      request_id: uuid(),
      type: "HOLD_REQUEST",
      store_id: storeId,
      product_id: productId,
      quantity: 1,
      requested_until: requestedUntil,
      inventory_observed_at: null,
      session_id: sessionId,
      customer_note: null,
      customer_name: null,
      ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}),
    } as Parameters<typeof requestHold>[0]);

    process.stdout.write(
      JSON.stringify({
        ok: true,
        status: response.status,
        holdId: response.hold_id,
        reason: response.reason,
        available: response.available_quantity,
      }),
    );
  } catch (error) {
    process.stdout.write(
      JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
  }
}

void main();
