import { NextResponse } from "next/server";
import { getCurrentUser, getOrDefaultDemoUser } from "@/lib/auth/session";
import { getUserProfileAndGoal } from "@/lib/db/queries";
import { getDb } from "@/lib/db/sqlite";

export async function GET() {
  const authed = await getCurrentUser();
  const user = authed || (await getOrDefaultDemoUser());
  const { profile, goal } = getUserProfileAndGoal(user.id);
  const db = getDb();
  const brandingRow = db
    .prepare(`SELECT value_json FROM app_settings WHERE key = 'branding'`)
    .get() as { value_json: string } | undefined;

  return NextResponse.json({
    authenticated: Boolean(authed),
    user,
    profile,
    goal,
    branding: brandingRow ? JSON.parse(brandingRow.value_json) : null,
  });
}
