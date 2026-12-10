import "server-only";
import { isSupabaseConfigured } from "@/core/supabase/config";
import { createSupabaseServerClient } from "@/core/supabase/server";

export type OrderStatus = "pending" | "paid" | "fulfilled" | "cancelled";

export type OrderItem = {
  slug: string;
  name: string;
  priceEur: number;
  quantity: number;
};

export type Order = {
  id: string;
  status: OrderStatus;
  email: string;
  customerName: string;
  totalEur: number;
  createdAt: string;
  items: OrderItem[];
  phone: string | null;
  shippingName: string | null;
  shippingLine1: string | null;
  shippingLine2: string | null;
  shippingPostalCode: string | null;
  shippingCity: string | null;
  shippingState: string | null;
  shippingCountry: string | null;
  merchantNotifiedAt: string | null;
  customerNotifiedAt: string | null;
  notifyError: string | null;
  /** False until the 2026-12-10 migration has run (the columns don't exist yet). */
  tracksNotifications: boolean;
};

type OrderRow = {
  id: string;
  status: string;
  email: string | null;
  customer_name: string | null;
  total_eur: number;
  created_at: string;
  order_items: { slug: string; name: string; price_eur: number; quantity: number }[] | null;
  phone?: string | null;
  shipping_name?: string | null;
  shipping_line1?: string | null;
  shipping_line2?: string | null;
  shipping_postal_code?: string | null;
  shipping_city?: string | null;
  shipping_state?: string | null;
  shipping_country?: string | null;
  merchant_notified_at?: string | null;
  customer_notified_at?: string | null;
  notify_error?: string | null;
};

// `*` so the page keeps working whether or not the delivery/notification migration has run.
const SELECT = "*, order_items(slug, name, price_eur, quantity)";

const STATUSES: readonly OrderStatus[] = ["pending", "paid", "fulfilled", "cancelled"];

function mapOrder(row: OrderRow): Order {
  return {
    id: row.id,
    status: STATUSES.includes(row.status as OrderStatus) ? (row.status as OrderStatus) : "pending",
    email: row.email ?? "",
    customerName: row.customer_name ?? "",
    totalEur: row.total_eur,
    createdAt: row.created_at,
    items: (row.order_items ?? []).map((item) => ({
      slug: item.slug,
      name: item.name,
      priceEur: item.price_eur,
      quantity: item.quantity,
    })),
    phone: row.phone ?? null,
    shippingName: row.shipping_name ?? null,
    shippingLine1: row.shipping_line1 ?? null,
    shippingLine2: row.shipping_line2 ?? null,
    shippingPostalCode: row.shipping_postal_code ?? null,
    shippingCity: row.shipping_city ?? null,
    shippingState: row.shipping_state ?? null,
    shippingCountry: row.shipping_country ?? null,
    merchantNotifiedAt: row.merchant_notified_at ?? null,
    customerNotifiedAt: row.customer_notified_at ?? null,
    notifyError: row.notify_error ?? null,
    tracksNotifications: "merchant_notified_at" in row,
  };
}

/** All orders, newest first. Returns `[]` when Supabase is unconfigured. RLS limits rows to the
 * signed-in admin (the server client carries their session). */
export async function getOrders(): Promise<Order[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("orders").select(SELECT).order("created_at", {
    ascending: false,
  });
  return ((data ?? []) as unknown as OrderRow[]).map(mapOrder);
}

export async function getOrder(id: string): Promise<Order | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("orders").select(SELECT).eq("id", id).maybeSingle();
  return data ? mapOrder(data as unknown as OrderRow) : null;
}
