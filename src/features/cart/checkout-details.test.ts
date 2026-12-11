import { describe, expect, it } from "vitest";
import {
  checkoutDetailsSchema,
  checkoutFieldErrors,
  isPlausiblePhone,
  orderColumnsFromDetails,
} from "./checkout-details";

const valid = {
  email: " marie@example.fr ",
  firstName: "Marie",
  lastName: "Dupont",
  phone: "+33 6 12 34 56 78",
  line1: "12 rue de la Paix",
  postalCode: "75002",
  city: "Paris",
  country: "FR",
};

describe("checkoutDetailsSchema", () => {
  it("accepts a complete French order and trims", () => {
    const parsed = checkoutDetailsSchema.parse(valid);
    expect(parsed.email).toBe("marie@example.fr");
    expect(parsed.line2).toBe("");
  });

  it("reports each missing or malformed field with a code", () => {
    const result = checkoutDetailsSchema.safeParse({
      ...valid,
      email: "marie",
      phone: "abc",
      city: " ",
      country: "US",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(checkoutFieldErrors(result.error)).toEqual({
      email: "email",
      phone: "phone",
      city: "required",
      country: "required",
    });
  });

  it("refuses an undefined body", () => {
    expect(checkoutDetailsSchema.safeParse(undefined).success).toBe(false);
  });
});

describe("isPlausiblePhone", () => {
  it.each(["0612345678", "+33 6 12 34 56 78", "(06) 12.34.56.78", "+44 7700 900123"])(
    "accepts %s",
    (value) => expect(isPlausiblePhone(value)).toBe(true),
  );
  it.each(["12345", "+33 6 12 34 56 78 90 12 34", "06 12 ab 56", ""])("refuses %s", (value) =>
    expect(isPlausiblePhone(value)).toBe(false),
  );
});

describe("orderColumnsFromDetails", () => {
  it("maps the form onto the orders columns", () => {
    const columns = orderColumnsFromDetails(checkoutDetailsSchema.parse(valid));
    expect(columns).toMatchObject({
      email: "marie@example.fr",
      customer_name: "Marie Dupont",
      shipping_name: "Marie Dupont",
      phone: "+33 6 12 34 56 78",
      shipping_line2: null,
      shipping_country: "FR",
    });
  });
});
