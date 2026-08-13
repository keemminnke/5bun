import { NextResponse } from "next/server";

export function ok<T>(data: T, init?: number) {
  return NextResponse.json(data, { status: init ?? 200 });
}

export function fail(message: string, status = 400, code?: string, detail?: string) {
  return NextResponse.json({ error: message, code, detail }, { status });
}

/** Turn a thrown error into a JSON envelope without leaking stack traces. */
export function handleError(error: unknown) {
  const message = error instanceof Error ? error.message : "알 수 없는 오류가 발생했습니다.";
  if (process.env.NODE_ENV !== "production") console.error("[api]", error);
  return fail(message, 500, "INTERNAL_ERROR");
}

export async function readJson<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    return {} as T;
  }
}
