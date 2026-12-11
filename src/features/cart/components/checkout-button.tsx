"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCartStore } from "../provider";
import { useI18n } from "@/components/i18n/i18n-provider";

/**
 * Bag → order page. Asks `/api/checkout` whether online checkout is live (no secret reaches the
 * client). When live, leads to `/commande`, where the buyer gives their details before paying;
 * otherwise the button stays disabled with the “paiement bientôt” note.
 */
export function CheckoutButton() {
  const lines = useCartStore((state) => state.lines);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const { dict, href } = useI18n();
  const t = dict.cart;

  useEffect(() => {
    let active = true;
    fetch("/api/checkout")
      .then((response) => response.json())
      .then((data: { enabled?: boolean }) => {
        if (active) setEnabled(Boolean(data.enabled));
      })
      .catch(() => {
        if (active) setEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (enabled !== true) {
    return (
      <>
        <Button size="lg" disabled className="label-eyebrow h-12 w-full">
          {t.checkout}
        </Button>
        {enabled === false ? (
          <p className="text-muted-foreground text-center text-xs">{t.checkoutSoon}</p>
        ) : null}
      </>
    );
  }

  return (
    <>
      <Link
        href={href("/commande")}
        aria-disabled={lines.length === 0}
        className={cn(
          buttonVariants({ size: "lg" }),
          "label-eyebrow h-12 w-full",
          lines.length === 0 && "pointer-events-none opacity-50",
        )}
      >
        {t.checkout}
      </Link>
    </>
  );
}
