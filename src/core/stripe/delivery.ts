/**
 * Delivery details read off a completed Checkout Session.
 *
 * No `server-only` here so it can be unit-tested; it only reshapes data Stripe already sent.
 *
 * Stripe has moved the collected shipping address between API versions: newer sessions carry it
 * under `collected_information.shipping_details`, older ones under `shipping_details`. Both are
 * read so an account-level API version change can't silently drop the address again.
 */

/** Countries Checkout will ship to. Stripe requires an explicit list when collecting addresses. */
export const SHIPPING_COUNTRIES = [
  // France and its neighbours first: they are the maison's market.
  "FR",
  "BE",
  "LU",
  "MC",
  "CH",
  // Rest of the European Union.
  "AT",
  "BG",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "GR",
  "HR",
  "HU",
  "IE",
  "IT",
  "LT",
  "LV",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
  // Close non-EU markets.
  "GB",
  "NO",
] as const;

type Address = {
  line1?: string | null;
  line2?: string | null;
  postal_code?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
} | null;

type ShippingDetails = { name?: string | null; address?: Address } | null | undefined;

/** The parts of a Checkout Session this module reads. Loose on purpose (see the note above). */
export type SessionLike = {
  customer_details?: {
    email?: string | null;
    name?: string | null;
    phone?: string | null;
  } | null;
  shipping_details?: ShippingDetails;
  collected_information?: { shipping_details?: ShippingDetails } | null;
};

export type BuyerDetails = {
  email: string;
  customer_name: string;
};

export type DeliveryDetails = {
  phone: string | null;
  shipping_name: string | null;
  shipping_line1: string | null;
  shipping_line2: string | null;
  shipping_postal_code: string | null;
  shipping_city: string | null;
  shipping_state: string | null;
  shipping_country: string | null;
};

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

export function buyerFromSession(session: SessionLike): BuyerDetails {
  return {
    email: session.customer_details?.email?.trim() ?? "",
    customer_name: session.customer_details?.name?.trim() ?? "",
  };
}

export function deliveryFromSession(session: SessionLike): DeliveryDetails {
  const shipping = session.collected_information?.shipping_details ?? session.shipping_details;
  const address = shipping?.address ?? null;
  return {
    phone: clean(session.customer_details?.phone),
    shipping_name: clean(shipping?.name),
    shipping_line1: clean(address?.line1),
    shipping_line2: clean(address?.line2),
    shipping_postal_code: clean(address?.postal_code),
    shipping_city: clean(address?.city),
    shipping_state: clean(address?.state),
    shipping_country: clean(address?.country),
  };
}

/** True when there is anything worth writing — avoids blanking columns on an event without them. */
export function hasDelivery(details: DeliveryDetails): boolean {
  return Object.values(details).some((value) => value !== null);
}

/** One-line postal address for emails and lists; `null` when no address was collected. */
export function formatAddressLines(details: {
  shippingName?: string | null;
  shippingLine1?: string | null;
  shippingLine2?: string | null;
  shippingPostalCode?: string | null;
  shippingCity?: string | null;
  shippingState?: string | null;
  shippingCountry?: string | null;
}): string[] | null {
  if (!details.shippingLine1) return null;
  const cityLine = [details.shippingPostalCode, details.shippingCity].filter(Boolean).join(" ");
  return [
    details.shippingName,
    details.shippingLine1,
    details.shippingLine2,
    cityLine,
    details.shippingState,
    details.shippingCountry,
  ].filter((line): line is string => Boolean(line && line.trim()));
}
