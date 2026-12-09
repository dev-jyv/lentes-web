# SPEC 29 — Receta opcional en toda la compra

> **Status:** Implemented — lentes-api#46, lentes-web#38
> **Depends on:** SPEC 04, SPEC 17, SPEC 19, SPEC 24, SPEC 25
> **Date:** 2026-12-05
> **Objective:** Quitar la receta como requisito para comprar, de modo que la graduación elegida en la tienda sea la que se surte y la receta solo se adjunte si el cliente quiere.

## Context

Hoy la receta es obligatoria:

- **Checkout con sesión (SPEC 19):** el paso "Receta" exige elegir una receta usable de la cuenta; sin ella enlaza a `/cuenta/recetas` y saca al cliente del pago.
- **Checkout de invitado (SPEC 25):** exige subir el archivo de la receta (`GuestPrescriptionInput` solo acepta `r2_key`).
- **API:** `checkPrescription` exige una receta del tipo correcto para cada producto cuando `RequirePrescription` está activo; `POST /v1/me/prescriptions` exige valores y archivo; un pedido con micas no pasa a `preparing` sin receta de armazones aprobada.

El responsable decidió (2026-12-05) que **la receta no es obligatoria**, como en Devlyn:

- En **lentes de contacto**, lo que se surte es la graduación que el cliente elige en la ficha (esfera, cilindro, eje, adición, dominancia, curva base, diámetro), que ya se copia a cada renglón del pedido.
- En **armazones con micas**, lo que se surte es la graduación por ojo y la distancia pupilar que el cliente captura en el configurador (SPEC 17). Hoy esa captura se guarda como receta de armazones; sigue así, pero la foto deja de ser obligatoria.
- La receta guardada sirve para **precargar** esa graduación en la siguiente compra (SPEC 30), no para bloquear la compra.

## Goals

- Nadie queda bloqueado en el pago por no tener la receta: con sesión o como invitado, el pedido se paga con la graduación elegida.
- Quien quiera puede adjuntar su receta (valores, foto o ambos) en el checkout, sin salir de `/checkout`, y queda guardada en su cuenta si tiene sesión.
- La API deja de exigir receta en el checkout y de bloquear la preparación por falta de revisión.

## Non-goals

- Precargar la graduación desde la receta guardada y las ayudas del selector (SPEC 30).
- Leer valores automáticamente de la foto (OCR).
- Cambiar la pantalla de revisión del admin o los avisos por correo de revisión.
- Enviar o reemplazar la receta después de pagar.
- Guardar valores de la receta en `sessionStorage` del invitado (SPEC 25 prohíbe datos de salud ahí).

## Dependencies

- **SPEC 04 y SPEC 17:** compra de armazón con micas y configurador que captura la graduación de armazones.
- **SPEC 19:** checkout en acordeón con el paso "Receta".
- **SPEC 24 y SPEC 25:** compra como invitado (contrato y web).
- **lentes-api:** cambios de contrato y de reglas de checkout y preparación; se despliega antes que la web.

## Functional requirements

**Compra**

1. El checkout (con sesión y de invitado) se paga sin receta. El paso "Receta" pasa a ser opcional y se llama "Receta (opcional)".
2. En lentes de contacto, el paso explica que se surtirá la graduación elegida en la ficha y ofrece adjuntar una receta. Elegir "Continuar sin receta" completa el paso.
3. En armazones con micas, la graduación y la DP capturadas en el configurador son obligatorias, porque sin ellas no se pueden fabricar las micas; la foto de la receta es opcional en el configurador y en el checkout.

**Adjuntar una receta (opcional)**

4. Con sesión, el paso deja elegir una receta de la cuenta o "Agregar una receta nueva", que abre `PrescriptionForm` dentro del paso con el tipo fijo. Al guardarse, queda en la cuenta y seleccionada. El paso ya no enlaza a `/cuenta/recetas`.
5. Como invitado, el paso ofrece el mismo formulario (valores y/o foto); lo capturado viaja en `POST /v1/checkout/guest` y vive solo en el estado del componente.
6. Una receta nueva necesita al menos la foto o los valores obligatorios (esfera de cada ojo). Médico, cédula y fechas son opcionales.

**Reglas de la API**

7. `checkPrescription` deja de exigir receta de lentes de contacto. Para micas exige graduación de armazones con esfera de cada ojo y DP, venga o no con foto.
8. La revisión del optometrista deja de bloquear la preparación: un pedido pasa a `preparing` aunque su receta esté `pending` o no tenga receta. Una receta `rejected` sigue a la vista del cliente (SPEC 28) para que corrija su graduación con soporte.
9. `POST /v1/me/prescriptions` y la receta de invitado aceptan foto sin valores o valores sin foto, con las mismas validaciones de rango cuando hay valores.
10. `RequirePrescription` se elimina, junto con su variable de entorno.

## Interfaces & contracts

`lentes-api/api/openapi.yaml` (copia en `openapi/openapi.yaml` vía `pnpm api:sync`):

```yaml
PrescriptionFields:          # od_sphere, os_sphere, issued_at, expires_at y doctor_name dejan de ser obligatorios
  ...
PrescriptionInput:           # POST /v1/me/prescriptions
  allOf:
    - $ref: "#/components/schemas/PrescriptionFields"
    - type: object
      properties:
        r2_key: { type: string, nullable: true }   # foto opcional; foto o esfera de cada ojo (422 si ninguna)
GuestPrescriptionInput:      # prescription_upload y glasses_prescription_upload en POST /v1/checkout/guest
  allOf:
    - $ref: "#/components/schemas/PrescriptionFields"
    - type: object
      properties:
        r2_key: { type: string, nullable: true }
```

- `POST /v1/checkout`: `prescription_id` y `glasses_prescription_id` siguen opcionales; ya no responde 409 por receta faltante de lentes de contacto. Para micas responde 422 en español si falta la graduación de armazones o la DP.
- `POST /v1/checkout/guest`: `prescription_upload` y `glasses_prescription_upload` opcionales, con el esquema nuevo; misma regla de micas.
- Web: `RxGroup` en `components/tienda/checkout-form.tsx`, paso de receta de `components/tienda/guest-checkout.tsx`, `PrescriptionForm` (foto opcional y modo invitado que sube con la URL de invitado y devuelve los valores) y el paso de receta del configurador (`components/tienda/lens-configurator.tsx`).

## Non-functional requirements

- **Privacidad:** el paso de receta va dentro de `ph-no-capture`; ningún evento de analítica lleva valores; los valores del invitado nunca van a `sessionStorage`.

## Edge cases

- **Carrito solo con lentes de contacto:** el paso es opcional; sin receta, el pedido se crea con la graduación de cada renglón.
- **Carrito con micas y sin graduación capturada** (dato viejo en el carrito): el checkout lo marca y pide volver al configurador; la API responde 422.
- **Cuenta con recetas vencidas o rechazadas:** no aparecen para elegir; se puede agregar una nueva o continuar sin receta.
- **Receta adjunta que no coincide con la graduación elegida:** se surte la graduación elegida; el optometrista puede contactar al cliente (fuera de este spec).
- **Falla la subida de la foto o el guardado:** el formulario muestra el error y conserva lo capturado; el cliente puede continuar sin receta.
- **Invitado recarga en el paso:** pierde lo capturado de la receta, como hoy con la foto.
- **Pedidos anteriores al cambio:** no cambian; los que esperaban aprobación pueden avanzar a `preparing`.

## Acceptance criteria

- [ ] Con sesión y como invitado, un carrito de lentes de contacto se paga eligiendo "Continuar sin receta"; el pedido lleva la graduación de cada renglón.
- [ ] Un carrito con micas exige graduación y DP del configurador (cliente y API, 422), pero no la foto.
- [ ] Con sesión, "Agregar una receta nueva" en el checkout guarda la receta en la cuenta y la selecciona, sin salir de `/checkout`; el paso ya no enlaza a `/cuenta/recetas`.
- [ ] Como invitado, se puede adjuntar una receta con valores, con foto o con ambos, y `POST /v1/checkout/guest` (interceptado) los lleva.
- [ ] Una receta nueva sin foto ni esfera de cada ojo no se puede enviar (cliente y API, 422).
- [ ] La API deja pasar a `preparing` pedidos con receta `pending` o sin receta (prueba en la API); `RequirePrescription` ya no existe.
- [ ] Los valores no aparecen en `sessionStorage` ni en eventos de analítica; el paso está dentro de `ph-no-capture`.

## Risks

- **Regulatorio:** `lentes-api/docs/CHECKOUT.md` ya anotaba que, si la regulación exige aprobar la receta antes de cobrar, habría que volver a bloquear. Este spec asume, por decisión del responsable, que no se exige.
- **Graduación equivocada:** sin revisión obligatoria, un error del cliente al elegir la graduación se surte tal cual. Mitigación: tooltips y precarga desde la receta (SPEC 30), y la revisión sigue disponible cuando hay receta adjunta.
- **Más datos de salud capturados como invitado:** la receta de invitado puede llevar valores, que la consulta por folio + correo o teléfono mostraría (SPEC 27 y 28).
