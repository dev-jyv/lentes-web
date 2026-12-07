# SPEC 28 — Receta y estado de revisión en la vista del pedido

> **Status:** Implemented — lentes-api#46, lentes-web#38
> **Depends on:** SPEC 04, SPEC 22, SPEC 25, SPEC 27
> **Date:** 2026-12-05
> **Objective:** Mostrar en la vista del pedido las recetas que lleva, con sus valores por ojo, distancia pupilar y estado de revisión, sin dar acceso al archivo.

## Context

Un pedido puede llevar hasta dos recetas: la de lentes de contacto (`orders.prescription_id`) y la de armazones con micas (`orders.glasses_prescription_id`, SPEC 04). La receta pasa por la revisión de un optometrista: queda `pending`, `approved` o `rejected` con motivo; al aprobar una de armazones se captura la distancia pupilar (`pd_mm`).

Hoy ninguna vista del pedido muestra esa receta. `Order` (contrato de `lentes-api`) no la trae: la vista de `/cuenta/pedidos/[id]` (SPEC 22) y la de `/pedido/[id]` (enlace privado y consulta por folio + correo o teléfono, SPEC 25 y 27) solo enseñan la graduación copiada en cada renglón de lentes de contacto. El cliente no puede saber si su receta ya se aprobó, por qué se rechazó ni qué valores se usan para sus micas, ni con sesión ni sin ella. Para ver una receta hay que entrar a `/cuenta/recetas`, que exige sesión y no existe para invitados.

El responsable decidió (2026-12-05) mostrar los valores de la receta y su estado de revisión, **sin el archivo**: la vista del pedido también se abre con folio + correo o teléfono, y el archivo es el documento médico completo.

Con SPEC 29 la receta deja de ser obligatoria en toda la compra: un pedido puede no llevar receta, y una receta puede llegar solo con valores o solo con foto. Si el pedido no lleva receta, la vista simplemente no muestra el bloque.

## Goals

- La vista del pedido, en sus dos rutas (`/cuenta/pedidos/[id]` y `/pedido/[id]`), muestra cada receta del pedido con su tipo, estado de revisión, motivo si se rechazó, valores por ojo y distancia pupilar.
- El cliente sabe qué falta cuando la receta no está aprobada (pendiente o rechazada) sin tener que escribir a soporte.
- El archivo de la receta nunca se expone por estas rutas.

## Non-goals

- Ver o descargar el archivo de la receta. Sigue disponible solo en `/cuenta/recetas` con sesión.
- Enviar, completar o reemplazar la receta desde la vista del pedido.
- Avisar que "falta" la receta: con SPEC 29 la receta no es obligatoria.
- Que el optometrista capture los valores de las recetas de invitado subidas solo como archivo. `PrescriptionReview` sigue capturando solo estado, motivo y distancia pupilar.
- Cambiar `GET /v1/me/prescriptions`, la revisión del admin, ni la lista de pedidos (`OrderSummary`).
- Ocultar la graduación que ya muestran los renglones de lentes de contacto.

## Dependencies

- **SPEC 04:** pedido con micas graduadas y `glasses_prescription_id`; distancia pupilar al aprobar.
- **SPEC 22:** vista del pedido con sesión (`OrderView`, `GET /v1/me/orders/{id}`).
- **SPEC 25 y SPEC 27:** vista del pedido con token (`GET /v1/guest/orders/{id}` con `X-Order-Token`), a la que se llega por el enlace privado o por la consulta de folio + correo o teléfono.
- **lentes-api:** cambio de contrato en `api/openapi.yaml` y en la consulta del pedido. Se implementa y despliega antes que la web.

## Functional requirements

1. `Order` agrega `prescriptions`: la lista de recetas del pedido, en orden fijo (primero lentes de contacto, luego armazones). Vacía si el pedido no lleva receta.
2. Cada receta trae su tipo (`contact_lens` o `glasses`), estado (`pending`, `approved`, `rejected`), motivo de rechazo, valores por ojo (esfera, cilindro, eje, adición), distancia pupilar, nombre del médico, fecha de emisión, fecha de vencimiento y si trae archivo (`has_file`), sin el archivo.
3. Los valores reflejan la receta **actual**, no una copia del momento de la compra: si el optometrista la aprueba después, la vista muestra el estado nuevo.
4. `GET /v1/me/orders/{id}` y `GET /v1/guest/orders/{id}` devuelven `prescriptions` con las mismas reglas de acceso que ya tienen (dueño de la cuenta, o token válido del pedido). No se agrega ninguna ruta.
5. La respuesta nunca incluye `file_url`, `r2_key`, la cédula del médico ni el id de la receta.
6. La vista del pedido muestra un bloque "Receta" por cada receta, debajo de los renglones, con:
   - el tipo ("Lentes de contacto" o "Armazones");
   - una insignia de estado con texto ("En revisión", "Aprobada", "Rechazada"), nunca solo color;
   - el motivo cuando está rechazada;
   - una tabla OD/OI con esfera, cilindro, eje y adición, mostrando solo las columnas con algún valor;
   - la distancia pupilar si existe;
   - el nombre del médico y las fechas de emisión y vencimiento, si existen.
7. Si la receta no tiene valores (subida solo como foto), el bloque muestra el estado y el texto "Recibimos tu receta en foto; el optometrista la revisa con la imagen", sin tabla. Si tiene valores pero no foto, muestra la tabla sin ese texto.
8. El bloque usa el formato óptico de la tienda (signo explícito y dos decimales, clase `.optic`) y queda dentro de `ph-no-capture`.

## Interfaces & contracts

`lentes-api/api/openapi.yaml` (y su copia `openapi/openapi.yaml` vía `pnpm api:sync`):

```yaml
OrderPrescription:
  type: object
  required: [kind, status, reject_reason, pd_mm, doctor_name, issued_at, expires_at, has_file, od, os]
  properties:
    kind: { $ref: "#/components/schemas/PrescriptionKind" }      # contact_lens | glasses
    status: { $ref: "#/components/schemas/RxStatus" }            # pending | approved | rejected
    reject_reason: { type: string, nullable: true }
    pd_mm: { type: number, format: double, nullable: true }
    doctor_name: { type: string, nullable: true }
    issued_at: { type: string, format: date, nullable: true }
    expires_at: { type: string, format: date, nullable: true }
    has_file: { type: boolean, description: "La receta trae foto o archivo (nunca se expone)" }
    od: { $ref: "#/components/schemas/OrderPrescriptionEye" }
    os: { $ref: "#/components/schemas/OrderPrescriptionEye" }

OrderPrescriptionEye:
  type: object
  required: [sphere, cylinder, axis, addition]
  properties:
    sphere: { type: number, format: double, nullable: true }
    cylinder: { type: number, format: double, nullable: true }
    axis: { type: integer, nullable: true }
    addition: { type: string, nullable: true }

Order:
  required: [..., prescriptions]
  properties:
    prescriptions:
      type: array
      maxItems: 2
      items: { $ref: "#/components/schemas/OrderPrescription" }
```

- Rutas afectadas (sin cambios de acceso ni de errores): `GET /v1/me/orders/{id}`, `GET /v1/guest/orders/{id}`. Cualquier otra respuesta que reutilice `Order` incluye el campo con las mismas reglas.
- Web: `OrderView` (`components/cuenta/order-detail.tsx`) renderiza el bloque; textos nuevos en `messages/es-MX.json` bajo `orders.rx.*`.

## Non-functional requirements

- **Privacidad:** el bloque vive dentro de `ph-no-capture` en las dos rutas; ningún evento de PostHog ni de Sentry lleva valores, estado ni motivo de la receta.
- **Rendimiento:** una sola consulta extra por pedido (máximo dos recetas) en la API; sin llamadas extra desde la web.

## Edge cases

- **Pedido sin receta** (solo armazón o lentes sin graduación): `prescriptions` vacía; la vista no muestra el bloque.
- **Pedido con las dos recetas:** dos bloques, lentes de contacto primero.
- **Receta subida solo como foto:** todos los valores `null`, `has_file` verdadero; se muestra estado y el texto del requisito 7.
- **Receta capturada sin foto:** valores presentes, `has_file` falso; se muestra la tabla.
- **Rechazada sin motivo** (dato heredado, antes de que fuera obligatorio): se muestra "Rechazada" sin línea de motivo.
- **Receta de armazones aprobada sin distancia pupilar:** se muestra sin la línea de DP; no es un error.
- **Pedido de invitado ligado después a una cuenta:** la receta es la misma; las dos rutas muestran lo mismo.
- **Token de pedido vencido** (90 días después de la entrega): `GET /v1/guest/orders/{id}` sigue respondiendo 404 como hoy; no se filtra nada de la receta.
- **Receta borrada o desligada:** la API la omite de la lista; nunca responde 500 por una receta faltante.

## Acceptance criteria

- [ ] `api/openapi.yaml` define `OrderPrescription` y `OrderPrescriptionEye`, y `Order.prescriptions` es obligatorio; `make generate` y la web (`pnpm api:sync`) compilan.
- [ ] `GET /v1/me/orders/{id}` y `GET /v1/guest/orders/{id}` devuelven las recetas del pedido (0, 1 o 2) con estado y valores actuales, en orden lentes de contacto → armazones.
- [ ] La respuesta trae `doctor_name` e `issued_at`, y no contiene `file_url`, `r2_key`, `doctor_license` ni el id de la receta (prueba en la API).
- [ ] Un pedido con receta subida solo como foto devuelve la receta con valores `null`, `has_file` verdadero y su estado.
- [ ] La vista del pedido con sesión y la de `/pedido/[id]` muestran el bloque "Receta" con tipo, estado en texto, motivo si se rechazó, tabla OD/OI con solo las columnas con valor, DP, médico y fechas de emisión y vencimiento.
- [ ] Una receta sin valores muestra el estado y el texto del requisito 7, sin tabla; una sin foto muestra la tabla.
- [ ] Un pedido sin receta no muestra el bloque.
- [ ] El bloque está dentro de `ph-no-capture` y ningún evento de analítica incluye datos de la receta.
- [ ] E2E: pedido con receta pendiente, aprobada con DP y rechazada con motivo (API simulada), en `/pedido/[id]` y en `/cuenta/pedidos/[id]`.

## Risks

- **Datos de salud por folio + correo o teléfono:** quien conozca el folio y el correo o teléfono de otra persona ya ve la graduación de los lentes de contacto (riesgo aceptado en SPEC 27). Este spec amplía lo visible a la receta de armazones, la DP, el estado y el motivo de rechazo. El motivo lo escribe el optometrista y podría contener detalles clínicos. El responsable decidió mostrar también el nombre del médico y la fecha de emisión (2026-12-05). Mitigación: sin archivo ni cédula, mismas defensas de la consulta (Turnstile, 5 por hora por IP, 404 genérico).
- **Despliegue desacoplado:** si la web sale antes que la API, `prescriptions` llega ausente. La web debe tratar el campo ausente como lista vacía durante la transición.
