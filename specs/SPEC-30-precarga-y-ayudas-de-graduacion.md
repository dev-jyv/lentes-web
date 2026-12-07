# SPEC 30 — Precarga y ayudas de la graduación al comprar

> **Status:** Implemented — lentes-web#38
> **Depends on:** SPEC 13, SPEC 17, SPEC 29
> **Date:** 2026-12-05
> **Objective:** Ayudar a elegir la graduación en la ficha de lentes de contacto y en el configurador de micas, precargándola desde la receta guardada del cliente y explicando cada campo con un tooltip.

## Context

Con SPEC 29 la receta deja de ser obligatoria: lo que se surte es la graduación que el cliente elige en la tienda. Eso pone el peso en dos lugares:

- **Ficha de lentes de contacto (SPEC 13):** `components/tienda/rx-selector.tsx` pide, en un bloque por ojo (OD y OI), esfera, cilindro, eje, adición y dominancia según el producto, más curva base, diámetro y cajas. Los campos se llaman "Esfera", "Cilindro", "Eje" y usan "Elegir" como texto de ejemplo, sin explicación.
- **Configurador de micas (SPEC 17):** el paso de receta usa `PrescriptionForm` vacío cada vez.

El responsable pidió (2026-12-05):

- tooltips en los campos de graduación al elegir el lente de contacto, con estos textos: "Poder: Qué tan borroso ves de lejos o de cerca.", "Cilindro: Cuánta deformación tiene tu ojo.", "Eje (Axis): La dirección de esa deformación.";
- que la receta subida sirva para **precargar** esos mismos datos cuando el cliente compre.

## Goals

- El cliente entiende qué es cada campo de graduación sin salir de la ficha.
- Un cliente con sesión y receta guardada no vuelve a escribir su graduación: la ficha de lentes de contacto y el configurador de micas la precargan, y la puede cambiar.

## Non-goals

- Leer valores automáticamente de la foto de la receta (OCR); solo se precarga desde recetas que tienen valores.
- Precargar para invitados (no tienen recetas guardadas).
- Cambiar qué valores ofrece cada producto (siguen saliendo del catálogo).
- Hacer obligatoria la receta (SPEC 29).

## Dependencies

- **SPEC 13:** ficha de lentes de contacto con `RxSelector`.
- **SPEC 17:** configurador de micas con `PrescriptionForm`.
- **SPEC 29:** receta opcional; recetas con valores sin foto.
- **lentes-api:** sin cambios. Usa `GET /v1/me/prescriptions` existente.

## Functional requirements

**Ayudas de cada campo**

1. En el selector de la ficha, los campos se llaman "Poder (esfera)", "Cilindro" y "Eje (Axis)"; el texto de ejemplo de cada lista es "Elige".
2. Junto a cada uno hay un botón "i" que muestra un tooltip con el texto exacto:
   - Poder (esfera): "Poder: Qué tan borroso ves de lejos o de cerca."
   - Cilindro: "Cilindro: Cuánta deformación tiene tu ojo."
   - Eje (Axis): "Eje (Axis): La dirección de esa deformación."
3. Adición, dominancia, curva base y diámetro tienen también su tooltip, con estos textos (aprobados el 2026-12-05):
   - Adición: "Adición: El aumento extra para ver de cerca (lentes multifocales)."
   - Dominancia: "Dominancia (D o N): Qué ojo usa la graduación de lejos (D) y cuál la de cerca (N)."
   - Curva base: "Curva base (BC): Qué tan curvo es el lente para que se ajuste a tu ojo."
   - Diámetro: "Diámetro (DIA): El tamaño del lente."
4. El tooltip se abre al pasar el cursor, al enfocar el botón con teclado y al tocarlo en celular; se cierra con Escape, al tocar fuera o al quitar el cursor. El botón tiene nombre accesible ("Qué es Poder (esfera)") y el texto queda ligado al campo con `aria-describedby`.
5. Los mismos tooltips y nombres se usan en los campos de graduación del configurador de micas y de `PrescriptionForm`.

**Precarga desde la receta guardada**

6. Con sesión, si el cliente tiene recetas usables (no vencidas ni rechazadas) del tipo que corresponde y con valores, la ficha de lentes de contacto precarga la graduación de la más reciente y muestra "Usamos tu receta de {fecha}" con un selector para elegir otra receta o "No usar receta".
7. Solo se precargan los valores que el producto ofrece. Si un valor de la receta no está disponible para ese producto (por ejemplo una esfera fuera de rango), ese campo queda vacío y se avisa "Tu receta tiene {campo} {valor}, que este producto no maneja".
8. La graduación se precarga por ojo. Si la receta trae la misma graduación en ambos ojos, los dos bloques quedan iguales; no hay un modo de un solo bloque ("Misma graduación en ambos ojos" sigue siendo solo el botón que copia OD a OI, SPEC 13).
9. El configurador de micas precarga `PrescriptionForm` (valores por ojo y DP) desde la receta de armazones usable más reciente, con la misma opción de elegir otra o no usarla.
10. Lo precargado se puede cambiar libremente; lo que se compra es lo que quede elegido al agregar al carrito.

## Interfaces & contracts

N/A en la API: se usa `GET /v1/me/prescriptions` (`useListPrescriptions`) sin cambios.

Web:

- `components/tienda/rx-selector.tsx`: `Field` acepta un tooltip; precarga desde la receta elegida; aviso de valores no disponibles.
- `components/cuenta/prescription-form.tsx`: mismos tooltips; valores iniciales opcionales para precargar.
- `components/tienda/lens-configurator.tsx`: precarga del paso de receta.
- Componente nuevo de tooltip accesible en `components/ui` (base-ui `Tooltip`/`Popover`).
- Textos en `messages/es-MX.json` bajo `rx.help.*` y `rx.prefill.*`.

## Non-functional requirements

- **Privacidad:** los valores precargados se quedan en el cliente; ningún evento de analítica lleva graduación ni dice si se usó una receta (como hoy, `add_to_cart` no lleva valores). La ficha mantiene `ph-no-capture` en el formulario y en sus popups (lentes-web #32).
- **Accesibilidad:** tooltips operables con teclado y lector de pantalla, contraste AA.

## Edge cases

- **Sin sesión o sin recetas con valores:** no hay precarga ni aviso; los tooltips sí.
- **Receta solo con foto (sin valores):** no sirve para precargar; no aparece en el selector de recetas.
- **Producto sin cilindro o sin adición:** esos valores de la receta se ignoran sin aviso (el producto no los pide).
- **Valor de la receta que el producto no ofrece:** campo vacío y aviso del requisito 7.
- **La lista de recetas tarda o falla:** el selector funciona vacío; la precarga llega cuando cargue, solo si el cliente no ha tocado ningún campo.
- **El cliente cambia de receta en el selector después de editar campos:** se reemplazan los valores por los de la receta elegida.

## Acceptance criteria

- [ ] La ficha de lentes de contacto muestra "Poder (esfera)", "Cilindro" y "Eje (Axis)" con "Elige" y un botón "i" con los textos exactos del requisito 2.
- [ ] Los tooltips se abren con cursor, teclado y toque, se cierran con Escape, y pasan el escaneo de accesibilidad (axe) sin fallas.
- [ ] Con sesión y una receta usable con valores, la ficha precarga su graduación y muestra "Usamos tu receta de …"; elegir "No usar receta" vacía los campos.
- [ ] Un valor de la receta que el producto no ofrece deja el campo vacío y muestra el aviso.
- [ ] El configurador de micas precarga valores y DP desde la receta de armazones más reciente.
- [ ] Sin sesión no hay precarga ni llamada a `GET /v1/me/prescriptions`.
- [ ] E2E (API simulada): precarga por ojo, receta con ambos ojos iguales, valor fuera de rango, y cambio de receta.

## Risks

- **Precargar una receta vieja o de otra persona de la cuenta:** se mitiga con la fecha visible y el selector para cambiarla o no usarla.
