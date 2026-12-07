"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import { Info } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "cn";

// Botón "i" con una explicación corta (SPEC 30). Se abre al pasar el cursor, al enfocarlo con teclado o al tocarlo en
// celular; se cierra con Escape, al tocar fuera, al quitar el cursor o al salir con el teclado. El texto también queda
// en el DOM con `id`, para que el campo lo enlace con `aria-describedby` aunque el globo esté cerrado.
// Es un Tooltip y no un Popover: el Popover administra el foco como un diálogo y, abierto por foco, atrapaba el Tab.
export function InfoTip({ id, label, text, className }: { id: string; label: string; text: string; className?: string }) {
  const [open, setOpen] = useState(false);
  // El Tooltip no abre al tocar (un toque lo cierra): en celular el toque lo alterna a mano.
  const pointer = useRef("");
  return (
    <>
      <span id={id} className="sr-only">{text}</span>
      <Tooltip.Root
        open={open}
        onOpenChange={(next, details) => {
          if (details.reason === "trigger-press" && pointer.current === "touch") return;
          setOpen(next);
        }}
      >
        <Tooltip.Trigger
          delay={100}
          closeDelay={100}
          type="button"
          aria-label={label}
          onPointerDown={(e) => { pointer.current = e.pointerType; }}
          onClick={() => {
            if (pointer.current === "touch") setOpen((o) => !o);
          }}
          className={cn(
            "inline-grid size-6 shrink-0 place-items-center rounded-full border border-blue/40 bg-blue-soft text-blue outline-none hover:bg-blue/15 focus-visible:ring-3 focus-visible:ring-ring/50",
            className,
          )}
        >
          <Info className="size-3.5" aria-hidden="true" />
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Positioner side="top" sideOffset={8} className="z-60">
            {/* Va en un portal, fuera del ph-no-capture del formulario: lleva el suyo, como los popups del selector. */}
            <Tooltip.Popup className="ph-no-capture max-w-64 rounded-xl bg-band px-3 py-2 text-sm text-white shadow-lg outline-none transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0">
              {text}
            </Tooltip.Popup>
          </Tooltip.Positioner>
        </Tooltip.Portal>
      </Tooltip.Root>
    </>
  );
}
