import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/layout/container";
import { formatAddressLines } from "@/core/stripe/delivery";
import {
  AdminNotConfigured,
  OrderStatusForm,
  ResendEmailsButton,
  guardAdminPage,
  getOrder,
  orderReference,
} from "@/features/admin";
import { formatEur } from "@/lib/format";

export default async function AdminOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const guard = await guardAdminPage();
  if (!guard.configured) return <AdminNotConfigured />;

  const { id } = await params;
  const order = await getOrder(id);
  if (!order) notFound();

  const address = formatAddressLines(order);
  const paid = order.status === "paid" || order.status === "fulfilled";
  const sentAt = (iso: string) =>
    `envoyé le ${new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`;

  return (
    <Container className="py-12">
      <Link
        href="/admin/commandes"
        className="label-eyebrow text-muted-foreground hover:text-foreground"
      >
        ← Commandes
      </Link>
      <h1 className="mt-3 font-serif text-3xl font-light">Commande {orderReference(order.id)}</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        {new Date(order.createdAt).toLocaleString("fr-FR")}
      </p>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1.5fr_1fr]">
        <div>
          <ul className="divide-y border-t border-b">
            {order.items.map((item) => (
              <li key={item.slug} className="flex justify-between py-3 text-sm">
                <span>
                  {item.name} × {item.quantity}
                </span>
                <span>{formatEur(item.priceEur * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-between font-medium">
            <span>Total</span>
            <span>{formatEur(order.totalEur)}</span>
          </div>
        </div>

        <aside className="space-y-6">
          <div>
            <p className="label-eyebrow text-muted-foreground">Client</p>
            <p className="mt-1 text-sm">{order.customerName || "—"}</p>
            <p className="text-muted-foreground text-sm">{order.email || "—"}</p>
            <p className="text-muted-foreground text-sm">{order.phone || "Téléphone non fourni"}</p>
          </div>
          <div>
            <p className="label-eyebrow text-muted-foreground">Livraison</p>
            {address ? (
              <p className="mt-1 text-sm">
                {address.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </p>
            ) : (
              <p className="text-muted-foreground mt-1 text-sm">
                Adresse non fournie — commande passée avant l’ajout de l’adresse de livraison.
                Contacter le client.
              </p>
            )}
          </div>
          {paid && order.tracksNotifications ? (
            <div className="space-y-2">
              <p className="label-eyebrow text-muted-foreground">E-mails</p>
              <p className="text-sm">
                Boutique :{" "}
                {order.merchantNotifiedAt ? sentAt(order.merchantNotifiedAt) : "non envoyé"}
              </p>
              <p className="text-sm">
                Client :{" "}
                {order.customerNotifiedAt ? sentAt(order.customerNotifiedAt) : "non envoyé"}
              </p>
              {order.notifyError ? (
                <p className="text-destructive text-sm">Dernière erreur : {order.notifyError}</p>
              ) : null}
              {!order.merchantNotifiedAt || !order.customerNotifiedAt ? (
                <ResendEmailsButton id={order.id} />
              ) : null}
            </div>
          ) : null}
          <OrderStatusForm id={order.id} status={order.status} />
        </aside>
      </div>
    </Container>
  );
}
