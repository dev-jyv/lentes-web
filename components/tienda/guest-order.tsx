"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, LogIn, UserPlus } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { OrderView } from "@/components/cuenta/order-detail";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getGuestOrder } from "@/lib/api/generated/api";
import { clearGuestDraft, ORDER_TOKEN_PREFIX, readGuestDraft, saveSignupEmail } from "@/lib/guest-checkout";
import { orderProgress } from "@/lib/order";
import { t } from "@/lib/i18n";

// El token llega en ?t= (correo, vuelta de Mercado Pago o consulta de pedido). Se guarda en la pestaña y se quita de la
// barra de direcciones para que no quede en el historial ni llegue a PostHog/Sentry; al recargar se lee de la pestaña.
const tokenKey = (id: string) => `${ORDER_TOKEN_PREFIX}${id}`;

const noSubscribe = () => () => {};

function useOrderToken(id: string, fromUrl: string) {
  // En el servidor (y al hidratar) no hay pestaña que leer: null significa "todavía no se sabe".
  const stored = useSyncExternalStore(noSubscribe, () => {
    try {
      return sessionStorage.getItem(tokenKey(id)) ?? "";
    } catch {
      return ""; // Sin sessionStorage (modo privado estricto) el enlace sirve, solo no sobrevive a recargar.
    }
  }, () => null);
  useEffect(() => {
    if (!fromUrl) return;
    try {
      sessionStorage.setItem(tokenKey(id), fromUrl);
    } catch {
      // Ver arriba.
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("t");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [id, fromUrl]);
  return { token: fromUrl || stored || "", ready: !!fromUrl || stored !== null };
}

export function GuestOrder({ id, token: tokenFromUrl }: { id: string; token: string }) {
  const { token, ready } = useOrderToken(id, tokenFromUrl);
  const query = useQuery({
    queryKey: ["guest-order", id, token],
    queryFn: () => getGuestOrder(id, { headers: { "X-Order-Token": token } }),
    enabled: !!token,
    retry: false,
  });
  // El correo de la compra prellena el registro; se lee antes de borrar el borrador.
  const [email] = useState(() => readGuestDraft().contact?.email);
  const order = query.data?.status === 200 ? query.data.data : undefined;
  const paid = !!order && (order.paid_at != null || orderProgress(order.status) !== null);
  // Pagado el pedido, el borrador de la pestaña (contacto y dirección) ya no hace falta; el correo pasa al registro
  // por la pestaña, nunca por la URL.
  useEffect(() => {
    if (!paid) return;
    if (email) saveSignupEmail(email);
    clearGuestDraft();
  }, [paid, email]);

  const back = (
    <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue underline-offset-4 hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" />{t("guestOrder.back")}
    </Link>
  );

  if (!ready || (token && query.isLoading)) {
    return <div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-20 w-full rounded-2xl" /><Skeleton className="h-64 w-full rounded-2xl" /></div>;
  }
  if (token && query.isError) {
    return (
      <div className="space-y-4">{back}
        <p className="text-sm text-destructive">{t("guestOrder.loadFailed")}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>{t("common.retry")}</Button>
      </div>
    );
  }
  if (!order) {
    return (
      <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-dashed p-8 text-center">
        <h1 className="font-display text-2xl">{t("guestOrder.notFound")}</h1>
        <p className="text-sm text-muted-foreground">{t("guestOrder.notFoundBody")}</p>
        <Link href="/" className={buttonVariants({ size: "lg", className: "h-11 px-5" })}>{t("guestOrder.back")}</Link>
      </div>
    );
  }

  const signup = paid && (
    <section aria-labelledby="guest-signup" className="space-y-3 rounded-2xl border border-blue/40 bg-blue-soft p-5">
      <h2 id="guest-signup" className="flex items-center gap-2 text-lg"><UserPlus className="size-5 text-blue" aria-hidden="true" />{t("guestOrder.createAccountTitle")}</h2>
      <p className="text-sm">{t("guestOrder.createAccountBody")}</p>
      <Link href="/registro" className={buttonVariants({ size: "lg", className: "h-11 w-full" })}>
        {t("guestOrder.createAccountCta")}
      </Link>
    </section>
  );
  // Pedido de una cuenta abierto con su enlace o con la consulta (SPEC 27): se invita a iniciar sesión, no a registrarse.
  const login = (
    <section aria-labelledby="account-login" className="space-y-3 rounded-2xl border border-blue/40 bg-blue-soft p-5">
      <h2 id="account-login" className="flex items-center gap-2 text-lg"><LogIn className="size-5 text-blue" aria-hidden="true" />{t("guestOrder.accountTitle")}</h2>
      <p className="text-sm">{t("guestOrder.accountBody")}</p>
      <Link href="/login?next=%2Fcuenta%2Fpedidos" className={buttonVariants({ size: "lg", className: "h-11 w-full" })}>
        {t("guestOrder.accountCta")}
      </Link>
    </section>
  );
  return <OrderView order={order} back={back} guest aside={order.has_account ? login : signup} />;
}
