# Plan de pruebas E2E de compras

## Application Overview

Plan funcional de todo lo relacionado con comprar en el storefront (es-MX, MXN, http://localhost:3000, API de produccion): fichas y configurador de micas (SPEC-04/14/17), lentes de contacto con receta por ojo (SPEC-13), carrito (drawer y /carrito), checkout con sesion en acordeon (SPEC-19), checkout de invitado (SPEC-24/25), resultado de pago y /pedido/[id]?t=, recompra (/recompra/[orderId]), favoritos a carrito (SPEC-09) y carruseles (hero, filas de producto, galeria de ficha). Complementa specs/plan-e2e-checkout.md (tests/checkout/checkout.spec.ts, invitado.spec.ts, tests/auth/cart-merge.spec.ts, tests/cuenta/pedidos.spec.ts) y specs/pruebas-visuales-ui-ux.md (K1-K3, X1-X3, H1, P1-P2; revisiones visuales, no duplicadas aqui). REGLAS GLOBALES. (R1) POST /v1/checkout y POST /v1/checkout/guest se interceptan SIEMPRE con page.route (abort o respuesta simulada) antes de pulsar Pagar; nunca se crea un pedido real. (R2) Escenarios 'Anonimo': contexto nuevo sin cookies ni storage (cart_token propio); no tocan el carrito de la cuenta. (R3) Escenarios 'Sesion': usan backupAccount/restoreAccount de tests/support/api.ts (proyectos setup/teardown), limpian el carrito al terminar y nunca borran playwright/.auth/backup.json. No se modifican perfil, direcciones reales, recetas, favoritos ni contrasena; las direcciones de prueba llevan prefijo 'E2E ' y se borran. (R4) Turnstile no se resuelve en navegador automatizado: login por formulario y pago de invitado se planean con la respuesta/token interceptados (el test del login firma por API); si no es posible, se marca como limitacion. (R5) No incluir en los tests datos personales reales (nombres, correos, direcciones, recetas, IDs de pedidos reales); usar datos sinteticos y respuestas simuladas. (R6) Proyectos: 'chromium' escritorio 1440x900 y 'mobile' 390x844; cada escenario indica si corre en ambos. Slugs de producto desde E2E_FRAME_SLUG y E2E_LENS_SLUG. Las reglas de negocio (maximo 12 por linea, tope por existencias, precio = armazon + paquete + tratamiento) vienen de los SPEC y cart-view.tsx; el estado de produccion (paquetes/tratamientos activos) puede variar, por lo que los escenarios que dependen de el se saltan con test.skip y motivo cuando no hay datos. Nota: la exploracion fue por lectura de codigo y specs, sin tocar la sesion de la cuenta real; los textos exactos se confirman al generar los tests.

## Test Scenarios

### 1. Carrito: drawer y pagina /carrito

**Seed:** `tests/seed.spec.ts`

#### 1.1 Carrito vacio anonimo en drawer y pagina

**File:** `tests/compras/carrito/vacio.spec.ts`

**Steps:**
  1. Precondicion: anonimo (R2), sin items. Abrir /carrito y luego abrir el drawer desde el icono de carrito del header.
    - expect: Ambos muestran estado vacio con enlaces a /armazones y /lentes
    - expect: No hay boton Continuar al pago habilitado ni totales
    - expect: El contador del header no muestra numero o muestra 0

#### 1.2 Agregar lente de contacto abre el drawer y actualiza contador

**File:** `tests/compras/carrito/agregar-lente.spec.ts`

**Steps:**
  1. Anonimo. Abrir /lentes/E2E_LENS_SLUG, elegir receta valida y pulsar Agregar al carrito.
    - expect: Se abre el drawer con la linea (nombre, ojo, cajas, graduacion en .optic, precio)
    - expect: El contador del header refleja el numero de lineas/piezas
    - expect: POST /cart/items responde 2xx y se guarda la cookie cart_token

#### 1.3 Cantidad mas/menos y limites

**File:** `tests/compras/carrito/cantidad.spec.ts`

**Steps:**
  1. Anonimo, una linea en carrito. Pulsar repetidamente el boton de aumentar (aria-label cart.increase) hasta el tope; luego disminuir hasta 1.
    - expect: Aumentar se deshabilita al llegar a min(12, existencias disponibles)
    - expect: Disminuir en 1 no baja de 1 (se deshabilita o pide eliminar)
    - expect: Subtotal y total se recalculan en cada cambio y coinciden con cantidad x precio unitario
    - expect: Mientras la peticion esta en curso los botones estan deshabilitados (sin dobles clics)

#### 1.4 Eliminar linea y quedar vacio

**File:** `tests/compras/carrito/eliminar.spec.ts`

**Steps:**
  1. Anonimo, dos lineas. Pulsar Eliminar (aria-label cart.removeItem) en una; luego en la otra.
    - expect: La linea desaparece y los totales se actualizan
    - expect: Al eliminar la ultima aparece el estado vacio
    - expect: Recargar mantiene el estado vacio

#### 1.5 Desglose armazon + micas + tratamiento y total

**File:** `tests/compras/carrito/desglose.spec.ts`

**Steps:**
  1. Anonimo. Agregar E2E_FRAME_SLUG con una necesidad que tenga precio (si existe) y tratamiento, abrir /carrito.
    - expect: La linea muestra armazon, necesidad y tratamiento con su precio extra o Gratis
    - expect: El precio unitario es la suma de las tres partes y el total es unitario x cantidad
    - expect: Subtotal, envio (Gratis o costo) y total del resumen coinciden con el checkout
    - expect: Si no hay paquetes con precio en produccion: test.skip con motivo

#### 1.6 Producto no disponible o sin existencias en carrito

**File:** `tests/compras/carrito/no-disponible.spec.ts`

**Steps:**
  1. Anonimo, linea en carrito. Interceptar GET /cart con page.route devolviendo la linea con purchasable=false y available=0 (respuesta simulada).
    - expect: La linea se marca como no disponible con aviso en espanol
    - expect: El boton Continuar al pago esta deshabilitado o el aviso impide avanzar
    - expect: Se puede eliminar la linea no disponible

#### 1.7 Armazon sobre pedido (plazo de entrega)

**File:** `tests/compras/carrito/sobre-pedido.spec.ts`

**Steps:**
  1. Anonimo. Con linea de armazon (existencias 0 permitido segun FRAME_LEAD_TIME_DAYS) o respuesta simulada, abrir carrito.
    - expect: Se muestra el aviso de sobre pedido/plazo de entrega solo si la API lo indica
    - expect: El texto no promete envio express ni gratis sin base en la API

#### 1.8 Persistencia al recargar y entre pestanas

**File:** `tests/compras/carrito/persistencia.spec.ts`

**Steps:**
  1. Anonimo. Agregar un producto, recargar /carrito, abrir una segunda pestana del mismo contexto en /carrito.
    - expect: El carrito conserva lineas y cantidades tras recargar
    - expect: La segunda pestana muestra el mismo carrito (cart_token en cookie)
    - expect: Borrar la cookie cart_token deja el carrito vacio

#### 1.9 Movil: drawer a pantalla completa y CTA

**File:** `tests/compras/carrito/movil.spec.ts`

**Steps:**
  1. Proyecto mobile (390x844). Agregar producto, abrir drawer y /carrito.
    - expect: Sin scroll horizontal
    - expect: Botones de cantidad y eliminar con area tactil usable (>=40px)
    - expect: Continuar al pago visible y lleva a /checkout

### 2. Compra de lentes de contacto con receta

**Seed:** `tests/seed.spec.ts`

#### 2.1 Receta por ojo con cajas distintas

**File:** `tests/compras/lentes/receta-por-ojo.spec.ts`

**Steps:**
  1. Anonimo. En la ficha del lente elegir valores distintos para ojo derecho e izquierdo y cajas distintas (ej. 2 y 3). Agregar.
    - expect: El carrito crea una linea por ojo con su graduacion y sus cajas
    - expect: El total es la suma de ambas lineas
    - expect: El conteo del header coincide

#### 2.2 Mismo valor en ambos ojos

**File:** `tests/compras/lentes/mismo-valor.spec.ts`

**Steps:**
  1. Anonimo. Activar la opcion de usar el mismo valor en ambos ojos, elegir esfera y cajas, agregar.
    - expect: El ojo izquierdo copia al derecho
    - expect: Se agrega con eye=both o dos lineas segun el contrato, y el carrito lo muestra como Ambos ojos o dos lineas
    - expect: Cambiar el valor del primer ojo actualiza el segundo antes de agregar

#### 2.3 Validacion de receta invalida (negativo)

**File:** `tests/compras/lentes/receta-invalida.spec.ts`

**Steps:**
  1. Anonimo. Intentar agregar sin elegir esfera; con cilindro sin eje; con eje fuera de 1-180; con cajas 0 o 13.
    - expect: Aparece error de validacion asociado al campo y el foco se mueve al primero con error
    - expect: No se envia POST /cart/items
    - expect: No cambia el carrito

#### 2.4 Valores fuera de catalogo o sin existencias

**File:** `tests/compras/lentes/sin-stock.spec.ts`

**Steps:**
  1. Anonimo. Interceptar POST /cart/items con 409 y detail en espanol.
    - expect: Se muestra el detail dentro de una alerta en la ficha
    - expect: El drawer no se abre y el carrito no cambia
    - expect: Se puede corregir y reintentar

#### 2.5 Lentes de contacto en checkout con sesion piden receta

**File:** `tests/compras/lentes/checkout-receta.spec.ts`

**Steps:**
  1. Sesion (R3), carrito con E2E_LENS_SLUG, abrir /checkout. Referencia: escenario 9 de plan-e2e-checkout; aqui ampliar.
    - expect: Hay 3 pasos (Direccion, Receta, Pago) y la receta mas reciente preseleccionada
    - expect: Pagar interceptado envia prescriptions con las recetas por ojo, sin address vacia
    - expect: Cambiar de receta actualiza el cuerpo del POST interceptado

### 3. Compra de armazon: solo armazon y con micas

**Seed:** `tests/seed.spec.ts`

#### 3.1 Armazon solo armazon

**File:** `tests/compras/armazon/solo-armazon.spec.ts`

**Steps:**
  1. Anonimo. Abrir /armazones/E2E_FRAME_SLUG, pulsar Elegir micas, elegir Solo armazon.
    - expect: Se salta tratamiento y receta (SPEC-17 req.21)
    - expect: Resumen al pie muestra armazon con color y total
    - expect: Al agregar se cierra el panel y abre el drawer con linea sin receta

#### 3.2 Configurador paso a paso: necesidad, tratamiento, receta

**File:** `tests/compras/armazon/configurador-pasos.spec.ts`

**Steps:**
  1. Anonimo. Abrir el panel de micas. Elegir una necesidad con tratamientos (si esta activa), luego un tratamiento, luego La elijo al pagar.
    - expect: Barra de avance, boton atras y cerrar funcionan
    - expect: Tarjetas muestran 'desde' para necesidades con tratamientos y Gratis o +$X en tratamientos
    - expect: Resumen suma armazon + necesidad + tratamiento
    - expect: Skip con motivo si produccion solo tiene Solo armazon y Sin graduacion

#### 3.3 Sin graduacion (none) agrega sin receta

**File:** `tests/compras/armazon/sin-graduacion.spec.ts`

**Steps:**
  1. Anonimo. Elegir necesidad Sin graduacion y agregar.
    - expect: Si hay tratamientos aplicables el paso 2 aparece y es obligatorio
    - expect: Linea en carrito muestra necesidad y tratamiento
    - expect: Total = armazon + paquete + tratamiento

#### 3.4 Navegacion atras y cierre del panel conserva o limpia estado

**File:** `tests/compras/armazon/panel-atras-cerrar.spec.ts`

**Steps:**
  1. Anonimo. Avanzar al paso 2, volver al 1, cambiar necesidad, cerrar con X y con Escape, reabrir.
    - expect: Cambiar de necesidad limpia el tratamiento no aplicable
    - expect: Escape cierra y devuelve el foco al boton Elegir micas
    - expect: No se agrega nada al carrito al cerrar

#### 3.5 Movil: panel a pantalla completa

**File:** `tests/compras/armazon/panel-movil.spec.ts`

**Steps:**
  1. Proyecto mobile. Abrir panel y recorrer los pasos.
    - expect: El panel ocupa la pantalla completa
    - expect: Boton Agregar al carrito visible sin tapar el resumen
    - expect: Sin scroll horizontal

#### 3.6 Armazon no apto para progresivas oculta esa opcion

**File:** `tests/compras/armazon/no-progresiva.spec.ts`

**Steps:**
  1. Anonimo. Respuesta simulada de GET /products/{slug} con progressive_eligible=false y paquete progressive activo.
    - expect: La tarjeta de Vision progresiva no se muestra
    - expect: Las demas necesidades siguen disponibles

#### 3.7 Venta apagada o armazon agotado (negativo)

**File:** `tests/compras/armazon/venta-apagada.spec.ts`

**Steps:**
  1. Anonimo. Respuesta simulada con lens_packages vacio o variante sin existencias.
    - expect: No aparece Elegir micas habilitado; se ve aviso de no disponible
    - expect: No se puede agregar al carrito

#### 3.8 Subir receta sin sesion lleva al login y regresa a la ficha

**File:** `tests/compras/armazon/subir-receta-sin-sesion.spec.ts`

**Steps:**
  1. Anonimo. Con necesidad que requiere receta (si activa), pulsar Subir mi receta.
    - expect: Se redirige a /login?next=<ficha> sin crear receta
    - expect: safeNext evita redirecciones externas (probar next=https://evil.test)

### 4. Carrito anonimo, fusion al iniciar sesion y favoritos

**Seed:** `tests/seed.spec.ts`

#### 4.1 Carrito anonimo sobrevive a recarga y envia X-Cart-Token

**File:** `tests/compras/anonimo/cart-token.spec.ts`

**Steps:**
  1. Anonimo. Agregar un item, observar las peticiones a /cart.
    - expect: Las peticiones llevan X-Cart-Token
    - expect: No llevan Authorization
    - expect: El token proviene de cart_token en la respuesta

#### 4.2 Fusion del carrito anonimo al iniciar sesion (ampliacion de cart-merge)

**File:** `tests/compras/anonimo/fusion.spec.ts`

**Steps:**
  1. Sesion con backupAccount (R3) y carrito de cuenta vacio. Contexto sin sesion: agregar E2E_LENS_SLUG; iniciar sesion por API (token firmado, sin Turnstile, R4); ir a /carrito. Referencia: tests/auth/cart-merge.spec.ts.
    - expect: Las lineas anonimas aparecen en el carrito de la cuenta
    - expect: El mismo producto/ojo/receta suma cantidades sin duplicar la linea (llave unica)
    - expect: restoreAccount deja el carrito original

#### 4.3 Continuar al pago sin sesion no redirige a login

**File:** `tests/compras/anonimo/continuar-al-pago.spec.ts`

**Steps:**
  1. Anonimo con un item. Pulsar Continuar al pago en el drawer.
    - expect: URL /checkout (no /login)
    - expect: Se muestra la tarjeta Continuar como invitado (accion principal) e Iniciar sesion

#### 4.4 Favoritos a ficha a carrito (anonimo)

**File:** `tests/compras/anonimo/favoritos-a-carrito.spec.ts`

**Steps:**
  1. Anonimo. Marcar un producto como favorito (segun SPEC-09, sin sesion puede pedir login). Abrir /cuenta/favoritos o la lista.
    - expect: Sin sesion el corazon lleva a login o muestra aviso, sin crear favoritos en la cuenta real
    - expect: Si el flujo exige sesion, el escenario se marca como limitacion: no se tocan los favoritos de la cuenta de prueba
    - expect: Desde un favorito se llega a la ficha y se puede agregar al carrito

### 5. Checkout con sesion: ampliaciones

**Seed:** `tests/seed.spec.ts`

#### 5.1 Carrito mixto lente + armazon

**File:** `tests/compras/checkout/mixto.spec.ts`

**Steps:**
  1. Sesion con respaldo (R3). Carrito con E2E_FRAME_SLUG y E2E_LENS_SLUG. Abrir /checkout; POST /v1/checkout interceptado (R1).
    - expect: Resumen lista ambos con subtotal correcto
    - expect: Paso Receta exigido solo por el lente
    - expect: El cuerpo del POST incluye address_id y la receta del lente

#### 5.2 Error 409 sin existencias al pagar

**File:** `tests/compras/checkout/sin-stock.spec.ts`

**Steps:**
  1. Sesion. POST /v1/checkout simulado con 409 y detail sobre existencias.
    - expect: Alerta con el detail, boton Pagar reactivado
    - expect: No hay redireccion a Mercado Pago
    - expect: El carrito no se vacia

#### 5.3 Errores 400, 422, 500 y red caida al pagar (negativo)

**File:** `tests/compras/checkout/errores-api.spec.ts`

**Steps:**
  1. Sesion. Simular 400 con problem+json, 502 de Mercado Pago, 500 y route.abort('failed').
    - expect: Cada caso muestra mensaje comprensible en espanol sin crashear la pagina
    - expect: El boton queda disponible para reintentar
    - expect: Con 502 se puede reintentar y la segunda respuesta simulada 201 redirige

#### 5.4 Resumen colapsable en movil con desglose de micas

**File:** `tests/compras/checkout/resumen-movil.spec.ts`

**Steps:**
  1. Proyecto mobile. Sesion con armazon y tratamiento (si hay). Abrir /checkout y tocar Ver resumen.
    - expect: El total esta visible con el resumen cerrado
    - expect: Abierto muestra armazon, necesidad, tratamiento, envio y total
    - expect: Sin scroll horizontal

#### 5.5 Carrito que queda vacio durante el checkout

**File:** `tests/compras/checkout/carrito-vaciado.spec.ts`

**Steps:**
  1. Sesion con item. Abrir /checkout, vaciar el carrito por API en otra llamada y recargar.
    - expect: Estado vacio con enlaces a /armazones y /lentes
    - expect: Pagar no esta disponible

#### 5.6 Checkout con direccion sin CP valido (negativo)

**File:** `tests/compras/checkout/cp-invalido.spec.ts`

**Steps:**
  1. Sesion. En el formulario de nueva direccion 'E2E ...' escribir CP de 4 digitos y uno inexistente.
    - expect: Error 5 digitos y mensaje de CP no encontrado sin bloquear escritura manual segun SPEC-23
    - expect: Direccion E2E borrada al final (R3)

### 6. Checkout como invitado (SPEC-24/25)

**Seed:** `tests/seed.spec.ts`

#### 6.1 Tarjeta inicial: invitado o iniciar sesion

**File:** `tests/compras/invitado/entrada.spec.ts`

**Steps:**
  1. Anonimo con item. Abrir /checkout.
    - expect: Tarjeta con Continuar como invitado (primaria) e Iniciar sesion (secundaria, LoginForm en linea)
    - expect: Pulsar invitado abre el paso Identificacion
    - expect: El carrito no se pierde con ninguna opcion

#### 6.2 Identificacion valida y resumen con Cambiar

**File:** `tests/compras/invitado/identificacion.spec.ts`

**Steps:**
  1. Anonimo. Llenar correo sintetico (@example.test), nombre, apellidos y telefono de 10 digitos; Continuar al envio.
    - expect: Campos con autocomplete email, given-name, family-name, tel-national y inputMode numerico
    - expect: Paso completado se resume en dos lineas con Cambiar
    - expect: Cambiar reabre el paso con valores conservados

#### 6.3 Identificacion invalida (negativo)

**File:** `tests/compras/invitado/identificacion-invalida.spec.ts`

**Steps:**
  1. Anonimo. Enviar vacio; correo sin @; telefono de 9 digitos y con letras.
    - expect: Errores asociados con aria-describedby y foco al primer error
    - expect: No se avanza al paso Envio

#### 6.4 Envio: CP autocompleta y Referencias obligatorias

**File:** `tests/compras/invitado/envio.spec.ts`

**Steps:**
  1. Anonimo. En Envio capturar CP valido (llamada /postal-codes), calle y numero, dejar Referencias vacio y continuar; luego llenar (max 200 caracteres, probar 201).
    - expect: Colonia, municipio y estado se completan por CP
    - expect: Sin Referencias no avanza; 201 caracteres da error
    - expect: Destinatario viene prellenado con el nombre
    - expect: Se muestra costo de envio vigente (Gratis o monto de la API)

#### 6.5 Receta de invitado: subida valida e invalida

**File:** `tests/compras/invitado/receta.spec.ts`

**Steps:**
  1. Anonimo con lente en carrito. En el paso Receta subir un .txt, un archivo demasiado grande y luego una imagen pequena valida; createGuestPrescriptionUploadUrl simulado.
    - expect: Tipo o tamano invalido muestra error y no sube
    - expect: Imagen valida avanza a Pago
    - expect: La receta no se guarda en sessionStorage

#### 6.6 Pagar como invitado con POST guest interceptado

**File:** `tests/compras/invitado/pagar.spec.ts`

**Steps:**
  1. Anonimo, datos completos. Interceptar POST /v1/checkout/guest (201 con init_point simulado, order_id y order_token falsos) y bloquear mercadopago.com; Turnstile simulado (R4) o marcar limitacion.
    - expect: Un solo POST con contacto, direccion y recetas
    - expect: Boton muestra Redirigiendo y queda deshabilitado
    - expect: order_id y token guardados en sessionStorage y navegacion al init_point simulado
    - expect: Nunca se envia a produccion (R1)

#### 6.7 Errores del invitado: 409, 429, captcha, 502

**File:** `tests/compras/invitado/errores.spec.ts`

**Steps:**
  1. Anonimo, datos completos. Simular 409 existencias, 429, 400 captcha y 502.
    - expect: Existencias/receta se muestran en su paso; captcha y 429 en Pago
    - expect: Boton Pagar queda disponible para reintentar

#### 6.8 Borrador en sessionStorage tras recargar

**File:** `tests/compras/invitado/borrador.spec.ts`

**Steps:**
  1. Anonimo. Completar Identificacion y Envio, recargar /checkout; luego abrir en otra pestana nueva.
    - expect: Tras recargar contacto y direccion siguen prellenados (clave guest-checkout)
    - expect: En pestana nueva no hay borrador
    - expect: La receta nunca se persiste

#### 6.9 Correo con cuenta existente muestra sugerencia sin revelar

**File:** `tests/compras/invitado/correo-existente.spec.ts`

**Steps:**
  1. Anonimo. Escribir un correo sintetico cualquiera.
    - expect: Bajo el campo aparece Ya tienes cuenta? Inicia sesion como sugerencia generica
    - expect: No se bloquea el avance

#### 6.10 Movil: checkout de invitado completo

**File:** `tests/compras/invitado/movil.spec.ts`

**Steps:**
  1. Proyecto mobile. Recorrer entrada, identificacion y envio.
    - expect: Teclado correcto (email, tel)
    - expect: Resumen colapsable disponible
    - expect: Sin scroll horizontal

### 7. Resultado de pago y pedido

**Seed:** `tests/seed.spec.ts`

#### 7.1 /checkout/resultado exige sesion y muestra estados

**File:** `tests/compras/resultado/resultado.spec.ts`

**Steps:**
  1. Anonimo abrir /checkout/resultado; luego con sesion abrir con parametros de estado approved, pending y failure y order_id falso (respuesta GET order simulada).
    - expect: Sin sesion redirige a /login?next=...
    - expect: Cada estado muestra su mensaje y enlaces coherentes (ver pedido, volver a la tienda)
    - expect: Pedido inexistente muestra mensaje de no encontrado, sin crash

#### 7.2 Pedido de invitado con token valido pagado

**File:** `tests/compras/resultado/pedido-invitado.spec.ts`

**Steps:**
  1. Anonimo. Simular GET guest order pagado en /pedido/<id falso>?t=<token falso>.
    - expect: Se ve OrderDetail sin datos de receta
    - expect: Aparece Crea tu cuenta para seguir tus pedidos que abre /registro con correo prellenado
    - expect: Pagina con ph-no-capture y robots noindex; el token no sale en el titulo

#### 7.3 Pedido de invitado pendiente y token invalido

**File:** `tests/compras/resultado/pedido-invalido.spec.ts`

**Steps:**
  1. Anonimo. Abrir /pedido/<id>?t=invalido (API real devolvera 404) y /pedido/<id> sin t; simular pedido pendiente.
    - expect: Mensaje No encontramos este pedido con enlace a la tienda
    - expect: Pendiente de pago ofrece volver a /checkout con datos prellenados
    - expect: Sin crash

#### 7.4 Detalle de pedido con sesion muestra desglose (ampliacion de pedidos.spec)

**File:** `tests/compras/resultado/detalle-desglose.spec.ts`

**Steps:**
  1. Sesion. Respuesta simulada de GET /me/orders/{id} con linea de armazon con paquete y tratamiento y linea de lente por ojo.
    - expect: Se muestran necesidad, tratamiento y precios
    - expect: Folio formateado con orderFolio
    - expect: No se muestran datos reales

### 8. Recompra desde un pedido

**Seed:** `tests/seed.spec.ts`

#### 8.1 Recompra exitosa lleva al carrito

**File:** `tests/compras/recompra/exitosa.spec.ts`

**Steps:**
  1. Sesion (R3, con respaldo). Interceptar GET /me/orders/{id} con pedido simulado y POST /orders/{id}/reorder respondiendo 200 con unavailable vacio; abrir /recompra/<id falso>.
    - expect: Lista articulos con precio anterior, ojo, cajas y graduacion
    - expect: Boton Agregar al carrito esta habilitado y al pulsar navega a /carrito
    - expect: El carrito real no se modifica porque reorder esta interceptado

#### 8.2 Recompra con articulos no disponibles

**File:** `tests/compras/recompra/no-disponibles.spec.ts`

**Steps:**
  1. Sesion. Reorder simulado con unavailable (out_of_stock, discontinued, not_reorderable).
    - expect: Alerta con cada motivo en espanol
    - expect: Enlace Ir al carrito presente y boton de agregar oculto
    - expect: No se navega automaticamente

#### 8.3 Pedido inexistente o error de reorder (negativo)

**File:** `tests/compras/recompra/errores.spec.ts`

**Steps:**
  1. Sesion. /recompra/<id inexistente> (404 simulado); luego reorder con 500.
    - expect: 404 muestra mensaje con enlace a /lentes
    - expect: 500 muestra alerta de no se pudo preparar y reactiva el boton

#### 8.4 Recompra sin sesion redirige al login

**File:** `tests/compras/recompra/sin-sesion.spec.ts`

**Steps:**
  1. Anonimo. Abrir /recompra/<id>.
    - expect: Redirige a /login?next=%2Frecompra%2F<id>

### 9. Carruseles

**Seed:** `tests/seed.spec.ts`

#### 9.1 Hero: flechas, puntos y posicion

**File:** `tests/compras/carruseles/hero-navegacion.spec.ts`

**Steps:**
  1. Anonimo, escritorio. Abrir / y usar Siguiente, Anterior y puntos (aria-label carousel.next/previous/goTo).
    - expect: La diapositiva activa cambia y la etiqueta posicion X de N coincide
    - expect: Anterior en la primera salta a la ultima y viceversa (o se detiene segun implementacion)
    - expect: Cada slide tiene CTA con href valido (isInternalHref)

#### 9.2 Hero: autoplay, pausa, hover y foco

**File:** `tests/compras/carruseles/hero-autoplay.spec.ts`

**Steps:**
  1. Anonimo. Esperar el intervalo de autoplay; pulsar Pausar; hover; foco en un enlace; emular prefers-reduced-motion.
    - expect: Avanza solo cuando no esta en pausa/hover/foco
    - expect: Pausa detiene y Reanudar continua (aria-label cambia)
    - expect: Con reduced-motion no hay autoplay
    - expect: aria-live pasa a polite sin autoplay

#### 9.3 Hero: teclado

**File:** `tests/compras/carruseles/hero-teclado.spec.ts`

**Steps:**
  1. Anonimo. Tabular a flechas, puntos y pausa; activar con Enter y Espacio.
    - expect: Orden de tab logico con foco visible
    - expect: Todos los controles activables con teclado

#### 9.4 Hero movil: deslizar y CTA a compra

**File:** `tests/compras/carruseles/hero-movil.spec.ts`

**Steps:**
  1. Proyecto mobile. Desplazar horizontalmente el carrusel (scroll-snap); pulsar CTA de un slide.
    - expect: Las flechas estan ocultas en movil y el scroll-snap cambia de slide
    - expect: Los puntos se sincronizan con el scroll
    - expect: El CTA lleva a una pagina de catalogo o ficha existente (no 404)

#### 9.5 Hero con un solo slide o sin banners

**File:** `tests/compras/carruseles/hero-un-slide.spec.ts`

**Steps:**
  1. Anonimo. Simular respuesta de banners con 1 slide y con 0.
    - expect: Con 1 slide no hay flechas, puntos ni autoplay
    - expect: Con 0 la home sigue renderizando sin error

#### 9.6 Filas de producto de la home y recompra del home a compra

**File:** `tests/compras/carruseles/filas-producto.spec.ts`

**Steps:**
  1. Anonimo, escritorio y movil. En / recorrer filas de productos (desplazar o flechas si existen) y pulsar una tarjeta.
    - expect: La tarjeta lleva a productHref (/lentes/slug o /armazones/slug) con precio coherente
    - expect: No hay tarjetas rotas ni imagenes sin alt
    - expect: En movil la fila se desplaza horizontalmente sin desbordar la pagina

#### 9.7 Galeria de la ficha: miniaturas

**File:** `tests/compras/carruseles/galeria-ficha.spec.ts`

**Steps:**
  1. Anonimo. Abrir /armazones/E2E_FRAME_SLUG y /lentes/E2E_LENS_SLUG; pulsar miniaturas y cambiar de color si hay variantes.
    - expect: La imagen principal cambia con la miniatura seleccionada
    - expect: Cambiar color actualiza imagen y precio
    - expect: Con una sola imagen no hay miniaturas
    - expect: Desde la galeria el boton de compra sigue accesible

#### 9.8 Carrusel hasta el carrito (flujo completo)

**File:** `tests/compras/carruseles/del-carrusel-al-carrito.spec.ts`

**Steps:**
  1. Anonimo. Desde el CTA del hero ir al catalogo, abrir una ficha y agregar al carrito; abrir /checkout con POST interceptado (R1).
    - expect: El flujo completo funciona sin errores de consola criticos
    - expect: El carrito contiene el producto agregado

### 10. Bordes y errores transversales

**Seed:** `tests/seed.spec.ts`

#### 10.1 API caida al cargar carrito (negativo)

**File:** `tests/compras/bordes/api-caida.spec.ts`

**Steps:**
  1. Anonimo. Abortar GET /cart y POST /cart/items con route.abort.
    - expect: El drawer y /carrito muestran error o reintento sin pagina en blanco
    - expect: La ficha muestra aviso al fallar el agregar

#### 10.2 Respuesta 4xx del carrito muestra detail

**File:** `tests/compras/bordes/carrito-4xx.spec.ts`

**Steps:**
  1. Anonimo. Simular 400 y 409 problem+json en PATCH de cantidad.
    - expect: Se muestra el detail en espanol
    - expect: La cantidad vuelve al valor previo

#### 10.3 Cantidad fuera de rango por URL o API

**File:** `tests/compras/bordes/cantidad-fuera-rango.spec.ts`

**Steps:**
  1. Anonimo. Agregar lente con cajas 0, 13 y negativo via UI o por peticion simulada.
    - expect: La UI no permite valores fuera de 1-12 ni mayores a existencias
    - expect: Respuesta 400 se muestra como error, no como exito

#### 10.4 Doble clic en Agregar y en Pagar

**File:** `tests/compras/bordes/doble-clic.spec.ts`

**Steps:**
  1. Anonimo. Doble clic rapido en Agregar al carrito; luego en Pagar con POST interceptado.
    - expect: Solo se envia una peticion de agregar y un POST de pago
    - expect: El boton muestra estado ocupado

#### 10.5 Rutas protegidas y productos inexistentes

**File:** `tests/compras/bordes/rutas.spec.ts`

**Steps:**
  1. Anonimo. Abrir /lentes/slug-inexistente, /armazones/slug-inexistente, /lentes/<slug de armazon> y /carrito.
    - expect: Inexistente muestra pagina 404
    - expect: Slug de armazon bajo /lentes redirige 308 a /armazones/slug
    - expect: /carrito es publica y funciona sin sesion

#### 10.6 Precios y formato MXN consistentes

**File:** `tests/compras/bordes/formato-precios.spec.ts`

**Steps:**
  1. Anonimo. Comparar precio en ficha, drawer, /carrito y resumen de /checkout para el mismo producto.
    - expect: Todos usan formatMxn (es-MX, MXN) y coinciden
    - expect: Ningun texto promete envio gratis, descuentos o entrega express sin respaldo de la API
