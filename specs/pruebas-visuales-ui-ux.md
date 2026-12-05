# Plan de pruebas visuales y UI/UX - Blinka (lentes-web)

## Application Overview

Plan de revision visual y de UI/UX de toda la tienda Blinka (Next.js 16, es-MX, MXN) en escritorio (1440x900) y movil (390x844). Convenciones: SESION = cuenta de pruebas del seed (nunca modificar carrito, direcciones, perfil, favoritos, recetas ni contrasena; no pagar ni enviar checkout); ANONIMO = contexto nuevo sin cookies ni storage (carrito anonimo). Cada escenario se revisa en ambos viewports salvo que se indique. Revisar siempre: scroll horizontal, texto cortado o encimado, alineacion/espaciado, imagenes rotas, textos sin traducir, formato de precio, jerarquia de encabezados, foco por teclado, contraste, objetivos tactiles (minimo ~40-44px), layout shift. No copiar datos personales (recetas, direcciones, correo) a reportes. La seccion final "Hallazgos observados" recoge lo visto realmente el 2026-11-26 (la sesion del navegador MCP se interrumpio varias veces, por eso algunos puntos estan marcados "sin verificar").

## Test Scenarios

### 1. Home

**Seed:** `tests/seed.spec.ts`

#### 1.1. H1 Home: hero, carrusel y banda de confianza

**File:** `tests/ui/home.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, escritorio 1440 y movil 390. Abrir /.
    - expect: Barra de promo (si existe), header de dos filas, hero a ancho completo con un unico h1, boton blanco tipo pildora, flechas laterales circulares (solo escritorio) y puntos de paginacion.
    - expect: Sin scroll horizontal (scrollWidth == innerWidth).
  2. Revisar el contenido decorativo del hero (ilustracion del ojo y las tres pildoras blancas bajo ella).
    - expect: Las pildoras muestran su texto legible (PWR, BC, DIA con valores) con contraste suficiente.
  3. Avanzar con flechas, con puntos y con teclado (Tab hasta controles, Enter). Pulsar Pausar carrusel.
    - expect: Cada diapositiva tiene h1/h2 coherente, el foco es visible, el autoplay se detiene al pausar, sin saltos de layout.
  4. Revisar la banda de confianza que solapa el hero y las secciones siguientes (tarjetas con foto, marcas, repon en un clic).
    - expect: Banda de 3 items en fila (escritorio) o apilada (movil) sin texto cortado; imagenes cargan y no se deforman.

#### 1.2. H2 Home: imagenes, enlaces y objetivos tactiles en movil

**File:** `tests/ui/home-mobile.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, 390px. Abrir /, hacer scroll completo.
    - expect: Ninguna imagen rota; todos los enlaces llevan a rutas existentes (200).
  2. Medir puntos del carrusel, enlaces Ver todo/Ver todas y enlaces del footer.
    - expect: Objetivos tactiles de al menos 40x40 o con area de toque ampliada.

### 2. Catalogo y marcas

**Seed:** `tests/seed.spec.ts`

#### 2.1. C1 Listado /lentes con filtros

**File:** `tests/ui/catalogo-lentes.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, escritorio. Abrir /lentes. Aplicar filtros Marca, Tipo y Reemplazo, uno a uno y combinados.
    - expect: Barra lateral de filtros a la izquierda, contador de productos, tarjetas con imagen, marca, nombre, etiqueta de reemplazo y precio 'Desde $X.XX' en MXN con dos decimales.
    - expect: Filtro activo resaltado; URL refleja los filtros; estado vacio claro si una combinacion no tiene resultados.
  2. Revisar todas las tarjetas.
    - expect: Todas las imagenes cargan; ninguna muestra icono de imagen rota ni texto alt visible.

#### 2.2. C2 Listado /lentes en movil: filtros y primera pantalla

**File:** `tests/ui/catalogo-movil.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, 390px. Abrir /lentes y /armazones.
    - expect: Los filtros no ocupan toda la primera pantalla (idealmente colapsables o en hoja); los productos se ven sin scroll largo.
    - expect: Enlaces de filtro con altura tactil suficiente; sin scroll horizontal.

#### 2.3. C3 Listado /armazones

**File:** `tests/ui/catalogo-armazones.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, ambos viewports. Abrir /armazones, usar filtros y corazon de favoritos sin sesion.
    - expect: Tarjetas consistentes con /lentes; el corazon sin sesion invita a iniciar sesion (popover/redireccion) y no falla en silencio.

#### 2.4. C4 Marcas /marcas y /marcas/[slug]

**File:** `tests/ui/marcas.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /marcas y una marca existente (p. ej. /marcas/acuvue).
    - expect: Un h1 por pagina, rejilla alineada, logos/imagenes sin deformar, productos de la marca listados.
  2. Abrir /marcas/no-existe-xyz.
    - expect: Pagina 404 en espanol con header, enlace de regreso y titulo de pestana coherente.

### 3. Ficha de producto

**Seed:** `tests/seed.spec.ts`

#### 3.1. P1 Ficha de lente de contacto

**File:** `tests/ui/pdp-lentes.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, ambos viewports. Abrir /lentes/acuvue-oasys-1-day.
    - expect: Migas de pan, imagen principal cargada, marca, h1, texto de receta, precio 'Desde $620.00 por caja', tarjetas OD/OI con selects de esfera y cajas.
  2. Pulsar Agregar al carrito sin elegir graduacion ni marcar la casilla de confirmacion de receta (solo validar, no completar).
    - expect: Mensajes de error junto a cada campo faltante, en espanol, con foco al primer error; no se agrega nada.
  3. Usar Misma graduacion en ambos ojos y revisar selects con teclado.
    - expect: Selects accesibles, valores opticos con clase .optic en fuente monoespaciada, sin cortes en 390px.

#### 3.2. P2 Ficha de armazon y configurador de micas por pasos

**File:** `tests/ui/pdp-armazon.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, ambos viewports. Abrir /armazones/karl-lagerfeld-kl6241.
    - expect: Galeria con miniaturas, selector de color con nombre visible y objetivo tactil suficiente, precio, disponibilidad, boton Elegir micas, nota de entrega.
  2. Abrir Elegir micas y recorrer los pasos hacia adelante y hacia atras, sin confirmar la compra (anonimo: el carrito anonimo es aceptable, indicar en el reporte).
    - expect: Indicador de paso claro, precios por opcion en MXN, total actualizado, boton Atras funcional, modal/hoja cerrable con Esc y boton, foco atrapado y devuelto.
  3. Cambiar de color/miniatura y recargar la pagina.
    - expect: Sin salto de layout fuerte; la imagen cambia sin deformarse.

#### 3.3. P3 Slug inexistente y redireccion

**File:** `tests/ui/pdp-404.spec.ts`

**Steps:**
  1. Abrir /lentes/no-existe-xyz, /armazones/no-existe-xyz y /lentes/karl-lagerfeld-kl6241 (slug de armazon en arbol de lentes).
    - expect: Los dos primeros muestran 404 traducido y con estilo de marca; el tercero redirige permanentemente a /armazones/karl-lagerfeld-kl6241.

### 4. Buscador

**Seed:** `tests/seed.spec.ts`

#### 4.1. B1 Sugerencias de busqueda del header

**File:** `tests/ui/buscador.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, ambos viewports. Escribir 'bio' en el buscador.
    - expect: Desplegable de sugerencias alineado al campo, con imagen/marca/precio, navegable con flechas, Enter y Esc; aria-expanded correcto.
  2. Escribir una cadena sin coincidencias ('zzzqq') y luego borrar el texto.
    - expect: Mensaje de sin sugerencias en espanol; el panel se cierra al borrar o hacer clic fuera.

#### 4.2. B2 Pagina /buscar con resultados y sin resultados

**File:** `tests/ui/buscar.spec.ts`

**Steps:**
  1. Abrir /buscar sin parametro.
    - expect: h1 Buscar, estado inicial con orientacion o sugerencias, sin pagina en blanco.
  2. Abrir /buscar?q=zzzzxx.
    - expect: h1 'Resultados para "zzzzxx"', mensaje de sin resultados y enlaces a catalogos; texto escapado correctamente con caracteres especiales (<script>, comillas, %).
  3. Abrir /buscar?q=biofinity.
    - expect: Rejilla de tarjetas igual a la del catalogo y contador.

### 5. Carrito

**Seed:** `tests/seed.spec.ts`

#### 5.1. K1 Carrito vacio (anonimo)

**File:** `tests/ui/carrito-vacio.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /carrito y abrir el icono de carrito del header.
    - expect: Mensaje 'Tu carrito esta vacio' con botones Ver armazones y Ver lentes de contacto alineados; sin errores en consola.

#### 5.2. K2 Carrito con productos (anonimo)

**File:** `tests/ui/carrito-lleno.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, agregar un lente y un armazon desde sus fichas. NO usar la cuenta con sesion para esto.
    - expect: Lineas con imagen, marca, nombre, ojo, valores opticos, cantidad, precio de linea, desglose armazon + micas, enlace Cambiar color o micas.
  2. Cambiar cantidad, eliminar una linea, recargar; revisar en 390px.
    - expect: Totales y subtotal se recalculan en MXN, sin saltos de layout; botones de cantidad con area tactil adecuada; resumen sin desbordes; texto legal con enlaces a Terminos.

#### 5.3. K3 Carrito de la cuenta con sesion (solo lectura)

**File:** `tests/ui/carrito-sesion.spec.ts`

**Steps:**
  1. Precondicion: SESION, ambos viewports. Abrir /carrito y solo observar; no cambiar cantidades ni eliminar.
    - expect: Diseno consistente con el carrito anonimo; sin scroll horizontal; lineas repetidas del mismo producto (ojo derecho/izquierdo) diferenciadas claramente.

### 6. Checkout

**Seed:** `tests/seed.spec.ts`

#### 6.1. X1 Checkout sin sesion: invitado o iniciar sesion

**File:** `tests/ui/checkout-invitado.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO con carrito anonimo. Abrir /checkout.
    - expect: Dos opciones claras: Compra como invitado e Ya tengo cuenta, con jerarquia visual distinta y textos en espanol.
  2. Continuar como invitado y enviar el formulario vacio y con correo/telefono invalidos (validacion cliente, sin completar pago).
    - expect: Errores por campo en espanol, asociados con aria-describedby, foco al primer error, teclado de telefono/correo apropiado en movil.

#### 6.2. X2 Checkout en acordeon con sesion (solo lectura)

**File:** `tests/ui/checkout-sesion.spec.ts`

**Steps:**
  1. Precondicion: SESION, ambos viewports. Abrir /checkout; NO pulsar Pagar con Mercado Pago. Expandir/contraer los pasos Direccion, Receta y Pago con raton y teclado.
    - expect: Estado de cada paso (completado/pendiente) claro, un solo panel abierto, resumen del pedido con precios MXN, sin texto duplicado visible; en movil el resumen no tapa el boton.
    - expect: Tras cargar, no hay salto de layout notable respecto al estado 'Cargando...'.
  2. Abrir formularios de nueva direccion/receta desde el checkout y probar validaciones sin guardar; cerrar.
    - expect: Errores claros, boton cancelar disponible, nada se persiste.

#### 6.3. X3 Resultado de pago y pedido

**File:** `tests/ui/checkout-resultado.spec.ts`

**Steps:**
  1. ANONIMO: abrir /checkout/resultado. SESION: abrir /checkout/resultado y /pedido/123.
    - expect: Anonimo redirige a /login?next=. Con sesion, /checkout/resultado tiene h1 y estado vacio/error comprensible; /pedido/123 muestra 'No encontramos este pedido' con enlace de salida.

### 7. Autenticacion

**Seed:** `tests/seed.spec.ts`

#### 7.1. A1 Login y registro

**File:** `tests/ui/auth.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, ambos viewports. Abrir /login y /registro; alternar Iniciar sesion / Soy nuevo.
    - expect: Panel de beneficios (solo escritorio), tabs, boton Google, campos Correo y Contrasena con ojo de mostrar, enlace de olvido, Turnstile y boton primario; sin scroll horizontal.
    - expect: El titulo/encabezado refleja la pestana activa (login vs registro).
  2. Enviar el formulario de login vacio y con correo mal formado (no enviar credenciales reales ni de registro).
    - expect: Errores de cliente en espanol por campo; el boton no queda atascado.
  3. Navegar con Tab por todo el formulario; comprobar anillo de foco y orden.
    - expect: Orden logico, foco visible, ojo de contrasena accesible con etiqueta.

#### 7.2. A2 Recuperar contrasena

**File:** `tests/ui/recuperar.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO. Abrir /recuperar; enviar vacio y con correo invalido (sin enviar uno valido).
    - expect: Error de validacion en espanol; la pagina carga sin quedarse en estado de red ocupada indefinida.

#### 7.3. A3 Login en popover del header

**File:** `tests/ui/login-popover.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, escritorio. Pulsar Iniciar sesion en el header; cerrar con Esc, clic fuera y reabrir.
    - expect: Popover anclado al boton, sin cortarse en el borde derecho, foco atrapado/devuelto; en movil el icono de cuenta abre una vista usable.

#### 7.4. A4 Redirecciones de rutas protegidas y usuario con sesion

**File:** `tests/ui/auth-redirects.spec.ts`

**Steps:**
  1. ANONIMO: abrir /cuenta, /cuenta/perfil, /checkout/resultado, /recompra/abc. SESION: abrir /login y /registro.
    - expect: Anonimo va a /login?next=<ruta>; con sesion, /login y /registro redirigen a /cuenta.

### 8. Cuenta (SESION, solo lectura)

**Seed:** `tests/seed.spec.ts`

#### 8.1. U1 Resumen /cuenta y menu lateral

**File:** `tests/ui/cuenta.spec.ts`

**Steps:**
  1. Precondicion: SESION, ambos viewports. Abrir /cuenta.
    - expect: Menu lateral en escritorio; en movil, barra horizontal de pestanas con la opcion activa visible y sin desbordar la pagina.
    - expect: Tarjetas de resumen (ultimo pedido, datos, direcciones, recetas) alineadas, con enlaces Administrar claros; saludo sin mostrar texto crudo innecesario.

#### 8.2. U2 Datos personales, direcciones y recetas (formularios sin guardar)

**File:** `tests/ui/cuenta-formularios.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /cuenta/perfil, /cuenta/direcciones y /cuenta/recetas; abrir formularios Nuevo/Editar, vaciar campos obligatorios y cancelar; NO guardar.
    - expect: Etiquetas, errores en espanol, codigo postal y telefono con validacion de formato, boton Cancelar; secciones con clase ph-no-capture.
  2. Revisar la subida de receta solo abriendo el selector y cancelando.
    - expect: Texto de formatos y tamano aceptado visible; sin cambios.

#### 8.3. U3 Pedidos y detalle, recompra

**File:** `tests/ui/cuenta-pedidos.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /cuenta/pedidos y un detalle /cuenta/pedidos/[id]; ver /recompra/[orderId] solo hasta la pantalla previa (sin confirmar).
    - expect: Estados de pedido con color y texto; fechas en espanol (p. ej. '5 de noviembre de 2026'), importes MXN; tabla/lista sin desbordar en 390px; boton de recompra claro.

#### 8.4. U4 Favoritos y estados vacios

**File:** `tests/ui/cuenta-favoritos.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /cuenta/favoritos y observar (sin agregar ni quitar).
    - expect: Rejilla igual a catalogo o estado vacio con llamada a la accion; titulo de pestana correcto.

#### 8.5. U5 Cambiar contrasena

**File:** `tests/ui/cuenta-contrasena.spec.ts`

**Steps:**
  1. Precondicion: SESION. Abrir /cuenta/contrasena; probar validacion con campos vacios y contrasenas distintas SIN enviar un cambio valido.
    - expect: Errores en espanol, requisitos de contrasena visibles, titulo de pestana especifico (no el generico del sitio).

### 9. Paginas legales y errores globales

**Seed:** `tests/seed.spec.ts`

#### 9.1. L1 Cambios y devoluciones, Terminos y Privacidad

**File:** `tests/ui/legales.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, ambos viewports. Abrir /cambios-y-devoluciones, /terminos y /privacidad.
    - expect: Un h1, subtitulos jerarquicos, ancho de lectura limitado, interlineado comodo, enlaces visibles, sin scroll horizontal, copy sin promesas no ofrecidas (envio gratis, tienda fisica).

#### 9.2. L2 404 global

**File:** `tests/ui/404.spec.ts`

**Steps:**
  1. Abrir /ruta-inexistente en ambos viewports.
    - expect: Pagina 404 en espanol, con estilo de marca, mensaje util y botones a inicio/catalogo; titulo de pestana coherente.

### 10. Componentes globales

**Seed:** `tests/seed.spec.ts`

#### 10.1. G1 Header, barra de categorias y mega menu

**File:** `tests/ui/header.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, escritorio. Pasar el raton y usar teclado (Enter/Esc/flechas) sobre Armazones, Lentes de contacto y Marcas.
    - expect: Mega menu a ancho completo bajo la barra gris con columnas de enlaces y tarjetas visuales; cierra al salir, con Esc y al navegar; sin parpadeo.
  2. Hacer scroll hacia abajo y hacia arriba en una pagina larga.
    - expect: La barra gris se oculta al bajar y reaparece al subir sin saltos de contenido.

#### 10.2. G2 Navegacion movil (menu hamburguesa)

**File:** `tests/ui/header-movil.spec.ts`

**Steps:**
  1. Precondicion: ANONIMO, 390px. Abrir el menu hamburguesa, expandir categorias, cerrar; usar buscador de segunda fila.
    - expect: Hoja lateral o desplegable con todas las categorias, scroll interno, cierre con X/Esc/fondo, el fondo no se desplaza, objetivos de 44px.

#### 10.3. G3 Footer, foco global y consola

**File:** `tests/ui/global.spec.ts`

**Steps:**
  1. Recorrer cada ruta publica en ambos viewports con Tab y revisar footer y consola.
    - expect: Skip link (si existe), foco siempre visible, footer con enlaces legales completos, sin errores de consola salvo ruido conocido de Turnstile/dev tools.

### 11. Hallazgos observados

**Seed:** `tests/seed.spec.ts`

#### 11.1. Registro de hallazgos (2026-11-26, dev server localhost:3000)

**File:** `tests/ui/hallazgos.md`

**Steps:**
  1. HAL-01 | / | escritorio 1440 | Las tres pildoras blancas bajo la ilustracion del ojo en el hero aparecen vacias (el texto PWR -2.75 / BC 8.6 / DIA 14.2 existe en el DOM pero no se ve: probable texto claro sobre fondo blanco). | Severidad: media | Sugerencia: dar color de texto oscuro u opticas legibles a las pildoras.
    - expect: Verificado por captura de pantalla.
  2. HAL-02 | /lentes/acuvue-oasys-1-day y /lentes (tarjetas de Acuvue) | escritorio | La imagen principal del producto Acuvue falla: se ve icono de imagen rota con texto alt, y 3 tarjetas del listado /lentes tienen imagen rota. En el home tambien hay 1 imagen rota. | Severidad: alta | Sugerencia: revisar URLs de imagen, agregar fallback/placeholder (onError) y reservar aspect-ratio.
    - expect: Verificado por captura y conteo de img con naturalWidth=0.
  3. HAL-03 | /ruta-inexistente, /lentes/x, /armazones/x, /marcas/x | ambos | La pagina 404 esta en ingles ('404 | This page could not be found.'), sin estilo de marca ni enlaces de salida; el titulo es '404: This page could not be found.' (en rutas de producto) o el titulo generico (en ruta global). | Severidad: alta | Sugerencia: crear not-found.tsx en espanol con CTA a inicio y catalogos.
    - expect: Verificado.
  4. HAL-04 | /recuperar | ambos | La navegacion no alcanza networkidle en 30s (timeout), probable peticion/Turnstile persistente. Con domcontentloaded carga bien. | Severidad: baja | Sugerencia: revisar peticiones en segundo plano; no afecta visualmente.
    - expect: Verificado el timeout; causa sin verificar.
  5. HAL-05 | /login y /registro | ambos | /registro renderiza el mismo h1 'Accede a tu cuenta' y el mismo bloque que /login (solo cambia el subtitulo). Turnstile aparece como caja gris 'Verificando...' que desplaza el boton al cargar. | Severidad: baja | Sugerencia: h1 especifico para registro y reservar altura del widget para evitar layout shift.
    - expect: Verificado por texto y captura movil de /login.
  6. HAL-06 | /lentes y /armazones | movil 390 | Los tres bloques de filtros (Marca, Tipo, Reemplazo) se apilan y ocupan casi toda la primera pantalla; los productos empiezan tras ~600px. Los enlaces de filtro miden 17px de alto. | Severidad: media | Sugerencia: filtros colapsables o en hoja inferior con altura tactil de 40-44px.
    - expect: Verificado por captura y medicion.
  7. HAL-07 | / y /login y /armazones/[slug] | movil 390 | Objetivos tactiles pequenos: puntos del carrusel 24x24, enlaces Ver todo/Ver todas 55x20, enlaces del footer y de la barra de categorias ~20px de alto, enlace Olvidaste tu contrasena 20px, selector de color 1x1 (elemento oculto de radio). | Severidad: media | Sugerencia: min-height 40-44px o padding de toque.
    - expect: Verificado por medicion de bounding boxes.
  8. HAL-08 | / | movil 390 | El hero movil no muestra ilustracion y los puntos del carrusel quedan muy cerca del boton principal (aprox. 20px) y flotando sobre el degradado. | Severidad: baja | Sugerencia: mas espacio inferior antes de los puntos.
    - expect: Verificado por captura.
  9. HAL-09 | /armazones/[slug] y /lentes/[slug] | escritorio | El boton de favoritos (corazon) en la ficha esta aislado bajo el titulo, sin texto visible, y deja un hueco vertical grande; la imagen del armazon queda pequena con caja blanca dentro de un recuadro azul claro. En la ficha de armazon la columna derecha queda vacia bajo el boton Elegir micas. | Severidad: baja | Sugerencia: mover el favorito junto al titulo/precio, usar object-contain sin fondo blanco, completar la columna con detalles del producto.
    - expect: Verificado por captura.
  10. HAL-10 | /cuenta/contrasena | escritorio | El titulo de pestana es el generico 'Blinka - Armazones y lentes de contacto' y no uno propio; /checkout/resultado no tiene h1 en el estado inicial. | Severidad: baja | Sugerencia: metadata y h1 por pagina.
    - expect: Verificado.
  11. HAL-11 | /cuenta, /cuenta/perfil, /cuenta/direcciones, /cuenta/pedidos | movil 390 | La navegacion lateral se convierte en una fila horizontal de pestanas que se extiende mas alla del ancho (elementos li con right > 390); no genera scroll horizontal de pagina, pero sin sugerencia visual de scroll. | Severidad: baja | Sugerencia: indicar el desborde con degradado o hacer que la pestana activa se centre.
    - expect: Verificado por medicion; aspecto visual sin captura.
  12. HAL-12 | /checkout | escritorio | Con sesion, el acordeon contiene texto repetido en el DOM (Direccion de envio, Receta, Envio a, 'Receta ... Aprobada' aparecen duplicados en el texto del main) y el cuerpo inicia con 'Cargando...'. Duplicado visual sin verificar (no se hizo captura). | Severidad: baja | Sugerencia: confirmar visualmente y ocultar con aria-hidden o display none las copias.
    - expect: Parcialmente verificado (solo texto); sin verificar visualmente.
  13. HAL-13 | Todas | escritorio | Sin scroll horizontal en ninguna ruta publica ni de cuenta a 1440 ni a 390 (scrollWidth == innerWidth). Resultado positivo.
    - expect: Verificado.
  14. SIN VERIFICAR: sugerencias de busqueda, mega menu, popover de login, menu hamburguesa movil, configurador de micas paso a paso, carrito anonimo con productos, checkout invitado, formularios de cuenta y validaciones de formularios. La sesion MCP del navegador dejo de responder durante la exploracion.
    - expect: Cubiertos por los escenarios B1, G1, G2, A3, P2, K2, X1 y U2; pendientes de ejecutar.
