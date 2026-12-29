import { NextResponse } from "next/server";
import { ensureDbHydrated, getBlobsStatus, getDb, isNetlifyBlobEnvironment } from "@/lib/db/sqlite";

export async function GET() {
  const started = Date.now();
  await ensureDbHydrated();
  const db = getDb();
  const foods = (db.prepare("SELECT COUNT(*) as c FROM foods").get() as { c: number }).c;
  const restaurants = (db.prepare("SELECT COUNT(*) as c FROM restaurants").get() as { c: number }).c;
  const users = (db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }).c;

  return NextResponse.json({
    ok: true,
    latency_ms: Date.now() - started,
    blobs_context: isNetlifyBlobEnvironment(),
    blobs_status: getBlobsStatus(),
    counts: { foods, restaurants, users },
  });
}
