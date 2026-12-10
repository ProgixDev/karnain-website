"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { type ActionResult, resendOrderEmails } from "../actions";

/** Sends the emails a paid order still owes; already-sent ones are skipped server-side. */
export function ResendEmailsButton({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    resendOrderEmails,
    null,
  );

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline" disabled={pending} className="label-eyebrow">
        {pending ? "Envoi…" : "Renvoyer les e-mails"}
      </Button>
      {state?.ok ? <p className="text-muted-foreground text-sm">E-mails envoyés.</p> : null}
      {state && !state.ok ? <p className="text-destructive text-sm">{state.error}</p> : null}
    </form>
  );
}
