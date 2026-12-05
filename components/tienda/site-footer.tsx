import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { t } from "@/lib/i18n";
import { LEGAL_REVIEWED } from "@/lib/legal";

// Alto mínimo de 40 px: objetivo táctil en móvil. Sin separación vertical, las filas quedan al mismo paso que antes.
const linkClass = "inline-flex min-h-10 items-center hover:text-white";

export function SiteFooter() {
  return (
    <footer className="mt-16 bg-band text-white">
      <div className="container-page flex flex-col gap-6 py-10 text-sm text-white/80 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <BrandMark className="size-6" />
          <p>{t("footer.copyright", { year: new Date().getFullYear() })}</p>
        </div>
        <nav aria-label={t("footer.label")} className="-my-2.5 flex flex-wrap gap-x-5">
          <Link href="/armazones" className={linkClass}>{t("common.frames")}</Link>
          <Link href="/lentes" className={linkClass}>{t("common.contactLenses")}</Link>
          <Link href="/marcas" className={linkClass}>{t("brands.title")}</Link>
          <Link href="/cuenta/recetas" className={linkClass}>{t("nav.myPrescription")}</Link>
          <Link href="/cuenta" className={linkClass}>{t("account.title")}</Link>
          <Link href="/pedido" className={linkClass}>{t("footer.orderLookup")}</Link>
          <Link href="/cambios-y-devoluciones" className={linkClass}>{t("returns.title")}</Link>
          {LEGAL_REVIEWED && (
            <>
              <Link href="/terminos" className={linkClass}>{t("footer.terms")}</Link>
              <Link href="/privacidad" className={linkClass}>{t("footer.privacy")}</Link>
            </>
          )}
        </nav>
      </div>
    </footer>
  );
}
