"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";

// Falla al cargar una página (p. ej. la API no responde). Se renderiza dentro del layout raíz: conserva header y footer.
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div className="container-page flex flex-col items-center py-16 text-center lg:py-24">
      <h1 className="text-3xl sm:text-4xl">{t("globalError.title")}</h1>
      <p role="alert" className="mt-3 max-w-md text-muted-foreground">{t("globalError.body")}</p>
      <Button size="lg" className="mt-8 h-11 px-5" onClick={() => retry()}>{t("common.retry")}</Button>
    </div>
  );
}
