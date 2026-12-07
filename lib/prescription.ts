import type { Prescription, RxStatus } from "@/lib/api/generated/model";
import { t } from "@/lib/i18n";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export type AllowedType = (typeof ALLOWED_TYPES)[number];

export const rxStatusLabel: Record<RxStatus, string> = t("labels.rxStatus", { returnObjects: true });

export const isExpired = (expiresAt?: string | null) => !!expiresAt && expiresAt < new Date().toISOString().slice(0, 10);

// Una receta sirve si no está rechazada ni vencida (sin fecha de vencimiento no vence).
export const isUsable = (r: { status: RxStatus; expires_at?: string | null }) =>
  r.status !== "rejected" && !isExpired(r.expires_at);

// Fecha larga en español ("1 de noviembre de 2026"); acepta fecha sola o fecha y hora.
const dateFmt = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const fmtRxDate = (iso: string) => dateFmt.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));

// Con SPEC 29 una receta puede no traer médico, fechas ni valores (solo foto): se nombra por su fecha.
export const hasRxValues = (r: Pick<Prescription, "od_sphere" | "os_sphere">) => r.od_sphere != null && r.os_sphere != null;
export const rxDate = (r: Pick<Prescription, "issued_at" | "created_at">) => fmtRxDate(r.issued_at ?? r.created_at);
export const rxName = (r: Pick<Prescription, "doctor_name" | "issued_at" | "created_at">) =>
  r.doctor_name || t("checkout.rx.issuedOn", { date: rxDate(r) });
