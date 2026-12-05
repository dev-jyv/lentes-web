# Plan de pruebas responsivas (tabletas y celulares) - Blinka

## Application Overview

Plan E2E del comportamiento responsivo de toda la tienda Blinka (Next.js 16, es-MX, MXN) en celulares y tabletas. Complementa specs/pruebas-visuales-ui-ux.md (escritorio 1440 y celular 390, hallazgos HAL-01..HAL-14); aqui no se repiten sus escenarios, se referencian.

VIEWPORTS (V): V1 320x640 (borde), V2 360x740, V3 390x844, V4 844x390 (celular horizontal, isMobile+hasTouch), V5 768x1024 (tableta vertical), V6 1024x768 (tableta horizontal). Anchos de quiebre a probar ademas: 639/640, 767/768, 1023/1024 (alto 900). Usar isMobile y hasTouch en V1-V5 y V6.

BREAKPOINTS REALES EN EL CODIGO (Tailwind v4: sm 640, md 768, lg 1024, xl 1280):
- lg (1024): header cambia entre hamburguesa (components/tienda/mobile-menu.tsx, lg:hidden) y barra de categorias + mega menu (mega-menu.tsx lg:block); account-link muestra texto/popover (lg) vs hoja; cuenta (account-nav.tsx) pasa de pestanas horizontales con mascara a menu lateral sticky; auth-shell (grid 2 columnas con panel de beneficios); cart-view, checkout-form y guest-checkout pasan a 2 columnas [1fr_380px] con resumen sticky (bajo lg el resumen va incrustado, lg:hidden/lg:block); order-detail [1fr_320px]; hero-carousel altura 37.5rem y flechas laterales; home-mosaic grid [2fr_1fr].
- md (768): catalog-filters pasa de chips/hoja a barra lateral sticky (md:sticky, 250px); address-book y checkout-gate a 2 columnas; favorite-list 3 columnas; hero-carousel md:bottom-10.
- sm (640): hero con grid y altura 34rem; formularios (address-form, profile-form, guest-checkout, prescription-form, rx-selector) pasan a 2 o 4 columnas; account-overview 3 columnas; order-detail fila; footer en fila; Sheets/drawers pierden max-w (sm:max-w-none en cart-drawer, lens-configurator, account-link; address-book sm:max-w-lg); home-mosaic 1/2/3 columnas.

CONVENCIONES: SESION = cuenta del seed (solo lectura: nunca modificar carrito, direcciones, perfil, favoritos, recetas ni contrasena; no pagar ni disparar POST /v1/checkout). ANONIMO = contexto nuevo sin cookies/storage; el carrito se prueba solo aqui. No copiar datos personales al reporte. Comprobaciones comunes (helper sugerido tests/responsivo/helpers.ts): (a) sin scroll horizontal: document.documentElement.scrollWidth <= window.innerWidth; (b) ningun elemento visible con boundingBox.right > innerWidth fuera de contenedores con overflow-x propio; (c) objetivos tactiles de a, button, [role=button], input, select visibles con alto y ancho >= 44 px (aceptar >= 40 con area de toque ampliada y registrar); (d) texto sin truncar involuntariamente (scrollWidth > clientWidth en elementos sin truncate/line-clamp); (e) sin solapamientos entre header y contenido ni con elementos fixed; (f) un solo h1 por pagina; (g) sin errores de consola salvo ruido conocido de Turnstile/dev tools.

## Test Scenarios

### 1. Componentes globales (header, menu movil, mega menu, footer)

**Seed:** `tests/seed.spec.ts`

#### 1.1. G1 Cambio de header en los quiebres 1023/1024

**File:** `tests/responsivo/globales/header-quiebre-lg.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Para cada ancho 767, 768, 1023 y 1024 (alto 900, hasTouch) abrir /lentes.
    - expect: En 767, 768 y 1023 existe el boton 'Abrir menu' visible y NO hay barra de categorias (botones Armazones/Lentes de contacto/Marcas ocultos).
    - expect: En 1024 el boton 'Abrir menu' no esta visible y si la barra de categorias con los tres botones (tableta horizontal ve el header de escritorio).
    - expect: Sin scroll horizontal en ningun ancho; logo, buscador y acciones (cuenta, favoritos, carrito) sin encimarse (comparar boundingBox).
  2. En 1024 (tableta horizontal, hasTouch) tocar 'Armazones' en la barra de categorias.
    - expect: El mega menu se abre con un toque (no depende de hover), a ancho completo, con columnas y tarjetas visuales; con xl:grid solo desde 1280 el numero de columnas es el de lg y no se desborda.
    - expect: Se cierra con un toque fuera, con Esc y al navegar; el contenido de la pagina no salta.
    - expect: Los enlaces del mega menu miden >= 44 px de alto o se registra como hallazgo.

#### 1.2. G2 Menu movil (hamburguesa) en celular, tableta y horizontal

**File:** `tests/responsivo/globales/menu-movil.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Viewports V1, V3, V4, V5. Abrir / y pulsar 'Abrir menu'.
    - expect: Se abre una hoja con todas las categorias (Armazones, Lentes de contacto, Marcas) y secciones expandibles; el ancho de la hoja es <= innerWidth y su boundingBox cabe en pantalla.
    - expect: Con V4 (altura 390) la hoja tiene scroll interno: el ultimo enlace es alcanzable (scrollIntoView) y no queda tapado por la barra del navegador ni cortado.
    - expect: El fondo no se desplaza (body overflow hidden o scrollY constante al hacer gesto sobre la hoja).
    - expect: Boton de cierre, Esc y toque en el fondo la cierran y el foco vuelve al boton 'Abrir menu'; objetivos >= 44 px.
  2. Con el menu abierto cambiar de V3 (390x844) a V4 (844x390) y luego a V6 (1024x768).
    - expect: Tras rotar a V4 el menu sigue usable y sin salirse; tras cruzar a 1024 la hoja se cierra o desaparece sin dejar el fondo bloqueado (body no queda con overflow hidden ni scroll-lock residual) y aparece el header de escritorio.
  3. Abrir el menu, navegar a una categoria y volver con el boton atras.
    - expect: La hoja se cierra al navegar y no reaparece abierta al volver.

#### 1.3. G3 Header de dos filas: ocultar al bajar y reaparecer en tableta y celular

**File:** `tests/responsivo/globales/header-scroll.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. V3 y V5. Abrir /lentes, medir boundingBox del header y de la barra de categorias; hacer scroll de 600 px hacia abajo y 200 hacia arriba con mouse.wheel.
    - expect: La barra gris/segunda fila se oculta al bajar y reaparece al subir; el buscador sigue accesible; el contenido no salta (CLS < 0.1 con PerformanceObserver).
    - expect: En V4 (altura 390) el header sticky no ocupa mas del ~35% del alto de pantalla; el contenido principal es visible.

#### 1.4. G4 Sugerencias del buscador en celular y tableta

**File:** `tests/responsivo/globales/buscador-sugerencias.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. V1, V3, V5, V4. Tocar el campo 'Buscar productos' y escribir 'bio'.
    - expect: El desplegable queda alineado al campo, su right <= innerWidth y su alto cabe en el viewport visible (con V4 tiene scroll interno o max-height).
    - expect: Las sugerencias (imagen, marca, precio) no se cortan; cada fila mide >= 44 px; tocar una sugerencia navega a la ficha.
    - expect: Escribir 'zzzqq' muestra el mensaje de sin resultados en espanol; tocar fuera cierra el panel; aria-expanded refleja el estado.
  2. Con las sugerencias abiertas rotar de V3 a V4 y de V5 a V6.
    - expect: El panel se reposiciona dentro de pantalla sin scroll horizontal ni quedar flotando en una posicion vieja.

#### 1.5. G5 Footer y enlaces en distintos anchos

**File:** `tests/responsivo/globales/footer.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. V1, V3, V5, V6 y ancho 639/640. Ir al final de /.
    - expect: Bajo 640 el footer apila texto y navegacion; desde 640 pasa a fila (sm:flex-row) sin que los enlaces se encimen con el copyright.
    - expect: Todos los enlaces (Armazones, Lentes de contacto, Marcas, Mi receta, Mi cuenta, Cambios y devoluciones) tienen alto >= 40-44 px o area de toque; sin scroll horizontal.

#### 1.6. G6 Rotacion con drawers abiertos y gestos tactiles

**File:** `tests/responsivo/globales/rotacion-drawers.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, hasTouch. Abrir el carrito (drawer) en V3 y rotar a V4, luego a V5; repetir con el popover/hoja de cuenta y la hoja de favoritos.
    - expect: El drawer sigue dentro del viewport (left >= 0, right <= innerWidth), conserva scroll interno y su boton de cierre es visible tras rotar.
    - expect: Desde 640 (sm:max-w-none donde aplique) el ancho del drawer no excede el viewport y el fondo queda atenuado; sin scroll del body detras.

### 2. Home

**Seed:** `tests/seed.spec.ts`

#### 2.1. H1 Hero, banda de confianza y mosaico en todos los anchos

**File:** `tests/responsivo/home/home-layout.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Para V1, V2, V3, V4, V5, V6 y anchos 639/640, 767/768, 1023/1024 abrir / y hacer scroll completo.
    - expect: Sin scroll horizontal en todos; un solo h1 en el hero.
    - expect: Alto del hero: aprox. 34rem desde 640 y 37.5rem desde 1024; el texto grande del hero no se corta ni se encima con el boton ni con los puntos de paginacion (separacion >= 16 px entre boton y puntos; ver HAL-08 de specs/pruebas-visuales-ui-ux.md).
    - expect: Flechas laterales circulares solo cuando el ancho lo permite (lg); en tactil se navega por swipe y por puntos.
    - expect: La banda de confianza que solapa el borde del hero no tapa el contenido del hero a 768 ni en V4 (altura 390): sus boundingBox no se intersecan con el h1/CTA.
  2. Revisar el mosaico/tarjetas (home-mosaic) en 639, 640, 767, 1023 y 1024.
    - expect: Columnas: 2 por debajo de 640 con la ultima tarjeta impar a 2 columnas (max-sm col-span-2), 2-3 desde 640 segun diseno y [2fr_1fr] desde 1024; ninguna tarjeta queda vacia, deformada ni con texto cortado; imagenes con relacion de aspecto respetada.

#### 2.2. H2 Carrusel: swipe tactil, pausa y orientacion

**File:** `tests/responsivo/home/hero-swipe.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, V3 y V5 con hasTouch. Deslizar horizontalmente (touchscreen) sobre el hero; tocar los puntos; pulsar Pausar carrusel; rotar a V4/V6.
    - expect: El swipe cambia de diapositiva sin hacer scroll vertical accidental; los puntos miden >= 44 px de area de toque (HAL-07 midio 24 px; confirmar si persiste); tras rotar el hero se redimensiona sin saltos ni diapositivas a medio camino.
  2. Mover el carrusel de marcas/productos horizontal (md:min-w-[calc(25%-0.75rem)]) en V5 y V3.
    - expect: Desplazamiento horizontal propio del carrusel sin generar scroll de pagina; en V5 se ven 4 tarjetas por vista aprox. y en V3 al menos una tarjeta asoma para sugerir el scroll.

#### 2.3. H3 Imagenes y hallazgos de home en tableta

**File:** `tests/responsivo/home/home-imagenes.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, V5 y V4. Abrir / y contar img visibles con naturalWidth=0 y las pildoras del hero (PWR/BC/DIA).
    - expect: 0 imagenes rotas (ver HAL-02); las pildoras del hero, si se muestran en tableta, tienen texto legible (contraste >= 4.5:1; ver HAL-01). Solo informativo: la ilustracion del ojo aparece desde sm (sm:grid) y debe verificarse que no se encime con el texto a 640-767.

### 3. Catalogo y marcas

**Seed:** `tests/seed.spec.ts`

#### 3.1. C1 Filtros del catalogo: chips/hoja bajo 768 y barra lateral desde 768

**File:** `tests/responsivo/catalogo/filtros-quiebre-md.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /lentes y /armazones en 767, 768, 1023 y 1024 (alto 900).
    - expect: En 767 los filtros usan el layout movil (una columna, aside a todo el ancho y enlaces de 40 px) y la rejilla es de 1 columna; desde 768 el aside es una barra lateral sticky de ~250 px y la rejilla pasa a 2 columnas (verificado el 2026-11-28).
    - expect: En 768 y 1023 (tableta vertical) las tarjetas caben en el ancho restante (~480 px a 768): sin texto de precio/marca cortado, sin imagenes aplastadas; objetivo: los enlaces de filtro de la barra lateral miden 20 px de alto (hallazgo RSP-02), esperar >= 40 px tactil.
    - expect: El aside sticky (md:sticky top-28) no queda detras del header en 768 ni 1023 y tiene scroll propio si es mas alto que la pantalla (V4/altura 390: no debe atrapar el contenido).
  2. En V3 aplicar un filtro (Marca), luego otro (Tipo); usar el boton atras del navegador.
    - expect: La URL refleja los filtros, el contador cambia, el filtro activo se resalta y, al aplicar un filtro, la pagina no salta a una posicion incoherente; el estado vacio es legible a 320.

#### 3.2. C2 Rejilla de tarjetas por ancho

**File:** `tests/responsivo/catalogo/rejilla-columnas.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /lentes, /armazones, /marcas/[slug] y /buscar?q=bio en V1, V3, V4, V5 y V6. Contar columnas con getComputedStyle(grid).gridTemplateColumns.
    - expect: Numero de columnas coherente y creciente con el ancho (nunca 0 ni 1 en tableta); tarjetas del mismo alto por fila; precio 'Desde $X.XX' en una sola linea o con salto limpio; corazon de favoritos con area >= 44 px y sin tapar el precio ni la imagen en 320.

#### 3.3. C3 Marcas

**File:** `tests/responsivo/catalogo/marcas.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /marcas y una marca valida en V1, V5, V6.
    - expect: Logos sin deformar, rejilla alineada, sin scroll horizontal; /marcas/no-existe-xyz muestra el 404 en espanol sin desbordes (HAL-03 ya corregido, ver Hallazgos).

### 4. Ficha de producto y configurador de micas

**Seed:** `tests/seed.spec.ts`

#### 4.1. P1 Ficha de lente de contacto: selector de receta OD/OI

**File:** `tests/responsivo/ficha/pdp-lentes-rx.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /lentes/acuvue-oasys-1-day en V1, V3, V4, V5 y anchos 639/640 (rx-selector pasa a 2 columnas con sm:grid-cols-2).
    - expect: Bajo 640 las tarjetas OD y OI se apilan; desde 640 van en 2 columnas sin que los selects de esfera/cilindro/eje queden cortados (valores .optic completos, como -10.00).
    - expect: La galeria/imagen y el bloque de compra pasan de una columna a dos en el quiebre esperado sin imagen rota ni espacio vacio enorme (ver HAL-02, HAL-09).
    - expect: El boton Agregar al carrito es visible y alcanzable; en V4 el boton no queda tapado por barras fijas.
  2. Tocar Agregar al carrito sin elegir graduacion ni marcar la casilla de confirmacion (solo validacion).
    - expect: Mensajes de error en espanol junto a cada campo, visibles sin scroll horizontal y el foco/scroll lleva al primer error aunque este bajo el header sticky (no queda oculto detras del header: boundingBox.top del campo >= alto del header).
    - expect: Con teclado virtual simulado (reducir el viewport a 390x450 al enfocar un select/input) el boton y el error siguen alcanzables con scroll.

#### 4.2. P2 Ficha de armazon: galeria, colores y boton Elegir micas

**File:** `tests/responsivo/ficha/pdp-armazon-layout.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /armazones/karl-lagerfeld-kl6241 en V1, V3, V4, V5, V6.
    - expect: Galeria con miniaturas que no desborda (scroll propio si hace falta); el selector de color muestra el nombre y su area tactil es >= 44 px (HAL-07: radio oculto de 1x1; confirmar que la etiqueta visible es el objetivo).
    - expect: En V5 (768) la ficha usa dos columnas o una consciente, sin columna derecha vacia bajo el boton (HAL-09); boton Elegir micas visible sin scroll en V5/V6.

#### 4.3. P3 Configurador de micas por pasos (hoja/dialogo) en celular y tableta

**File:** `tests/responsivo/ficha/configurador-micas.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO (el carrito anonimo es aceptable; no confirmar compra salvo contexto limpio). Abrir Elegir micas en V1, V3, V4, V5, V6.
    - expect: El contenedor (lens-configurator, sm:max-w-none) cabe en el viewport: left >= 0, right <= innerWidth, bottom <= innerHeight; el contenido del paso tiene scroll interno y el boton Siguiente/Atras (pie) permanece visible incluso en V4 (altura 390) y con teclado virtual simulado (viewport 390x450).
    - expect: El indicador de pasos no se rompe en 320; los precios por opcion en MXN no se truncan; el total se actualiza.
    - expect: Atras funciona, Esc y boton cierran, el foco se atrapa y vuelve al boton; el body no scrollea detras.
  2. Con el configurador abierto en un paso intermedio rotar V3 -> V4 -> V5.
    - expect: Se conserva el paso y las selecciones; el contenedor se reajusta sin salir de pantalla; no se pierde el boton primario.

#### 4.4. P4 Slug inexistente en tableta y celular

**File:** `tests/responsivo/ficha/pdp-404.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /lentes/no-existe-xyz y /armazones/no-existe-xyz en V1 y V5.
    - expect: 404 en espanol, h1 unico, botones de salida visibles y tactiles (>= 44 px), sin scroll horizontal.

### 5. Buscador (pagina /buscar)

**Seed:** `tests/seed.spec.ts`

#### 5.1. B1 Pagina /buscar con consultas largas y caracteres especiales

**File:** `tests/responsivo/buscador/buscar-pagina.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /buscar?q=<cadena de 80 caracteres sin espacios> y /buscar?q=<script> en V1, V3, V5.
    - expect: El h1 'Resultados para ...' hace salto de linea (overflow-wrap) y no genera scroll horizontal; el texto se escapa correctamente; mensaje de sin resultados y enlaces de salida con area tactil >= 44 px.
  2. Abrir /buscar?q=biofinity en V5 y V6.
    - expect: Rejilla de tarjetas igual a la de catalogo, sin hueco lateral en V5 ni desborde en V1.

### 6. Carrito (drawer y /carrito)

**Seed:** `tests/seed.spec.ts`

#### 6.1. K1 Drawer de carrito vacio y con productos (ANONIMO)

**File:** `tests/responsivo/carrito/drawer.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, hasTouch. Abrir el icono Carrito en V1, V3, V4, V5, V6 (vacio). Despues agregar un lente (desde la ficha) y reabrir.
    - expect: El drawer ocupa como maximo el ancho del viewport (sm:max-w-none; a 320 no hay mas ancho que 320), con boton de cierre >= 44 px y botones 'Ver armazones' y 'Ver lentes' alineados sin cortarse.
    - expect: Con productos: las lineas (imagen, nombre, valores opticos, cantidad, precio) no se cortan; el pie con el total y el boton de ir a pagar queda fijo y visible en V4 (altura 390) mientras la lista tiene scroll interno.
    - expect: Los botones +/- de cantidad y eliminar miden >= 44 px (ver K2 en el plan visual).

#### 6.2. K2 Pagina /carrito con productos: desborde a 320 y quiebre lg

**File:** `tests/responsivo/carrito/carrito-pagina.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO con 2 lineas en el carrito (un lente y un armazon con micas). Abrir /carrito en V1 (320), V2, V3, V4, V5, 1023 y 1024.
    - expect: Sin scroll horizontal en 320: scrollWidth <= 320 (RSP-01: con la cuenta de sesion se observo scrollWidth=354 a 320; la causa son lineas de producto en li.flex.gap-4 con contenido min-w-0 que no se contrae; debe fallar hoy y pasar tras el arreglo).
    - expect: Bajo 1024 el resumen del pedido va debajo de la lista; desde 1024 pasa a 2 columnas [1fr_380px] con resumen sticky (top-36) sin quedar detras del header.
    - expect: En 1023 (tableta vertical grande) las lineas no estan estiradas con espacio vacio absurdo; precios de linea y totales alineados a la derecha, formato MXN con dos decimales.
  2. Cambiar cantidad y eliminar una linea con toque en V3 (solo ANONIMO).
    - expect: Totales se recalculan sin salto de layout; botones con area tactil >= 44 px; no hay doble toque accidental entre eliminar y cambiar color o micas (separacion >= 8 px).

#### 6.3. K3 Carrito de la cuenta con sesion (solo lectura)

**File:** `tests/responsivo/carrito/carrito-sesion-lectura.spec.ts`

**Steps:**
  1. Precondicion: SESION, V1 y V3. Abrir /carrito SIN modificar nada; medir scrollWidth y los boundingBox de las lineas.
    - expect: Sin scroll horizontal ni elemento visible con right > innerWidth (regresion de RSP-01); no se envia ninguna peticion de escritura (comprobar que no hay POST/PUT/DELETE en browser_network_requests).

### 7. Checkout y resultado

**Seed:** `tests/seed.spec.ts`

#### 7.1. X1 Checkout invitado y compuerta: 1 columna, 2 columnas y resumen

**File:** `tests/responsivo/checkout/checkout-invitado.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO con carrito anonimo. Abrir /checkout en V1, V3, V4, V5, 1023 y 1024.
    - expect: La compuerta (checkout-gate) muestra 2 opciones lado a lado desde 768 (md:grid-cols-2) y apiladas bajo 768, ambas con la misma altura y botones >= 44 px.
    - expect: Tras elegir invitado el formulario usa 2 columnas desde 640 (sm:grid-cols-2) y una bajo 640; los campos no se cortan a 320.
    - expect: El resumen del pedido va incrustado/plegable bajo 1024 (lg:hidden) y como columna sticky de 380 px desde 1024 (lg:block); en 768-1023 el resumen no se duplica ni queda vacio.
  2. Enviar el formulario vacio y luego con correo/telefono invalidos en V3 (sin pagar ni enviar).
    - expect: Errores en espanol bajo cada campo, visibles tras el scroll automatico al primero (no ocultos detras del header sticky), con aria-describedby; los campos de correo y telefono abren teclado adecuado (type=email, inputMode=tel); el texto del error no desborda en 320.
    - expect: Con teclado virtual simulado (viewport 390x450) el boton de continuar sigue alcanzable con scroll; el foco no deja el campo tapado.

#### 7.2. X2 Checkout con sesion (acordeon, solo lectura)

**File:** `tests/responsivo/checkout/checkout-sesion-lectura.spec.ts`

**Steps:**
  1. Precondicion: SESION, V1, V3, V5, V6. Abrir /checkout; NO pulsar pagar. Expandir/contraer Direccion, Receta y Pago con toque.
    - expect: Solo un panel abierto; el encabezado de cada paso es un objetivo >= 44 px; en checkout-form el stepper/indicador usa texto corto bajo 640 (sm:hidden/sm:inline) sin truncarse ni encimarse a 320.
    - expect: Resumen: bajo 1024 va dentro del flujo, desde 1024 en columna sticky; en V5 no hay una segunda columna vacia ni resumen tapando el boton de pago.
    - expect: Sin scroll horizontal; el contenido de direccion (datos personales) no se copia al reporte; secciones con clase ph-no-capture.
  2. Abrir y cancelar el formulario de nueva direccion/receta desde el checkout (sin guardar).
    - expect: La hoja/dialogo cabe en pantalla (V4 incluido), tiene scroll interno y boton Cancelar visible; no se hace ninguna peticion de escritura.

#### 7.3. X3 Resultado de pago y pedido

**File:** `tests/responsivo/checkout/resultado-pedido.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /checkout/resultado y /pedido/123 en V1, V3, V5.
    - expect: Mensajes de estado legibles, sin desborde; /pedido/123 muestra 'No encontramos este pedido' con enlace de salida de >= 44 px; ANONIMO se redirige a /login?next= y la pagina de login cabe en V1.

### 8. Autenticacion

**Seed:** `tests/seed.spec.ts`

#### 8.1. A1 Login y registro: panel de beneficios (lg) y formulario

**File:** `tests/responsivo/auth/login-registro.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /login y /registro en V1, V3, V4, V5, 1023 y 1024.
    - expect: Bajo 1024 una sola columna (sin panel de beneficios) con el formulario centrado, sm:px-0 sin padding lateral excesivo; desde 1024 grid de 2 columnas con panel de beneficios y tarjeta con borde.
    - expect: En V5 (768) el formulario no queda diminuto en una pagina vacia ni con ancho 100% sin max-width (medir ancho del formulario entre 320 y 480).
    - expect: Pestanas Iniciar sesion / Soy nuevo con >= 44 px de alto; boton Google, ojo de contrasena (>= 44 px) y enlace 'Olvidaste tu contrasena' (HAL-07: 20 px; se mide hoy 4 elementos tactiles < 40 px en /login a 360-1024) alcanzables.
    - expect: Turnstile reserva espacio (sin desplazamiento del boton al cargar, HAL-05) y su iframe no desborda en 320.
  2. Enviar el formulario vacio y con correo mal formado en V3 y V1.
    - expect: Errores en espanol por campo sin desbordar; el campo de contrasena usa autocomplete correcto; el input mide >= 16 px de fuente (md:text-base ya aplicado desde 768) para evitar zoom automatico de iOS en celular (comprobar computed font-size >= 16 en V1-V3).
  3. Pulsar el icono de cuenta del header en V3, V5 (hoja) y V6 (popover).
    - expect: Bajo 1024 abre una hoja/vista usable a pantalla completa o casi; desde 1024 un popover anclado al boton que no se corta por el borde derecho; el foco se atrapa y regresa; Esc y toque fuera cierran.

#### 8.2. A2 Recuperar contrasena y redirecciones

**File:** `tests/responsivo/auth/recuperar.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /recuperar en V1 y V5; enviar vacio y con correo invalido; abrir /cuenta (redirige a /login?next=).
    - expect: Error de validacion legible en espanol, boton no atascado, sin scroll horizontal; la redireccion conserva el parametro next.

### 9. Cuenta (SESION, solo lectura)

**Seed:** `tests/seed.spec.ts`

#### 9.1. U1 Navegacion de cuenta: pestanas horizontales (<1024) y menu lateral (>=1024)

**File:** `tests/responsivo/cuenta/cuenta-nav.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /cuenta y subpaginas (perfil, direcciones, pedidos, recetas, contrasena, favoritos) en V1, V3, V5, 1023 y 1024.
    - expect: Bajo 1024 pestanas en fila con scroll horizontal propio y mascara de degradado; la pestana activa queda visible (boundingBox dentro del contenedor tras cargar; HAL-11); sin scroll horizontal de pagina; pestanas >= 44 px de alto.
    - expect: En 1023 la barra no ocupa un tercio de pantalla ni se duplica con el menu lateral; desde 1024 menu lateral sticky (top-36, h-fit) sin quedar detras del header y sin mascara.
    - expect: El contenido (sm:grid-cols-3 de resumen) pasa de 1 a 3 columnas en 640 sin tarjetas cortadas a 639/640.

#### 9.2. U2 Formularios de cuenta: perfil, direcciones y recetas (sin guardar)

**File:** `tests/responsivo/cuenta/cuenta-formularios.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /cuenta/perfil, /cuenta/direcciones y /cuenta/recetas en V1, V3, V4, V5. Abrir los formularios Nuevo/Editar, vaciar obligatorios, validar y cancelar. NO guardar.
    - expect: Los campos pasan de 1 a 2 columnas en 640 (address-form, profile-form) y las filas de prescription-form a 4/2 columnas desde 640 sin que ningun select o input quede por debajo de 80 px de ancho en 640-767 (medir boundingBox).
    - expect: El dialogo/hoja de direccion (address-book, sm:max-w-lg) cabe en V4 (altura 390): scroll interno, botones Guardar/Cancelar alcanzables, sin teclado virtual tapando el boton (simular 390x450).
    - expect: Direcciones en 2 columnas desde 768; errores de validacion legibles en 320; sin peticiones de escritura; secciones con ph-no-capture.

#### 9.3. U3 Pedidos, detalle y recompra

**File:** `tests/responsivo/cuenta/pedidos-detalle.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /cuenta/pedidos y un detalle de pedido en V1, V3, V5, 1023, 1024; abrir /recompra/[id] solo hasta la vista previa.
    - expect: order-detail apila contenido bajo 1024 y usa [minmax(0,1fr)_320px] desde 1024; el estado del pedido (linea de pasos, sm:flex-row) se muestra vertical bajo 640 y en fila desde 640 sin truncar etiquetas.
    - expect: Importes en MXN alineados, tablas/listas sin desborde en 320; el boton de recompra >= 44 px.

#### 9.4. U4 Favoritos (rejilla 2/3/4 columnas)

**File:** `tests/responsivo/cuenta/favoritos.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /cuenta/favoritos en V1, V5, 1023, 1024 sin agregar ni quitar nada.
    - expect: Rejilla: 2 columnas movil, 3 desde 768 (md:grid-cols-3), 4 desde 1024; o estado vacio con llamada a la accion centrada; sin desborde.

### 10. Legales y errores

**Seed:** `tests/seed.spec.ts`

#### 10.1. L1 Paginas legales y 404 global

**File:** `tests/responsivo/legales/legales-404.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /cambios-y-devoluciones, /terminos, /privacidad y /ruta-inexistente en V1, V3, V4, V5, V6.
    - expect: Sin scroll horizontal (verificado en 9 rutas y 6 viewports el 2026-11-28), un h1, ancho de lectura limitado (< ~75 caracteres por linea en V6), enlaces largos o correos con overflow-wrap; la tabla o listas, si las hay, tienen scroll propio.
    - expect: El 404 (app/not-found.tsx) esta en espanol, con botones a inicio y catalogo tactiles (>= 44 px) y bien centrado en V4 (altura 390) sin cortarse.

#### 10.2. L2 Orientacion y zoom de texto

**File:** `tests/responsivo/legales/zoom-texto.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. En V3 forzar tamano de fuente 200% (document.documentElement.style.fontSize='200%') o deviceScaleFactor 2 con zoom de 200%; recorrer /, /lentes, /login, /carrito.
    - expect: Sin perdida de contenido ni funcionalidad (WCAG 1.4.4/1.4.10); el header no cubre mas del 50% de la pantalla; botones y hojas siguen usables.

### 11. Hallazgos observados

**Seed:** `tests/seed.spec.ts`

#### 11.1. Registro de hallazgos (2026-11-28, dev server localhost:3000, solo lectura)

**File:** `tests/responsivo/hallazgos.md`

**Steps:**
  1. METODO: medicion con Playwright MCP en 6 viewports (320x640, 360x740, 390x844, 844x390, 768x1024, 1024x768) sobre /, /lentes, /armazones, /marcas, /buscar?q=bio, /carrito, /login, /terminos y /ruta-inexistente; mas barrido de ancho 767/768/1023/1024 en /lentes. La sesion del navegador MCP tenia la cuenta del seed iniciada, por lo que /carrito mostro el carrito de la cuenta (solo lectura, nada modificado). No se tomaron capturas: las mediciones son de DOM y boundingBox.
    - expect: Resultado positivo: sin scroll horizontal de pagina en ninguna de las 54 combinaciones ruta x viewport, excepto RSP-01. Un solo h1 en todas.
  2. RSP-01 | /carrito | 320x640 | Severidad: alta (verificado). scrollWidth=354 con innerWidth=320: la lista de lineas (ul.divide-y > li.flex.gap-4 > div.min-w-0.flex-1) excede el ancho unos 34 px. A 360 y superiores no ocurre. Sugerencia: min-w-0 en los hijos flex restantes, break-words en nombres, reducir gap/imagen bajo 360 y precio en linea propia; se probo con el carrito de la cuenta con sesion, falta confirmar con carrito anonimo.
    - expect: Escenario K2/K3 debe fallar hoy a 320 y pasar tras corregir.
  3. RSP-02 | /lentes y /armazones | 768x1024 y 1023 (tambien V6 1024x768 y V4 844x390) | Severidad: media (verificado). Desde 768 los filtros pasan a barra lateral de 250 px y los enlaces de filtro miden 20 px de alto (12 elementos tactiles <40 px en /lentes y 17 en /armazones desde 768 hasta 1024), contra 40 px en celular (<768). En tableta vertical la rejilla queda en 2 columnas con ~480 px utiles. Sugerencia: min-h 40-44 px tambien en md o usar chips/hoja hasta lg en pantallas tactiles. Confirma y precisa HAL-06 (en celular los enlaces ya miden 40 px: mejorado).
    - expect: Escenario C1 cubre la regresion.
  4. RSP-03 | cabecera | 768-1023 | Severidad: informativa (verificado). Tableta vertical (768) e incluso horizontal pequena (<1024) usan el menu hamburguesa y no el mega menu; a 1024 exacto aparece la barra de categorias. Una iPad Pro 11 horizontal (1194) usa el header de escritorio. Sugerencia: confirmar que el mega menu es usable por toque (no hover) en 1024; sin verificar.
    - expect: Escenario G1.
  5. RSP-04 | /ruta-inexistente | todos | Severidad: informativa (verificado). El 404 global ya esta en espanol ('Pagina no encontrada | Blinka', HTTP 404) con estilo de marca, por lo que HAL-03 del plan visual esta corregido para la ruta global (app/not-found.tsx sin confirmar); 4 elementos tactiles <40 px a 360-1024 y 5 a 320. Las rutas /lentes/x, /armazones/x y /marcas/x no se reverificaron.
    - expect: Escenarios L1 y P4.
  6. RSP-05 | /login | 320 a 1024 | Severidad: media (verificado por conteo). 4 elementos interactivos <40 px de alto o ancho a 360-1024 y 5 a 320 (enlace de olvido, ojo de contrasena, pestanas, etc.); coincide con HAL-07 (aun no corregido). Sin identificar cuales exactamente.
    - expect: Escenario A1 los identifica.
  7. RSP-06 | cualquier ruta publica | 360 a 390 | Severidad: baja (verificado). 1 elemento tactil <40 px en home, catalogo, marcas, buscar y legales (probablemente el enlace 'Saltar al contenido' fuera de foco o un enlace de footer); 2 a 320 y 3 en home a 320. En /carrito 6-7 elementos tactiles <40 px (botones de cantidad/eliminar).
    - expect: Escenarios G5, K1 y K2.
  8. SIN VERIFICAR: sugerencias de busqueda, mega menu por toque, menu hamburguesa abierto (apertura, scroll interno, rotacion), drawer de carrito, configurador de micas, checkout (invitado y sesion), formularios y validaciones de cuenta, teclado virtual, swipe del carrito y rotacion con elementos abiertos. Solo se midio el estado inicial de las rutas; HAL-04, HAL-05, HAL-08, HAL-09 y HAL-12 no se reverificaron en tabletas.
    - expect: Cubiertos por los escenarios G1-G6, H2, P1-P3, X1-X3, A1, U1-U4; pendientes de ejecutar.
