"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createGuestPrescriptionUploadUrl, createPrescription, createPrescriptionUploadUrl, getListPrescriptionsQueryKey,
} from "@/lib/api/generated/api";
import type { GuestPrescriptionInput, Prescription, PrescriptionKind } from "@/lib/api/generated/model";
import { ALLOWED_TYPES, MAX_FILE_BYTES, type AllowedType } from "@/lib/prescription";
import { t } from "@/lib/i18n";
import { revealFirstInvalid } from "@/lib/form";
import { useHydrated } from "@/lib/use-hydrated";

// La esfera es opcional por sí sola (SPEC 29): se exige la de cada ojo cuando no hay foto o cuando son micas.
// Un mensaje por causa: "-45" está fuera de rango aunque vaya en pasos de 0.25, y "abc" ni siquiera es número.
const isNum = (v: string) => v !== "" && !Number.isNaN(Number(v));
const power = z.string().trim()
  .refine((v) => v === "" || isNum(v), t("validation.number"))
  .refine((v) => !isNum(v) || (Number(v) >= -20 && Number(v) <= 20), t("validation.powerRange"))
  .refine((v) => !isNum(v) || (Number(v) * 4) % 1 === 0, t("validation.quarterSteps"));
const optPower = z.string().trim()
  .refine((v) => v === "" || isNum(v), t("validation.number"))
  .refine((v) => !isNum(v) || (Number(v) * 4) % 1 === 0, t("validation.quarterSteps"));
const optAxis = z.string().trim().refine(
  (v) => v === "" || (/^\d+$/.test(v) && Number(v) <= 180), t("validation.axisRange"),
);

const schema = z.object({
  od_sphere: power, od_cylinder: optPower, od_axis: optAxis, od_addition: z.string(),
  os_sphere: power, os_cylinder: optPower, os_axis: optAxis, os_addition: z.string(),
  // Médico, cédula y fechas son opcionales (SPEC 29).
  issued_at: z.string(),
  expires_at: z.string(),
  doctor_name: z.string().trim().refine((v) => v === "" || v.length >= 2, t("validation.min2")),
  doctor_license: z.string(),
  kind: z.enum(["contact_lens", "glasses"]),
  pd_mm: z.string().trim().refine(
    (v) => v === "" || (/^\d{2}(\.\d)?$/.test(v) && Number(v) >= 40 && Number(v) <= 80), t("validation.pdRange"),
  ),
}).refine((v) => !v.issued_at || !v.expires_at || v.expires_at >= v.issued_at, {
  path: ["expires_at"], message: t("validation.expiresAfterIssue"),
}).refine((v) => !v.od_cylinder || v.od_axis, { path: ["od_axis"], message: t("validation.axisWithCylinder") })
  .refine((v) => !v.os_cylinder || v.os_axis, { path: ["os_axis"], message: t("validation.axisWithCylinder") });
type Values = z.infer<typeof schema>;

// Micas graduadas (SPEC 29): sin la esfera de cada ojo y la distancia pupilar no se pueden fabricar.
const micasSchema = schema
  .refine((v) => v.od_sphere !== "", { path: ["od_sphere"], message: t("validation.required") })
  .refine((v) => v.os_sphere !== "", { path: ["os_sphere"], message: t("validation.required") })
  .refine((v) => v.pd_mm !== "", { path: ["pd_mm"], message: t("validation.required") });

// La API responde 400/409/422 con un `detail` en español apto para el cliente (valores inválidos, falta foto o
// esferas, tope de recetas en revisión).
function apiMessage(res: { status: number; data?: unknown }, fallback: string) {
  const detail = (res.data as { detail?: string } | undefined)?.detail;
  if (res.status === 503) return t("rx.form.unavailable");
  return [400, 409, 422].includes(res.status) && detail ? detail : fallback;
}

const num = (v: string) => (v === "" ? null : Number(v));
const str = (v: string) => (v.trim() === "" ? null : v.trim());

function Input2({
  label, name, errors, register, type = "text", placeholder, help, idPrefix,
}: {
  label: string; name: keyof Values; errors: Record<string, { message?: string } | undefined>;
  register: ReturnType<typeof useForm<Values>>["register"]; type?: string; placeholder?: string;
  // Explicación del campo (SPEC 30) e id único por formulario (puede haber dos en la misma página).
  help?: string; idPrefix: string;
}) {
  const id = `${idPrefix}-${name}`;
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">{label}</Label>
      <div className="flex items-center gap-2">
        <Input id={id} type={type} placeholder={placeholder} aria-invalid={!!errors[name]}
          aria-describedby={[help && `${id}-help`, errors[name] && `${id}-error`].filter(Boolean).join(" ") || undefined}
          {...register(name)} />
        {help && <InfoTip id={`${id}-help`} label={t("rx.help.what", { field: label })} text={help} />}
      </div>
      {errors[name] && <p id={`${id}-error`} className="text-xs text-destructive">{errors[name]?.message}</p>}
    </div>
  );
}

const fieldOf = (v: number | string | null | undefined) => (v == null ? "" : String(v));
const signed = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));

// Valores capturados en el formato del contrato; lo vacío no se manda (médico, fechas) o va como null.
function toInput(v: Values, r2Key: string | null): GuestPrescriptionInput {
  return {
    r2_key: r2Key,
    ...(v.od_sphere !== "" && { od_sphere: Number(v.od_sphere) }),
    ...(v.os_sphere !== "" && { os_sphere: Number(v.os_sphere) }),
    od_cylinder: num(v.od_cylinder), od_axis: num(v.od_axis), od_addition: str(v.od_addition),
    os_cylinder: num(v.os_cylinder), os_axis: num(v.os_axis), os_addition: str(v.os_addition),
    ...(v.issued_at && { issued_at: v.issued_at }),
    ...(v.expires_at && { expires_at: v.expires_at }),
    ...(v.doctor_name.trim() && { doctor_name: v.doctor_name.trim() }),
    doctor_license: str(v.doctor_license),
    kind: v.kind, pd_mm: v.kind === "glasses" ? num(v.pd_mm) : null,
  };
}

// Resumen corto de una receta capturada ("OD -2.00 · OI -2.25 · con foto"), para el paso del invitado.
export function rxSummary(r: GuestPrescriptionInput) {
  const parts = [
    r.od_sphere != null && `OD ${signed(r.od_sphere)}`,
    r.os_sphere != null && `OI ${signed(r.os_sphere)}`,
    r.pd_mm != null && t("rx.pd", { value: r.pd_mm }),
    r.r2_key && t("checkout.guest.rxWithPhoto"),
  ];
  return parts.filter(Boolean).join(" · ");
}

// `kind` fija el tipo y oculta su selector (configurador de micas, SPEC 17). `onCreated` avisa la receta creada
// y `onUnauthorized` una sesión expirada, para pedir iniciar sesión sin perder lo elegido.
// Una receta necesita la foto o la esfera de cada ojo (SPEC 29); `requireGraduation` (micas) exige además esferas y DP.
// `onGuestReady` es el modo invitado: sube la foto con la URL de invitado y devuelve los valores sin guardar nada,
// para que viajen en `POST /v1/checkout/guest`.
// `initial` precarga valores por ojo y DP desde una receta guardada (SPEC 30); cambiarla vuelve a precargar y
// `null` los vacía. `onDirtyChange` avisa cuando el cliente escribe, para no precargar encima de lo que capturó.
export function PrescriptionForm({
  kind: fixedKind, onCreated, onUnauthorized, initial, onDirtyChange, requireGraduation = false, onGuestReady,
}: {
  kind?: PrescriptionKind; onCreated?: (id: string) => void; onUnauthorized?: () => void; initial?: Prescription | null;
  onDirtyChange?: (dirty: boolean) => void; requireGraduation?: boolean;
  onGuestReady?: (input: GuestPrescriptionInput) => void;
} = {}) {
  const idPrefix = useId();
  const queryClient = useQueryClient();
  const hydrated = useHydrated();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { register, handleSubmit, reset, control, setValue, formState: { errors, isSubmitting, isDirty } } =
    useForm<Values>({
      resolver: zodResolver(requireGraduation ? micasSchema : schema),
      defaultValues: {
        od_sphere: "", od_cylinder: "", od_axis: "", od_addition: "",
        os_sphere: "", os_cylinder: "", os_axis: "", os_addition: "",
        issued_at: "", expires_at: "", doctor_name: "", doctor_license: "", kind: fixedKind ?? "contact_lens", pd_mm: "",
      },
    });

  const kind = useWatch({ control, name: "kind" });
  const initialSig = JSON.stringify(initial ?? null);
  useEffect(() => {
    const r = JSON.parse(initialSig) as Prescription | null;
    for (const side of ["od", "os"] as const) {
      setValue(`${side}_sphere`, fieldOf(r?.[`${side}_sphere`]));
      setValue(`${side}_cylinder`, fieldOf(r?.[`${side}_cylinder`]));
      setValue(`${side}_axis`, fieldOf(r?.[`${side}_axis`]));
      setValue(`${side}_addition`, fieldOf(r?.[`${side}_addition`]));
    }
    setValue("pd_mm", fieldOf(r?.pd_mm));
  }, [initialSig, setValue]);
  // La precarga usa setValue sin shouldDirty: solo lo que escribe el cliente cuenta como cambio.
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  function pick(f: File | null) {
    setFileError(null);
    setFile(null);
    if (!f) return;
    if (!ALLOWED_TYPES.includes(f.type as AllowedType)) return setFileError(t("rx.form.badFileType"));
    if (f.size > MAX_FILE_BYTES) return setFileError(t("rx.form.fileTooLarge"));
    setFile(f);
  }

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    setDone(false);
    if (!file && (v.od_sphere === "" || v.os_sphere === "")) return setError(t("rx.form.photoOrSpheres"));

    // Foto opcional: 1) URL prefirmada de R2  2) PUT directo desde el navegador. Si falla, lo capturado se conserva.
    let r2Key: string | null = null;
    if (file) {
      const up = onGuestReady
        ? await createGuestPrescriptionUploadUrl({ content_type: file.type as AllowedType, size_bytes: file.size }).catch(() => null)
        : await createPrescriptionUploadUrl({ content_type: file.type as AllowedType, size_bytes: file.size }).catch(() => null);
      if (Number(up?.status) === 401 && onUnauthorized) return onUnauthorized();
      if (!up || up.status !== 200) return setError(up ? apiMessage(up, t("rx.form.prepareFailed")) : t("rx.form.prepareFailed"));
      const put = await fetch(up.data.upload_url, {
        method: "PUT", body: file, headers: { "Content-Type": file.type },
      }).catch(() => null);
      if (!put?.ok) return setError(t("rx.form.uploadFailed"));
      r2Key = up.data.r2_key;
    }

    // Invitado: los valores viven solo en el estado del checkout (nunca en sessionStorage).
    if (onGuestReady) return onGuestReady(toInput(v, r2Key));

    // 3) Registrar la receta en la cuenta.
    const res = await createPrescription(toInput(v, r2Key));
    if (Number(res.status) === 401 && onUnauthorized) return onUnauthorized();
    if (res.status !== 201) return setError(apiMessage(res, t("rx.form.saveFailed")));
    await queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() });
    reset();
    setFile(null);
    setDone(true);
    onCreated?.(res.data.id);
  }, (_, e) => {
    // Con campos inválidos, el aviso general de un envío anterior ya no aplica: cada campo dice qué corregir.
    setError(null);
    setDone(false);
    revealFirstInvalid(e?.target);
  });

  const e = errors as Record<string, { message?: string } | undefined>;
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-6">
      {!fixedKind && (
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-kind`} className="text-xs">{t("rx.form.kind")}</Label>
          <select id={`${idPrefix}-kind`} className="h-11 w-full max-w-xs rounded-lg border bg-card px-3 text-sm" {...register("kind")}>
            <option value="contact_lens">{t("common.contactLenses")}</option>
            <option value="glasses">{t("common.frames")}</option>
          </select>
        </div>
      )}
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-file`}>{t("rx.form.file")}</Label>
        {/* El botón nativo de archivo sale en el idioma del navegador ("Choose File"): el input queda accesible pero oculto,
            y una etiqueta con aspecto de botón lo abre en español. */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
          <input id={`${idPrefix}-file`} type="file" className="sr-only" accept={ALLOWED_TYPES.join(",")}
            aria-describedby={`${idPrefix}-file-name ${idPrefix}-file-help`} onChange={(ev) => pick(ev.target.files?.[0] ?? null)} />
          <label htmlFor={`${idPrefix}-file`} className={buttonVariants({ variant: "outline", size: "lg", className: "cursor-pointer px-4" })}>
            {t("rx.form.chooseFile")}
          </label>
          <span id={`${idPrefix}-file-name`} className="min-w-0 truncate text-sm text-muted-foreground">{file?.name ?? t("rx.form.noFile")}</span>
        </div>
        <p id={`${idPrefix}-file-help`} className="text-xs text-muted-foreground">{t("rx.form.fileHelp")}</p>
        {fileError && <p role="alert" className="text-xs text-destructive">{fileError}</p>}
      </div>
      {(["od", "os"] as const).map((eye) => (
        <fieldset key={eye} className="space-y-3 rounded-lg border p-4">
          <legend className="px-1 text-sm font-medium">
            {eye === "od" ? t("rx.form.rightEye") : t("rx.form.leftEye")}
          </legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Input2 idPrefix={idPrefix} label={t("rx.form.sphere")} help={t("rx.help.sphere")} name={`${eye}_sphere`} errors={e} register={register} placeholder={t("rx.form.spherePlaceholder")} />
            <Input2 idPrefix={idPrefix} label={t("rx.form.cylinder")} help={t("rx.help.cylinder")} name={`${eye}_cylinder`} errors={e} register={register} />
            <Input2 idPrefix={idPrefix} label={t("rx.form.axis")} help={t("rx.help.axis")} name={`${eye}_axis`} errors={e} register={register} />
            <Input2 idPrefix={idPrefix} label={t("rx.form.addition")} help={t("rx.help.addition")} name={`${eye}_addition`} errors={e} register={register} />
          </div>
        </fieldset>
      ))}
      {kind === "glasses" && (
        <div className="max-w-xs">
          <Input2 idPrefix={idPrefix} label={requireGraduation ? t("rx.form.pdRequired") : t("rx.form.pd")} name="pd_mm"
            placeholder={t("rx.form.pdPlaceholder")} errors={e} register={register} />
          <p className="mt-1 text-xs text-muted-foreground">{requireGraduation ? t("rx.form.pdRequiredHint") : t("rx.form.pdHint")}</p>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Input2 idPrefix={idPrefix} label={t("rx.form.issuedAt")} name="issued_at" type="date" errors={e} register={register} />
        <Input2 idPrefix={idPrefix} label={t("rx.form.expiresAt")} name="expires_at" type="date" errors={e} register={register} />
        <Input2 idPrefix={idPrefix} label={t("rx.form.doctor")} name="doctor_name" errors={e} register={register} />
        <Input2 idPrefix={idPrefix} label={t("rx.form.license")} name="doctor_license" errors={e} register={register} />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {done && <p role="status" className="text-sm">{t("rx.form.sent")}</p>}
      <Button type="submit" disabled={!hydrated || isSubmitting}>
        {isSubmitting ? t("rx.form.sending") : onGuestReady ? t("rx.form.useIt") : t("rx.form.submit")}
      </Button>
    </form>
  );
}
