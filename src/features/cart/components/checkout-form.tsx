"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { Container } from "@/components/layout/container";
import { useI18n } from "@/components/i18n/i18n-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SHIPPING_COUNTRIES } from "@/core/stripe/delivery";
import { useHydrated } from "@/hooks/use-hydrated";
import { formatEur } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  type CheckoutDetailsInput,
  type CheckoutField,
  checkoutDetailsSchema,
  checkoutFieldErrors,
} from "../checkout-details";
import { cartSubtotal } from "../lib";
import { useCartStore } from "../provider";

type Values = Required<CheckoutDetailsInput>;
type ErrorCode = "required" | "email" | "phone";

const STORAGE_KEY = "karnain-checkout-details";

const EMPTY: Values = {
  email: "",
  firstName: "",
  lastName: "",
  phone: "",
  line1: "",
  line2: "",
  postalCode: "",
  city: "",
  country: "FR",
};

/**
 * The order page: the buyer gives their email, name, phone and delivery address here, sees what
 * they are paying for, and only then goes to Stripe to pay. What they type is kept for the tab
 * (sessionStorage), so coming back from Stripe's “back” link doesn't make them type it again.
 */
export function CheckoutForm() {
  const lines = useCartStore((state) => state.lines);
  const hydrated = useHydrated();
  const { dict, locale, href } = useI18n();
  const t = dict.checkout;

  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<CheckoutField, ErrorCode>>>({});
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<"failed" | "unavailable" | null>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring browser-only state once on mount
      if (saved) setValues({ ...EMPTY, ...(JSON.parse(saved) as Partial<Values>) });
    } catch {
      // Storage blocked or corrupt: start from an empty form.
    }
  }, []);

  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: "region" });
    const [home, ...rest] = SHIPPING_COUNTRIES;
    const sorted = rest
      .map((code) => ({ code, name: names.of(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
    return [{ code: home, name: names.of(home) ?? home }, ...sorted];
  }, [locale]);

  function update(field: CheckoutField, value: string) {
    setValues((current) => {
      const next = { ...current, [field]: value };
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Not critical.
      }
      return next;
    });
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFailure(null);
    const parsed = checkoutDetailsSchema.safeParse(values);
    if (!parsed.success) {
      const fieldErrors = checkoutFieldErrors(parsed.error);
      setErrors(fieldErrors);
      const first = Object.keys(fieldErrors)[0];
      if (first) document.getElementById(`checkout-${first}`)?.focus();
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: lines.map((line) => ({ slug: line.slug, quantity: line.quantity })),
          locale,
          customer: parsed.data,
        }),
      });
      const data: { url?: string; error?: string } = await response.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setFailure(data.error === "not-configured" ? "unavailable" : "failed");
    } catch {
      setFailure("failed");
    }
    setPending(false);
  }

  const errorText = (code: ErrorCode | undefined) =>
    code === "email" ? t.invalidEmail : code === "phone" ? t.invalidPhone : t.required;

  if (!hydrated) return <Container className="min-h-96 py-16 md:py-24" />;

  if (lines.length === 0) {
    return (
      <Container className="py-16 md:py-24">
        <h1 className="font-serif text-4xl font-light md:text-5xl">{t.title}</h1>
        <div className="mt-10 flex flex-col items-start gap-4">
          <p className="text-muted-foreground">{dict.cart.empty}</p>
          <Link
            href={href("/collection")}
            className={cn(buttonVariants({ variant: "outline" }), "label-eyebrow")}
          >
            {dict.cart.emptyCta}
          </Link>
        </div>
      </Container>
    );
  }

  const field = (
    name: CheckoutField,
    label: string,
    props: Omit<React.ComponentProps<"input">, "name" | "value" | "onChange"> & {
      hint?: string;
    } = {},
  ) => (
    <Field
      {...props}
      key={name}
      name={name}
      label={label}
      value={values[name]}
      error={errors[name] ? errorText(errors[name]) : undefined}
      onChange={(value) => update(name, value)}
    />
  );

  return (
    <Container className="py-16 md:py-24">
      <h1 className="font-serif text-4xl font-light md:text-5xl">{t.title}</h1>

      <form noValidate onSubmit={onSubmit} className="mt-10 grid gap-12 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-10">
          <fieldset className="space-y-5">
            <legend className="label-eyebrow text-muted-foreground mb-5">{t.contact}</legend>
            {field("email", t.email, {
              type: "email",
              autoComplete: "email",
              inputMode: "email",
              hint: t.emailHint,
            })}
            <div className="grid gap-5 sm:grid-cols-2">
              {field("firstName", t.firstName, { autoComplete: "given-name" })}
              {field("lastName", t.lastName, { autoComplete: "family-name" })}
            </div>
            {field("phone", t.phone, {
              type: "tel",
              autoComplete: "tel",
              inputMode: "tel",
              hint: t.phoneHint,
            })}
          </fieldset>

          <fieldset className="space-y-5">
            <legend className="label-eyebrow text-muted-foreground mb-5">{t.delivery}</legend>
            {field("line1", t.line1, { autoComplete: "address-line1" })}
            {field("line2", t.line2, { autoComplete: "address-line2" })}
            <div className="grid gap-5 sm:grid-cols-[1fr_2fr]">
              {field("postalCode", t.postalCode, { autoComplete: "postal-code" })}
              {field("city", t.city, { autoComplete: "address-level2" })}
            </div>
            <div className="space-y-2">
              <label htmlFor="checkout-country" className="text-sm">
                {t.country}
              </label>
              <select
                id="checkout-country"
                name="country"
                autoComplete="country"
                value={values.country}
                onChange={(event) => update("country", event.target.value)}
                className="border-input focus-visible:ring-ring focus-visible:ring-offset-background bg-background flex h-11 w-full rounded-md border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
              >
                {countries.map((country) => (
                  <option key={country.code} value={country.code}>
                    {country.name}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>
        </div>

        <aside className="h-fit space-y-5 lg:sticky lg:top-28">
          <p className="label-eyebrow text-muted-foreground">{t.summary}</p>
          <ul className="divide-y border-t border-b">
            {lines.map((line) => (
              <li key={line.slug} className="flex items-start justify-between gap-3 py-4">
                <div>
                  <p className="font-serif text-lg">{line.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {t.quantity} {line.quantity}
                  </p>
                </div>
                <p className="text-sm">{formatEur(line.priceEur * line.quantity, locale)}</p>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between border-b pb-4">
            <span className="label-eyebrow text-muted-foreground">{t.total}</span>
            <span className="text-xl">{formatEur(cartSubtotal(lines), locale)}</span>
          </div>
          <Button type="submit" size="lg" disabled={pending} className="label-eyebrow h-12 w-full">
            {pending ? t.paying : t.pay}
          </Button>
          {failure ? (
            <p role="alert" className="text-destructive text-center text-sm">
              {failure === "unavailable" ? t.unavailable : t.failed}
            </p>
          ) : null}
          <p className="text-muted-foreground text-center text-xs">{t.secure}</p>
          <Link
            href={href("/panier")}
            className="text-muted-foreground hover:text-foreground block text-center text-sm underline-offset-4 hover:underline"
          >
            {t.back}
          </Link>
        </aside>
      </form>
    </Container>
  );
}

function Field({
  name,
  label,
  value,
  error,
  hint,
  onChange,
  ...props
}: {
  name: CheckoutField;
  label: string;
  value: string;
  error?: string;
  hint?: string;
  onChange: (value: string) => void;
} & Omit<React.ComponentProps<"input">, "onChange" | "value" | "name">) {
  const id = `checkout-${name}`;
  const describedBy = useId();
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <Input
        id={id}
        name={name}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? describedBy : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="h-11"
        {...props}
      />
      {error ? (
        <p id={describedBy} className="text-destructive text-xs">
          {error}
        </p>
      ) : hint ? (
        <p id={describedBy} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
