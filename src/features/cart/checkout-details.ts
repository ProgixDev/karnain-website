import { z } from "zod";
import { SHIPPING_COUNTRIES } from "@/core/stripe/delivery";

/**
 * What the order page asks before payment: who is buying, how to reach them, where the bottle
 * goes. Shared by the form (instant feedback) and `/api/checkout` (the only check that counts —
 * the browser's copy can be bypassed).
 *
 * The maison asked for this on its own page rather than on Stripe's: buyers were taken straight
 * from the bag to a payment form and the shop had nothing to ship to.
 */

const text = (max: number) => z.string().trim().max(max);
const required = (max: number) => text(max).min(1, "required");

/** Digits, spaces, dots, dashes, parentheses and a leading +; 6 to 15 digits in all (E.164). */
export function isPlausiblePhone(value: string): boolean {
  if (!/^\+?[\d\s.\-()]+$/.test(value)) return false;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 15;
}

export const checkoutDetailsSchema = z.object({
  // Trim first: a pasted address often carries a stray space, which the email check would refuse.
  email: z.string().trim().max(254).pipe(z.email("email")),
  firstName: required(80),
  lastName: required(80),
  phone: required(30).refine(isPlausiblePhone, "phone"),
  line1: required(200),
  line2: text(200).optional().default(""),
  postalCode: required(20),
  city: required(100),
  country: z.enum(SHIPPING_COUNTRIES, "required"),
});

export type CheckoutDetailsInput = z.input<typeof checkoutDetailsSchema>;
export type CheckoutDetails = z.output<typeof checkoutDetailsSchema>;

export type CheckoutField = keyof CheckoutDetails;

/** Field → error code (`required`, `email`, `phone`) for the form to translate. */
export function checkoutFieldErrors(
  error: z.ZodError,
): Partial<Record<CheckoutField, "required" | "email" | "phone">> {
  const out: Partial<Record<CheckoutField, "required" | "email" | "phone">> = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as CheckoutField | undefined;
    if (!field || out[field]) continue;
    out[field] =
      issue.message === "email" ? "email" : issue.message === "phone" ? "phone" : "required";
  }
  return out;
}

/** The `orders` columns these details fill (2026-12-10 migration). */
export function orderColumnsFromDetails(details: CheckoutDetails) {
  const fullName = `${details.firstName} ${details.lastName}`;
  return {
    email: details.email,
    customer_name: fullName,
    phone: details.phone,
    shipping_name: fullName,
    shipping_line1: details.line1,
    shipping_line2: details.line2 || null,
    shipping_postal_code: details.postalCode,
    shipping_city: details.city,
    shipping_state: null,
    shipping_country: details.country,
  };
}
