# SPEC 27 — Consulta de pedidos sin sesión

> **Status:** Implemented — lentes-web 9193ec3, lentes-api 26b270c
> **Depends on:** SPEC 22, SPEC 24, SPEC 25
> **Date:** 2026-12-02
> **Objective:** Permitir que cualquier persona abra su pedido, sea de invitado o de una cuenta, con el folio y el correo o el teléfono de la compra, sin iniciar sesión.

## Context

Hoy hay dos formas de ver un pedido. Con sesión está `/cuenta/pedidos` (SPEC 22). Sin sesión solo sirve el enlace privado `/pedido/[id]?t=…` que llega en el correo de la compra de invitado (SPEC 24 y 25). Quien perdió ese correo, compró desde otro dispositivo o no recuerda su contraseña no tiene cómo consultar el estado o la guía de envío. Tampoco puede hacerlo quien compró con cuenta y no quiere iniciar sesión.

El responsable pidió una sección para consultar un pedido, con o sin cuenta, con el número de pedido más el correo o el teléfono. Decisiones ya tomadas el 2026-12-02:

- Al coincidir los datos se abre el pedido completo en `/pedido/[id]?t=…`, la misma vista del enlace del correo.
- Se protege con Turnstile, un límite de intentos y un mensaje genérico cuando no coincide.
- Los pedidos hechos con cuenta reciben el mismo trato que los de invitado.

## Goals

- Una persona sin sesión que escribe el folio y el correo o el teléfono de su pedido llega a `/pedido/[id]?t=…` y ve el pedido.
- Esto funciona igual para pedidos de invitado y para pedidos de una cuenta.
- Con datos que no coinciden, la respuesta no deja saber si el folio existe ni a quién pertenece.
- Una IP no puede hacer más de 5 consultas por hora, y cada consulta exige un token de Turnstile válido.

## Non-goals

- Enviar el enlace por correo o SMS en lugar de abrir el pedido.
- Verificar el teléfono con un código (OTP).
- Listar todos los pedidos de un correo o teléfono: la consulta abre un solo pedido.
- Mandar a `/cuenta/pedidos/[id]` a quien tiene sesión: la página de consulta se comporta igual con o sin sesión.
- Cambiar `/cuenta/pedidos` o la vista del pedido (`OrderView`, `OrderDetail`).
- Acciones sobre el pedido desde la consulta: cancelar, cambiar la dirección o repetir la compra.

## Dependencies

- SPEC 22: `OrderView` y `OrderDetail`, que ya pinta `GuestOrder` en `/pedido/[id]`.
- SPEC 24: `OrderTokens` (HMAC del id con `ORDER_TOKEN_SECRET`), `GuestLinkTTL` (90 días después de entregado) y `GET /v1/guest/orders/{id}` con `X-Order-Token`.
- SPEC 25: la página `/pedido/[id]?t=…`, el componente `Turnstile` y `useTurnstile` de la tienda.
- `lentes-api`: el verificador de Turnstile (`captcha.Verify`) y el limitador por IP `newIPLimiter` de `internal/http/api_guest.go`.
- El origen de la tienda ya permite `X-Order-Token` en CORS (lentes-api PR #30, en producción desde el 2026-12-02).

## Functional requirements

1. La tienda tiene la página `/pedido` (sin id) con el título "Consulta tu pedido", un campo **Folio** y un campo **Correo o teléfono**, Turnstile y el botón "Consultar".
2. El folio acepta `LC-000123`, `lc-000123`, `000123` y `123`. La tienda lo convierte en el número entero antes de enviarlo. Un folio que no lleva a un entero positivo se marca en el campo sin llamar a la API.
3. "Correo o teléfono" decide el tipo por el contenido: con `@` es correo; si no, se toman solo los dígitos y debe quedar un teléfono de 10 dígitos, quitando antes un `52` o `+52` inicial. Si no es ninguno de los dos, se marca en el campo sin llamar a la API.
4. La tienda llama a `POST /v1/orders/lookup` con el número, el correo o el teléfono y el token de Turnstile.
5. La API verifica Turnstile antes de buscar. Un token inválido responde `403` con el mismo formato que el checkout de invitado.
6. La API aplica un límite de 5 consultas por IP por hora, contando las que coinciden y las que no. Pasado el límite responde `429` con `Retry-After`.
7. La API busca el pedido por `number` y lo da por encontrado si coincide alguno de estos datos:
   - correo: `guest_contact->>'email'` o el correo de la cuenta dueña (`user_id`), sin distinguir mayúsculas y sin espacios al inicio o al final;
   - teléfono: `guest_contact->>'phone'` o `shipping_address->>'phone'`, comparando solo los últimos 10 dígitos.
8. Un pedido entregado hace más de `GuestLinkTTL` (90 días) cuenta como no encontrado, igual que su enlace del correo.
9. Si lo encuentra, responde `200` con `order_id` y `order_token` (el mismo `OrderTokens.Token(id)` del correo). La tienda redirige a `/pedido/[order_id]?t=[order_token]`.
10. Si no lo encuentra, responde `404` con el `detail` "No encontramos un pedido con esos datos. Revisa el folio y el correo o teléfono de la compra." y la tienda lo muestra bajo el formulario sin borrar lo escrito.
11. `GET /v1/guest/orders/{id}` acepta cualquier pedido con un token válido, tenga `guest_contact` o `user_id`. Hoy la consulta `GetGuestOrder` exige `guest_contact IS NOT NULL`, y el enlace de un pedido de cuenta daría "No encontramos este pedido".
12. La respuesta de `GET /v1/guest/orders/{id}` agrega `has_account` (`true` si el pedido tiene `user_id`). En `/pedido/[id]`, la tarjeta "Crea tu cuenta para seguir tus pedidos" solo aparece con `has_account: false`. Un pedido de cuenta muestra en su lugar "Inicia sesión para ver todos tus pedidos" con enlace a `/login?next=/cuenta/pedidos`.
13. Se agrega un enlace "Consulta tu pedido" a `/pedido` solo en el pie de página (decisión del responsable, 2026-12-02).
14. La página `/pedido` lleva `ph-no-capture` y `robots: noindex`. A PostHog solo se manda el evento `order_lookup` con `result: found | not_found | rate_limited`, sin folio, correo ni teléfono.

## Interfaces & contracts

API (`lentes-api/api/openapi.yaml`, llega a la tienda con `pnpm api:sync`):

```yaml
/v1/orders/lookup:
  post:
    operationId: lookupOrder
    summary: Busca un pedido por folio y correo o teléfono, sin sesión
    security:
      - {}
    requestBody:
      required: true
      content:
        application/json:
          schema:
            type: object
            required: [number, captcha_token]
            properties:
              number: { type: integer, format: int64, minimum: 1 }
              email: { type: string, format: email, maxLength: 254, nullable: true }
              phone: { type: string, pattern: "^[0-9]{10}$", nullable: true }
              captcha_token: { type: string, maxLength: 2048 }
    responses:
      "200":
        content:
          application/json:
            schema:
              type: object
              required: [order_id, order_token]
              properties:
                order_id: { type: string, format: uuid }
                order_token: { type: string }
      "400": { description: "Sin correo ni teléfono, o con los dos" }
      "403": { description: "CAPTCHA inválido" }
      "404": { description: "No coincide (mensaje genérico)" }
      "429": { description: "Límite de consultas por IP" }
      "503": { description: "Sin TURNSTILE_SECRET_KEY u ORDER_TOKEN_SECRET" }
```

- Exactamente uno de `email` o `phone` va en la petición; si no, `400`.
- Los errores son `application/problem+json` con `detail` en español, como el resto de la API.
- Consulta nueva `LookupOrder` en `db/queries/orders.sql`, por `number` y con un `LEFT JOIN` al correo de la cuenta.
- `GetGuestOrder` deja de filtrar por `guest_contact IS NOT NULL`.
- La respuesta de `GET /v1/guest/orders/{id}` agrega `has_account: boolean` (requerido). Es un campo nuevo, así que no rompe a la tienda actual.
- No hay migraciones nuevas: `orders.number` ya es `UNIQUE` y por eso ya tiene índice.

Tienda:

- Ruta `app/(tienda)/pedido/page.tsx` con el componente cliente `components/tienda/order-lookup.tsx`.
- Textos nuevos en `messages/es-MX.json` bajo `orderLookup.*`.
- Enlace en `components/tienda/site-footer.tsx`.

## Non-functional requirements

- Un folio que existe con un dato que no coincide y un folio que no existe responden con el mismo código, el mismo cuerpo y sin una diferencia de tiempo medible a propósito (no se corta antes de la comparación de correo o teléfono).
- La API no escribe en logs ni en Sentry el correo, el teléfono ni el token del pedido; solo el folio y el resultado.
- El formulario es accesible: etiquetas visibles, errores ligados con `aria-describedby`, foco al primer campo con error y objetivos táctiles de al menos 44 px.

## Edge cases

- Folio vacío o "Correo o teléfono" vacío: error en el campo, sin llamada a la API.
- Folio con letras distintas de `LC-`, como `AB-12`: error en el campo.
- Teléfono con espacios, guiones o `+52`: se limpia y se compara por los últimos 10 dígitos.
- Correo con mayúsculas o espacios alrededor: se compara sin distinguirlos.
- Pedido de invitado ya ligado a una cuenta (`LinkGuestOrders`): coincide tanto con el correo del invitado como con el de la cuenta.
- Pedido pendiente de pago, pagado, enviado o cancelado: se abre igual; la vista ya pinta cada estado.
- Pedido entregado hace más de 90 días: `404` genérico.
- Turnstile caído o sin token: la tienda no deja enviar y muestra "Completa la verificación."; la API responde `403` si llega sin token.
- Doble clic en "Consultar": el botón queda deshabilitado mientras hay una consulta en curso.
- Red caída o `5xx`: "No pudimos consultar tu pedido. Intenta de nuevo." y el botón se reactiva.
- `429`: "Hiciste demasiadas consultas. Intenta de nuevo en una hora."; cuenta para el límite aunque el folio sea correcto.
- `503` porque faltan secretos: "La consulta de pedidos no está disponible por ahora."
- Persona con sesión que consulta un pedido de otra cuenta con su folio y su correo: se abre, igual que sin sesión. Quien tiene el folio y el correo de la compra ya tiene acceso al pedido.

## Acceptance criteria

- [ ] Dado un pedido de invitado, cuando se consulta en `/pedido` con su folio y su correo, entonces la tienda abre `/pedido/[id]?t=…` y muestra el pedido.
- [ ] Dado un pedido de invitado, cuando se consulta con su folio y el teléfono escrito como `+52 55 1234 5678`, entonces se abre el pedido.
- [ ] Dado un pedido de una cuenta, cuando se consulta sin sesión con su folio y el correo de la cuenta, entonces se abre el pedido y aparece "Inicia sesión para ver todos tus pedidos" en lugar de "Crea tu cuenta".
- [ ] Dado un pedido de una cuenta, cuando se abre su enlace `/pedido/[id]?t=…`, entonces la API responde `200` (antes respondía `404`).
- [ ] Dado un folio existente con un correo que no es el suyo, cuando se consulta, entonces la API responde `404` con el mismo cuerpo que un folio inexistente.
- [ ] Dado un pedido entregado hace más de 90 días, cuando se consulta con datos correctos, entonces la API responde `404`.
- [ ] Dadas 5 consultas desde la misma IP en una hora, cuando llega la número 6, entonces la API responde `429` con `Retry-After` y la tienda muestra el aviso.
- [ ] Dada una petición sin token de Turnstile o con uno inválido, entonces la API responde `403` sin buscar el pedido.
- [ ] Dada una petición con correo y teléfono a la vez, o sin ninguno, entonces la API responde `400`.
- [ ] Dado `LC-000123`, `000123` o `123` en el folio, cuando se envía, entonces la API recibe `number: 123`.
- [ ] Dado un folio o un contacto inválido, cuando se pulsa "Consultar", entonces se marca el campo con su error, recibe el foco y no sale ninguna petición.
- [ ] Dada una red caída al consultar, entonces aparece "No pudimos consultar tu pedido. Intenta de nuevo." y el botón se reactiva.
- [ ] El pie de página enlaza a `/pedido`.
- [ ] `/pedido` tiene `robots: noindex` y `ph-no-capture`, y el evento `order_lookup` no lleva folio, correo ni teléfono.
- [ ] Hay tests de servicio y HTTP en `lentes-api` para coincidencia por correo, por teléfono, pedido de cuenta, no coincidencia, enlace vencido, `400`, `403` y `429`.
- [ ] Hay un E2E en `lentes-web` que simula la API para los casos encontrado, no encontrado, `429` y red caída, y uno contra la API real con un folio inexistente que espera el `404` genérico.

## Risks

- **Adivinar pedidos:** los folios son consecutivos y un teléfono puede conocerse por otra vía, así que alguien que conoce el teléfono de una persona podría probar folios hasta dar con uno y ver su dirección y artículos. Lo limitan Turnstile y las 5 consultas por IP por hora, pero no lo eliminan; una red de IPs puede repartir intentos. Si aparece abuso, el siguiente paso es enviar el enlace por correo en lugar de abrirlo (hoy fuera de alcance).
- **Pedidos de cuenta por enlace:** desde este cambio, quien tiene el enlace de un pedido de cuenta lo ve sin iniciar sesión. Rotar `ORDER_TOKEN_SECRET` invalida todos los enlaces, de invitado y de cuenta.
- **Datos de salud:** la vista del pedido muestra la graduación de cada renglón de lentes de contacto (esfera, cilindro, eje, adición y dominancia), igual que hoy con el enlace del correo. Con la consulta, quien conozca el folio y el correo o teléfono de otra persona puede verla, también en pedidos de cuenta. El responsable decidió mantenerla visible (2026-12-02); si se quiere ocultar, es un spec nuevo que cambia `GET /v1/guest/orders/{id}`.
