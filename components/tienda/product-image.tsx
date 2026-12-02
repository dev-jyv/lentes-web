"use client";

import Image from "next/image";
import { useState } from "react";
import { t } from "@/lib/i18n";

// Imagen de la tarjeta de producto. Sin imagen, o si la URL no carga (p. ej. 404 en el bucket), muestra "Sin imagen"
// en lugar del ícono de imagen rota del navegador.
export function ProductImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">{t("product.noImage")}</div>;
  }
  return <Image src={src} alt={alt} fill unoptimized className="object-contain p-4" onError={() => setFailed(true)} />;
}
