import type { RxStatus } from "@/lib/api/generated/model";
import { t } from "@/lib/i18n";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export type AllowedType = (typeof ALLOWED_TYPES)[number];

export const rxStatusLabel: Record<RxStatus, string> = t("labels.rxStatus", { returnObjects: true });

export const isExpired = (expiresAt: string) => expiresAt < new Date().toISOString().slice(0, 10);

// Una receta sirve si no está rechazada ni vencida (sin fecha de vencimiento no vence).
export const isUsable = (r: { status: RxStatus; expires_at?: string | null }) =>
  r.status !== "rejected" && !(r.expires_at && isExpired(r.expires_at));
