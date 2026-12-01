import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { t } from "@/lib/i18n";

// 404 de la tienda: lo usan notFound() y cualquier URL sin ruta. Se renderiza dentro del layout raíz (header y footer).
export const metadata: Metadata = { title: t("notFound.metaTitle") };

export default function NotFound() {
  return (
    <div className="container-page flex flex-col items-center py-16 text-center lg:py-24">
      <p className="text-sm font-medium text-muted-foreground">{t("notFound.eyebrow")}</p>
      <h1 className="mt-2 text-3xl sm:text-4xl">{t("notFound.title")}</h1>
      <p className="mt-3 max-w-md text-muted-foreground">{t("notFound.body")}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/" className={buttonVariants({ size: "lg", className: "h-11 px-5" })}>
          {t("notFound.home")}
        </Link>
        <Link href="/armazones" className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 px-5" })}>
          {t("common.viewFrames")}
        </Link>
        <Link href="/lentes" className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 px-5" })}>
          {t("common.viewContactLenses")}
        </Link>
      </div>
    </div>
  );
}
