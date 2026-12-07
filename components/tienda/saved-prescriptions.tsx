"use client";

import { useEffect, useState } from "react";
import { useListPrescriptions } from "@/lib/api/generated/api";
import type { Prescription, PrescriptionKind } from "@/lib/api/generated/model";
import { env } from "@/lib/env";
import { t } from "@/lib/i18n";
import { isUsable } from "@/lib/prescription";
import { createClient } from "@/lib/supabase/client";

const dateFmt = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const fmtDate = (iso: string) => dateFmt.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));
const rxDate = (r: Prescription) => fmtDate(r.issued_at ?? r.created_at);

// Recetas guardadas que sirven para precargar la graduación (SPEC 30): con sesión, del tipo pedido, usables y con
// valores (las que son solo foto no sirven). La más reciente primero. Sin sesión no se consulta la API.
export function useSavedPrescriptions(kind: PrescriptionKind) {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    if (!env.supabaseUrl) return;
    const { data } = createClient().auth.onAuthStateChange((_e, s) => setSignedIn(!!s));
    return () => data.subscription.unsubscribe();
  }, []);
  const query = useListPrescriptions({ query: { enabled: signedIn } });
  const items = signedIn && query.data?.status === 200 ? query.data.data.items : [];
  return items
    .filter((r) => (r.kind ?? "contact_lens") === kind && isUsable(r) && r.od_sphere != null && r.os_sphere != null)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

// Selector "Receta para precargar" con el aviso "Usamos tu receta del …". `value` es el id elegido o "none".
export function PrefillPicker({ id, items, value, onChange, notes }: {
  id: string; items: Prescription[]; value: string; onChange: (v: string) => void; notes?: string[];
}) {
  if (!items.length) return null;
  const picked = items.find((r) => r.id === value);
  return (
    <div className="space-y-2 rounded-xl border border-blue/30 bg-blue-soft/50 p-3 text-sm">
      <label htmlFor={id} className="block text-xs font-medium">{t("rx.prefill.choose")}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-lg border bg-card px-3 text-sm">
        {items.map((r) => (
          <option key={r.id} value={r.id}>
            {r.doctor_name ? t("rx.prefill.option", { doctor: r.doctor_name, date: rxDate(r) }) : t("rx.prefill.optionNoDoctor", { date: rxDate(r) })}
          </option>
        ))}
        <option value="none">{t("rx.prefill.none")}</option>
      </select>
      {picked && <p role="status">{t("rx.prefill.using", { date: rxDate(picked) })}</p>}
      {notes?.map((n) => <p key={n} className="text-xs text-destructive">{n}</p>)}
    </div>
  );
}
