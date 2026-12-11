import "server-only";
import { type MailResult, sendMail } from "@/core/mail/server";
import { site } from "@/core/site";
import { formatAddressLines } from "@/core/stripe/delivery";
import { getServiceClient, hasServiceRole } from "@/core/supabase/service";
import { formatEur } from "@/lib/format";

type ItemRow = { name: string; quantity: number; price_eur: number };
type OrderRow = {
  id: string;
  status: string;
  total_eur: number;
  email: string | null;
  customer_name: string | null;
  created_at: string;
  phone?: string | null;
  shipping_name?: string | null;
  shipping_line1?: string | null;
  shipping_line2?: string | null;
  shipping_postal_code?: string | null;
  shipping_city?: string | null;
  shipping_state?: string | null;
  shipping_country?: string | null;
  locale?: string | null;
  merchant_notified_at?: string | null;
  customer_notified_at?: string | null;
  order_items: ItemRow[] | null;
};

// `*` rather than a column list: the delivery and tracking columns arrive with a migration, and a
// named column that does not exist yet would fail the whole read — and with it the email.
const SELECT = "*, order_items(name, quantity, price_eur)";

export type NotificationOutcome = {
  merchant: "sent" | "already-sent" | "skipped" | "failed";
  customer: "sent" | "already-sent" | "skipped" | "failed";
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Short, human-quotable order reference (the UUID's first block). */
export function orderReference(id: string): string {
  return id.split("-")[0]!.toUpperCase();
}

function addressOf(order: OrderRow): string[] | null {
  return formatAddressLines({
    shippingName: order.shipping_name,
    shippingLine1: order.shipping_line1,
    shippingLine2: order.shipping_line2,
    shippingPostalCode: order.shipping_postal_code,
    shippingCity: order.shipping_city,
    shippingState: order.shipping_state,
    shippingCountry: order.shipping_country,
  });
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? site.url).replace(/\/+$/, "");
}

/** The shop's copy: everything needed to pack and ship, plus a link to the back office. */
function merchantMessage(order: OrderRow, to: string) {
  const items = order.order_items ?? [];
  const customer = order.customer_name?.trim() || "Client";
  const email = order.email?.trim() || "—";
  const phone = order.phone?.trim() || "—";
  const address = addressOf(order);
  const total = formatEur(order.total_eur);
  const placed = new Date(order.created_at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
  const adminUrl = `${siteUrl()}/admin/commandes/${order.id}`;
  const ref = orderReference(order.id);

  const lines = items.map(
    (item) => `- ${item.quantity} × ${item.name} — ${formatEur(item.price_eur * item.quantity)}`,
  );

  const text = [
    `Nouvelle commande payée sur ${site.name} (réf. ${ref}).`,
    "",
    `Client    : ${customer}`,
    `E-mail    : ${email}`,
    `Téléphone : ${phone}`,
    `Date      : ${placed}`,
    "",
    "Livraison :",
    ...(address ?? ["(adresse non fournie — contacter le client)"]),
    "",
    "Articles :",
    ...lines,
    "",
    `Total     : ${total}`,
    "",
    `Voir la commande : ${adminUrl}`,
  ].join("\n");

  const cell = "padding:4px 16px 4px 0";
  const totalCell = "padding:8px 16px 0 0;border-top:1px solid #ddd";
  const rows = items
    .map(
      (item) =>
        `<tr><td style="${cell}">${item.quantity} × ${escapeHtml(item.name)}</td>` +
        `<td style="padding:4px 0;text-align:right">${formatEur(item.price_eur * item.quantity)}</td></tr>`,
    )
    .join("");
  const addressHtml = address
    ? address.map(escapeHtml).join("<br>")
    : "<em>Adresse non fournie — contacter le client</em>";

  const html = `<div style="font-family:Helvetica,Arial,sans-serif;color:#1b1b1b;line-height:1.55">
  <p style="margin:0 0 18px"><strong>Nouvelle commande payée sur ${escapeHtml(site.name)}</strong> (réf. ${ref}).</p>
  <table cellpadding="0" cellspacing="0" style="margin:0 0 18px">
    <tr><td style="${cell};color:#666">Client</td><td>${escapeHtml(customer)}</td></tr>
    <tr><td style="${cell};color:#666">E-mail</td><td>${escapeHtml(email)}</td></tr>
    <tr><td style="${cell};color:#666">Téléphone</td><td>${escapeHtml(phone)}</td></tr>
    <tr><td style="${cell};color:#666">Date</td><td>${escapeHtml(placed)}</td></tr>
    <tr><td style="${cell};color:#666;vertical-align:top">Livraison</td><td>${addressHtml}</td></tr>
  </table>
  <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 18px">
    ${rows}
    <tr>
      <td style="${totalCell}"><strong>Total</strong></td>
      <td style="${totalCell};text-align:right"><strong>${total}</strong></td>
    </tr>
  </table>
  <p style="margin:0"><a href="${adminUrl}">Voir la commande dans l’administration</a></p>
</div>`;

  return {
    to,
    subject: `Nouvelle commande ${ref} — ${total} — ${site.name}`,
    text,
    html,
    // So hitting reply in the mailbox answers the buyer, not the robot.
    replyTo: order.email?.trim() || undefined,
  };
}

const customerCopy = {
  fr: {
    subject: (ref: string) => `Votre commande ${ref} — ${site.name}`,
    hello: (name: string) => (name ? `Bonjour ${name},` : "Bonjour,"),
    thanks: "Merci pour votre commande. Votre paiement a bien été reçu.",
    ref: "Référence",
    items: "Votre commande",
    total: "Total",
    delivery: "Adresse de livraison",
    next: "Nous préparons votre colis et vous écrirons dès son expédition. Pour toute question, répondez simplement à cet e-mail.",
    signoff: `La maison ${site.name}`,
  },
  en: {
    subject: (ref: string) => `Your order ${ref} — ${site.name}`,
    hello: (name: string) => (name ? `Hello ${name},` : "Hello,"),
    thanks: "Thank you for your order. Your payment has been received.",
    ref: "Reference",
    items: "Your order",
    total: "Total",
    delivery: "Delivery address",
    next: "We are preparing your parcel and will write again once it ships. For any question, simply reply to this email.",
    signoff: `Maison ${site.name}`,
  },
} as const;

/** The buyer's confirmation, in French for French visitors and English for everyone else. */
function customerMessage(order: OrderRow, replyTo: string | undefined) {
  const copy = order.locale && order.locale !== "fr" ? customerCopy.en : customerCopy.fr;
  const items = order.order_items ?? [];
  const ref = orderReference(order.id);
  const total = formatEur(order.total_eur);
  const name = order.customer_name?.trim().split(/\s+/)[0] ?? "";
  const address = addressOf(order);
  const lines = items.map(
    (item) => `- ${item.quantity} × ${item.name} — ${formatEur(item.price_eur * item.quantity)}`,
  );

  const text = [
    copy.hello(name),
    "",
    copy.thanks,
    "",
    `${copy.ref} : ${ref}`,
    "",
    `${copy.items} :`,
    ...lines,
    `${copy.total} : ${total}`,
    ...(address ? ["", `${copy.delivery} :`, ...address] : []),
    "",
    copy.next,
    "",
    copy.signoff,
  ].join("\n");

  const rows = items
    .map(
      (item) =>
        `<tr><td style="padding:4px 16px 4px 0">${item.quantity} × ${escapeHtml(item.name)}</td>` +
        `<td style="padding:4px 0;text-align:right">${formatEur(item.price_eur * item.quantity)}</td></tr>`,
    )
    .join("");

  const html = `<div style="font-family:Helvetica,Arial,sans-serif;color:#1b1b1b;line-height:1.6;max-width:520px">
  <p style="margin:0 0 14px">${escapeHtml(copy.hello(name))}</p>
  <p style="margin:0 0 18px">${escapeHtml(copy.thanks)}</p>
  <p style="margin:0 0 18px;color:#666">${copy.ref} : <strong style="color:#1b1b1b">${ref}</strong></p>
  <table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 18px">
    ${rows}
    <tr><td style="padding:8px 16px 0 0;border-top:1px solid #ddd"><strong>${copy.total}</strong></td>
    <td style="padding:8px 0 0;border-top:1px solid #ddd;text-align:right"><strong>${total}</strong></td></tr>
  </table>
  ${address ? `<p style="margin:0 0 18px"><span style="color:#666">${copy.delivery}</span><br>${address.map(escapeHtml).join("<br>")}</p>` : ""}
  <p style="margin:0 0 18px">${escapeHtml(copy.next)}</p>
  <p style="margin:0">${escapeHtml(copy.signoff)}</p>
</div>`;

  return { to: order.email!.trim(), subject: copy.subject(ref), text, html, replyTo };
}

function errorLine(label: string, result: MailResult): string | null {
  return result.ok ? null : `${label}: ${result.error}`;
}

/**
 * Sends whatever is still owed for a paid order — the shop's notification and the buyer's
 * confirmation — and records the outcome on the order.
 *
 * Each email is sent at most once: a timestamp is written when it goes out and checked before
 * sending, so the webhook, the admin's "resend" button and the daily retry can all call this
 * without double-mailing anyone. A failure is written to `notify_error`, which the back office
 * shows; a log line alone vanished within the hour.
 */
export async function sendOrderNotifications(orderId: string): Promise<NotificationOutcome> {
  const outcome: NotificationOutcome = { merchant: "skipped", customer: "skipped" };
  if (!hasServiceRole()) return outcome;

  const supabase = getServiceClient();
  const { data } = await supabase.from("orders").select(SELECT).eq("id", orderId).maybeSingle();
  if (!data) return outcome;
  const order = data as unknown as OrderRow;
  if (order.status !== "paid" && order.status !== "fulfilled") return outcome;

  // Present only once the migration has run; without it there is nowhere to record anything,
  // so behave as before: send the shop's email and nothing else.
  const tracked = "merchant_notified_at" in order;
  const merchantTo = process.env.ORDER_NOTIFICATION_TO;
  const errors: string[] = [];
  const update: Record<string, string | null> = {};

  if (order.merchant_notified_at) {
    outcome.merchant = "already-sent";
  } else if (merchantTo) {
    const result = await sendMail(merchantMessage(order, merchantTo));
    outcome.merchant = result.ok ? "sent" : "failed";
    if (result.ok) update.merchant_notified_at = new Date().toISOString();
    const line = errorLine("boutique", result);
    if (line) errors.push(line);
  }

  if (!tracked) {
    // Pre-migration: no way to remember a customer email was sent, so don't risk repeats.
  } else if (order.customer_notified_at) {
    outcome.customer = "already-sent";
  } else if (order.email?.trim()) {
    const result = await sendMail(customerMessage(order, merchantTo || undefined));
    outcome.customer = result.ok ? "sent" : "failed";
    if (result.ok) update.customer_notified_at = new Date().toISOString();
    const line = errorLine("client", result);
    if (line) errors.push(line);
  }

  if (tracked) {
    update.notify_error = errors.length ? errors.join(" · ") : null;
    await supabase.from("orders").update(update).eq("id", order.id);
  }
  return outcome;
}

/**
 * Retries notifications for recent paid orders that still owe an email. Bounded so a broken
 * mail server can't turn one run into hundreds of attempts.
 */
export async function retryPendingNotifications(limit = 20): Promise<number> {
  if (!hasServiceRole()) return 0;
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await getServiceClient()
    .from("orders")
    .select("id")
    .eq("status", "paid")
    .or("merchant_notified_at.is.null,customer_notified_at.is.null")
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error || !data) return 0;
  for (const row of data as { id: string }[]) {
    await sendOrderNotifications(row.id);
  }
  return data.length;
}
