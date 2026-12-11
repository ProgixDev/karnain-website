import { after, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripeCredentials } from "@/core/stripe/credentials";
import { buyerFromSession, deliveryFromSession, hasDelivery } from "@/core/stripe/delivery";
import { getStripe } from "@/core/stripe/server";
import { getServiceClient, hasServiceRole } from "@/core/supabase/service";
import { sendOrderNotifications } from "@/features/admin";

/**
 * Stripe webhook — moves an order's status as its Session resolves. Verifies the signature
 * against the resolved webhook secret (admin settings or env) before trusting anything in the
 * payload. Stripe retries on non-2xx, so we return 200 quickly for events we ignore.
 *
 * An order is marked `paid` only on a *settled* payment, never merely on a completed Session —
 * see the note on the `completed` branch.
 */
export async function POST(request: Request) {
  const creds = await getStripeCredentials();
  if (!creds.secretKey || !creds.webhookSecret || !hasServiceRole()) {
    return NextResponse.json({ error: "not-configured" }, { status: 400 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "no-signature" }, { status: 400 });
  }

  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = getStripe(creds.secretKey).webhooks.constructEvent(
      payload,
      signature,
      creds.webhookSecret,
    );
  } catch {
    return NextResponse.json({ error: "bad-signature" }, { status: 400 });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const orderId = session.metadata?.order_id;
  if (!orderId) return NextResponse.json({ received: true });

  const supabase = getServiceClient();
  const buyer = buyerFromSession(session);
  const delivery = deliveryFromSession(session);

  /**
   * Records who paid and where the bottle goes. Since the order page, the order row already holds
   * what the buyer typed (email, name, phone, address), and that wins: Stripe's `name` is the
   * cardholder, who may not be the recipient. So the session only fills what is still blank —
   * which covers orders created before the order page, and the pre-migration fallback.
   * Payment status never depends on this succeeding.
   */
  async function recordBuyer(): Promise<void> {
    const { data: current, error: readError } = await supabase
      .from("orders")
      .select("email, customer_name, phone, shipping_line1")
      .eq("id", orderId!)
      .maybeSingle();
    if (readError) {
      // Pre-migration: `phone`/`shipping_line1` don't exist yet. Fall back to the buyer columns.
      const { data: basic } = await supabase
        .from("orders")
        .select("email, customer_name")
        .eq("id", orderId!)
        .maybeSingle();
      const patch = fillBlanks(basic ?? {}, buyer);
      if (Object.keys(patch).length) await supabase.from("orders").update(patch).eq("id", orderId!);
      return;
    }
    const patch: Record<string, string | null> = fillBlanks(current ?? {}, buyer);
    if (!current?.phone && delivery.phone) patch.phone = delivery.phone;
    if (!current?.shipping_line1 && hasDelivery(delivery)) {
      for (const [key, value] of Object.entries(delivery)) {
        if (key !== "phone") patch[key] = value;
      }
    }
    if (!Object.keys(patch).length) return;
    const { error } = await supabase.from("orders").update(patch).eq("id", orderId!);
    if (error) console.error("[webhook] buyer details not saved:", error.message);
  }

  switch (event.type) {
    // `completed` does NOT mean paid. The account offers Klarna, iDEAL, Bancontact and BLIK, and
    // for a delayed method the Session completes with `payment_status: "unpaid"` while the funds
    // are still in flight — settlement arrives later as `async_payment_succeeded`/`_failed`.
    // Trusting `completed` alone would mark such an order paid and ship a bottle for free, so the
    // status only moves once Stripe says the money actually landed. The buyer's details are worth
    // recording either way: on an unpaid session they are how the order is identified while it
    // waits.
    case "checkout.session.completed":
      await recordBuyer();
      if (session.payment_status === "paid") await markPaid(orderId);
      break;

    case "checkout.session.async_payment_succeeded":
      await recordBuyer();
      await markPaid(orderId);
      break;

    // An abandoned or failed Session would otherwise leave its order `pending` forever, indis-
    // tinguishable in the back office from one still being paid. Scoped to `pending` so a late
    // duplicate can never walk a paid order backwards.
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed":
      await supabase
        .from("orders")
        .update({ status: "cancelled" })
        .eq("id", orderId)
        .eq("status", "pending");
      break;
  }

  return NextResponse.json({ received: true });
}

/**
 * Moves an order to `paid` and sends the shop's notification and the buyer's confirmation.
 *
 * The update is scoped to a `pending` row and asks for the changed row back, so a redelivered
 * event (Stripe retries, and `completed` can be followed by `async_payment_succeeded` for the same
 * session) updates nothing and returns nothing. The email is therefore sent on the transition, not
 * on the event: one sale, one message.
 *
 * `after()` runs it once the 200 is already on its way to Stripe. Waiting on an SMTP handshake
 * inside the webhook would spend the retry budget on a courtesy email, and a slow mail server
 * would start looking to Stripe like a failing endpoint.
 */
async function markPaid(orderId: string): Promise<void> {
  const { data } = await getServiceClient()
    .from("orders")
    .update({ status: "paid" })
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id");

  if (data?.length) {
    after(async () => {
      await sendOrderNotifications(orderId);
    });
  }
}

/** The buyer fields from Stripe that the order doesn't already have. */
function fillBlanks(
  current: { email?: string | null; customer_name?: string | null },
  buyer: { email: string; customer_name: string },
): Record<string, string> {
  const patch: Record<string, string> = {};
  if (!current.email?.trim() && buyer.email) patch.email = buyer.email;
  if (!current.customer_name?.trim() && buyer.customer_name)
    patch.customer_name = buyer.customer_name;
  return patch;
}
