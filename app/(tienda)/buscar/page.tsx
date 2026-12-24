import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/tienda/product-card";
import { SearchTracker } from "@/components/tienda/search-tracker";
import { listProducts } from "@/lib/api/generated/api";
import { t } from "@/lib/i18n";
import { rankByQuery } from "@/lib/search";
import { rich } from "@/lib/rich";

export const metadata: Metadata = {
  title: t("search.title"),
  robots: { index: false, follow: true },
};

type SearchParams = Promise<{ q?: string | string[] }>;

const MIN_LENGTH = 2;
const MAX_LENGTH = 80;
// Enlaces dentro del texto de "sin resultados": el padding vertical con margen negativo da 44 px de área táctil sin
// cambiar el alto de la línea.
const EMPTY_LINK = "-my-2.5 inline-block py-2.5 text-primary underline";

export default async function SearchPage({ searchParams }: { searchParams: SearchParams }) {
  const { q: rawQ } = await searchParams;
  const q = (Array.isArray(rawQ) ? rawQ[0] : rawQ ?? "").trim();
  const length = [...q].length;
  const valid = length >= MIN_LENGTH && length <= MAX_LENGTH;

  const [frames, lenses] = valid
    ? await Promise.all([
        listProducts({ q, category: "frame", limit: 40 }).catch(() => null),
        listProducts({ q, category: "contact_lens", limit: 40 }).catch(() => null),
      ])
    : [null, null];
  const failed = valid && (frames?.status !== 200 || lenses?.status !== 200);
  const frameItems = frames?.status === 200 ? rankByQuery(frames.data.items, q) : [];
  const lensItems = lenses?.status === 200 ? rankByQuery(lenses.data.items, q) : [];
  const total = frameItems.length + lensItems.length;

  return (
    <div className="container-page space-y-8 py-10">
      <div className="space-y-1">
        <h1 className="text-3xl wrap-break-word">{valid ? t("search.results", { q }) : t("search.title")}</h1>
        {valid && !failed && total > 0 && (
          <p className="optic text-sm text-muted-foreground">{t("catalog.productCount", { count: total })}</p>
        )}
      </div>
      {!valid && <p className="text-muted-foreground">{t("search.lengthHint", { min: MIN_LENGTH, max: MAX_LENGTH })}</p>}
      {failed && <p role="alert" className="text-muted-foreground">{t("search.failed")}</p>}
      {valid && !failed && <SearchTracker length={length} results={total} />}
      {valid && !failed && total === 0 && (
        <p className="text-muted-foreground">
          {rich(t("search.empty"), {
            frames: (c) => <Link href="/armazones" className={EMPTY_LINK}>{c}</Link>,
            lenses: (c) => <Link href="/lentes" className={EMPTY_LINK}>{c}</Link>,
          })}
        </p>
      )}
      {frameItems.length > 0 && (
        <section aria-labelledby="res-armazones" className="space-y-4">
          <h2 id="res-armazones" className="text-2xl">{t("common.frames")}</h2>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {frameItems.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
      {lensItems.length > 0 && (
        <section aria-labelledby="res-lentes" className="space-y-4">
          <h2 id="res-lentes" className="text-2xl">{t("common.contactLenses")}</h2>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {lensItems.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      )}
    </div>
  );
}
