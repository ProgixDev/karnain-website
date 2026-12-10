import { NextResponse } from "next/server";
import { retryPendingNotifications } from "@/features/admin";

/**
 * Daily safety net: re-sends the emails of recent paid orders that still owe one (a mail outage,
 * an expired certificate). Called by Vercel Cron (`vercel.json`), which sends
 * `Authorization: Bearer $CRON_SECRET`. Without `CRON_SECRET` configured the route refuses every
 * call, so it can never be used to trigger mail from outside.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const retried = await retryPendingNotifications();
  return NextResponse.json({ retried });
}
