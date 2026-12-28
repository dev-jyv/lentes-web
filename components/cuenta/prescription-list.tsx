"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { hasRxValues, isExpired, rxName, rxStatusLabel } from "@/lib/prescription";
import { t } from "@/lib/i18n";
import { isFirstLoad, usePrescriptions } from "@/lib/keep-last-ok";

export function PrescriptionList() {
  const query = usePrescriptions();
  if (isFirstLoad(query)) return <Skeleton className="h-20 w-full" />;
  // Sin una lista leída no se dice que no hay recetas.
  if (query.data?.status !== 200) {
    return (
      <div className="space-y-2 text-sm">
        <p role="alert" className="text-destructive">{t("checkout.rx.loadFailed")}</p>
        <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
          {query.isFetching ? t("common.loading") : t("common.retry")}
        </Button>
      </div>
    );
  }
  const items = query.data.data.items;
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{t("rx.empty")}</p>;

  return (
    <ul className="divide-y rounded-lg border">
      {items.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
          <div>
            <p className="font-medium">{rxName(r)} <span className="font-normal text-muted-foreground">· {r.kind === "glasses" ? t("common.frames") : t("common.contactLenses")}</span></p>
            <p className="text-xs text-muted-foreground">
              {/* Una receta puede venir solo en foto o sin vigencia (SPEC 29). */}
              {hasRxValues(r) ? <span className="optic">{t("rx.eyes", { od: r.od_sphere, os: r.os_sphere })}</span> : t("checkout.rx.photoOnly")}
              {r.expires_at && <> · {t("rx.validUntil", { date: r.expires_at })}</>}
              {r.pd_mm != null && <> · <span className="optic">{t("rx.pd", { value: r.pd_mm })}</span></>}
            </p>
          </div>
          {r.status === "rejected" && r.reject_reason && (
            <p className="basis-full text-sm text-destructive">{t("rx.rejectReason", { reason: r.reject_reason })}</p>
          )}
          <div className="flex gap-2">
            {isExpired(r.expires_at) && <Badge variant="outline">{t("rx.expired")}</Badge>}
            <Badge variant={r.status === "rejected" ? "destructive" : "secondary"}>
              {rxStatusLabel[r.status]}
            </Badge>
          </div>
        </li>
      ))}
    </ul>
  );
}
