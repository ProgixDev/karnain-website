import type { Metadata } from "next";
import { getDictionary, isLocale } from "@/core/i18n";
import { CheckoutForm } from "@/features/cart";

type Params = { locale: string };

// Reached only from the bag; nothing here for search engines.
export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { locale } = await params;
  const dict = getDictionary(isLocale(locale) ? locale : undefined);
  return { title: dict.meta.checkoutTitle, robots: { index: false, follow: false } };
}

export default function CheckoutPage() {
  return <CheckoutForm />;
}
