import { describe, expect, it } from "vitest";
import {
  buyerFromSession,
  deliveryFromSession,
  formatAddressLines,
  hasDelivery,
  SHIPPING_COUNTRIES,
} from "./delivery";

const address = {
  line1: " 1 rue de la Paix ",
  line2: "",
  postal_code: "75002",
  city: "Paris",
  state: null,
  country: "FR",
};

describe("deliveryFromSession", () => {
  it("reads the address from collected_information (current API versions)", () => {
    const details = deliveryFromSession({
      customer_details: { phone: "+33 6 00 00 00 00" },
      collected_information: { shipping_details: { name: "A. Client", address } },
    });
    expect(details).toEqual({
      phone: "+33 6 00 00 00 00",
      shipping_name: "A. Client",
      shipping_line1: "1 rue de la Paix",
      shipping_line2: null,
      shipping_postal_code: "75002",
      shipping_city: "Paris",
      shipping_state: null,
      shipping_country: "FR",
    });
  });

  it("falls back to shipping_details (older API versions)", () => {
    const details = deliveryFromSession({ shipping_details: { name: "B", address } });
    expect(details.shipping_city).toBe("Paris");
    expect(details.phone).toBeNull();
  });

  it("returns nothing to write when the session has no delivery data", () => {
    expect(hasDelivery(deliveryFromSession({ customer_details: { email: "x@y.z" } }))).toBe(false);
  });
});

describe("buyerFromSession", () => {
  it("trims and defaults to empty strings", () => {
    expect(buyerFromSession({ customer_details: { email: " a@b.c ", name: null } })).toEqual({
      email: "a@b.c",
      customer_name: "",
    });
  });
});

describe("formatAddressLines", () => {
  it("joins postcode and city and drops empty lines", () => {
    expect(
      formatAddressLines({
        shippingName: "A",
        shippingLine1: "1 rue",
        shippingLine2: null,
        shippingPostalCode: "75002",
        shippingCity: "Paris",
        shippingCountry: "FR",
      }),
    ).toEqual(["A", "1 rue", "75002 Paris", "FR"]);
  });

  it("is null without a street line", () => {
    expect(formatAddressLines({ shippingCity: "Paris" })).toBeNull();
  });
});

it("ships to France first", () => {
  expect(SHIPPING_COUNTRIES[0]).toBe("FR");
});
