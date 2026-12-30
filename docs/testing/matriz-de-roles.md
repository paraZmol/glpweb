# Matriz de roles — qué ve y qué puede cada quien

Fuente: `docs/PLAN.md` (§3 roles, §5.4 datos, fase 2 y paso 2.11). La mantiene el agente
**role-walker**: antes de recorrer la app completa la matriz con las rutas y acciones nuevas, y
después prueba cada celda en la interfaz **y** con el intento directo contra las reglas.

Alcance de hoy: lo construido hasta la fase 2 (cuentas, distribuidoras, aprobación previa), el
catálogo (paso 3.1: datos, reglas y pantallas) y el lado de datos del personal (paso 3.2:
invitaciones, cambios de rol, ayudantes y la nota de la plataforma, con sus pantallas
`/central/personal` y `/unirme` desde el 2026-10-15). Los pedidos, la jornada y los mapas llegan en las fases 4 a 6: sus filas se
agregan con cada paso.

## Cómo leerla

Cada celda dice una de estas cosas:

- `ve` — abre la pantalla y ve su contenido.
- `puede` — la acción termina bien.
- `no ve` — la pantalla existe para otros, pero a este rol le responde como si no existiera
  ("no encontrada") o no le ofrece el elemento.
- `→ ruta` — lo redirige a esa ruta (con aviso si se indica).
- `rechaza` — la acción se intenta y las reglas de seguridad la niegan.
- `—` — no aplica (el rol no puede llegar a ese punto).

Columnas:

| Sigla | Rol | Cuenta de semilla (`tests/seed/data.ts`) |
|---|---|---|
| VI | Visitante, sin sesión | — |
| SV | Sesión sin correo confirmado. **No debería existir**: se ingresa solo con Google, que siempre entrega el correo confirmado. La columna prueba que, si existiera, no obtiene nada | `unverified` |
| ST | Cuenta que ingresó y no aceptó los términos vigentes (así queda toda cuenta tras su primer ingreso) | `noProfile` |
| CL | Cliente (perfil, sin membresía) | `customer` |
| RE | Repartidor de A | `driverA` |
| CE | Central de A | `dispatcherA` |
| DU | Dueño (titular) de A, activa y aprobada | `ownerA` |
| DO | Dueño de **otra** distribuidora (B), frente a lo de A | `ownerB` |
| DS | Dueño de una suspendida (C) o con la prueba vencida (D) | `ownerC`, `ownerD` |
| SA | Super admin de la plataforma | `admin` |

Repartidor y central existen por semilla y, desde el paso 3.2, por invitación aceptada (desde el
2026-10-15 con pantalla: `/central/personal` invita y `/unirme` acepta). Su recorrido se hace con las
cuentas `driverA` y `dispatcherA`; la semilla deja en A una invitación de reparto pendiente
(`SEED_INVITE_CODE`) y dos ayudantes. Una distribuidora "en revisión" se recorre con
`ownerE` y con distribuidoras fundadas por la propia prueba.

Se ingresa solo con Google (PLAN 2.1, 2026-10-12): no hay registro con correo y contraseña, ni
verificación de correo, ni restablecer contraseña. Las cuentas de semilla entran como la
identidad de Google que el emulador simula.

Orden de las guardas (PLAN 2.11): sesión → correo confirmado → términos → rol. Por eso ST va
siempre a `/aceptar-terminos` antes que a cualquier área. SV no tiene un paso que completar: en
cualquier ruta con sesión ve, sin cambiar de dirección, **el aviso** "No pudimos confirmar tu
correo con Google. Cierra sesión e inténtalo de nuevo. Si se repite, o si quieres que eliminemos
esta cuenta, escríbenos desde Contacto y reclamos.", con "Cerrar sesión" como única salida de la
sesión y el enlace a `/contacto` (en las tablas: `ve el aviso`). Ninguna cuenta con una sesión
que no sea de Google con correo verificado lee ni escribe nada propio (reglas, PLAN §11
2026-10-14).

Una sola puerta (PLAN §11, 2026-10-14): el encabezado público ofrece "Ingresar" (y nada en
`/ingresar` ni en `/registro`), y esas dos pantallas no se enlazan entre sí.

## 1. Rutas

`→ ingresar` significa `/ingresar?desde=<ruta>` con "Ingresa para continuar". `→ su área` es
`/inicio` (CL), `/reparto` (RE), `/central` (CE, DU, DO, DS) o `/plataforma` (SA). Desde el
paso 4.7 no es una redirección: la cuenta se queda en la dirección y ve la pantalla "Esta parte no
es para tu cuenta" (403), que dice para quién es la zona y ofrece "Ir a mi inicio" hacia su área.
Solo una cuenta que la distribuidora desactivó sigue siendo redirigida, con su aviso.

Instalable (7.1–7.2), igual para todos los roles: en cualquier ruta, la franja «Hay una versión
nueva de Hornilla.» aparece solo con una versión esperando («Actualizar», «Después»; si hay algo
escrito sin enviar, pregunta antes: «Lo que escribiste y no enviaste se perderá si actualizas
ahora.», con «Seguir editando» y «Actualizar igual»; la pregunta lleva el foco a «Seguir
editando», así un doble Enter no pierde lo escrito, y al tocarlo el foco vuelve al campo que se
editaba o al título de la pantalla). Mientras dice «Actualizando Hornilla…» no ofrece «Después»; si la
actualización se traba dos veces, añade «Si sigue igual, cierra y abre Hornilla.». Al volver al
inicio de su área con una versión esperando, la franja se ve entera aunque antes se hubiera
bajado. En las rutas `/reparto…` sus botones miden 56 px y quedan separados al menos 12 px. En
`/cuenta`, el panel «Instala Hornilla» aparece solo si el navegador permite instalar (Chromium en
Android o escritorio, o los pasos de Compartir en iPhone y iPad) y la app no está ya instalada;
también para el repartidor que cerró la tarjeta de `/reparto` con «Ahora no» o «Entendido» (es su
otra vía para instalar).

Botón «Instalar» en lo público (7.1, §11 2026-12-30), igual para el visitante y todos los roles: en
la cabecera de las páginas públicas (`/`, `/para-distribuidoras`, `/d/{slug}`, textos legales,
`/ingresar`…), junto a «Ingresar» o «Ir a mi cuenta», aparece un botón «Instalar» **solo** si el
navegador permite instalar con su propio diálogo (Chromium en Android o escritorio) y la app no
está instalada; al tocarlo abre ese diálogo. Según el sitio que deja la fila: «Instalar» con ícono
(412 px de visitante y escritorio), solo la palabra «Instalar» (390 px de visitante, 412 px con
sesión), solo el ícono de 44 × 40 px con nombre «Instalar Hornilla» (360 px de visitante, 390 px
con sesión) o nada (360 px con sesión, letra grande); nunca empuja el menú fuera de la pantalla.
El menú de celular (tres rayas) lleva al final «Instalar Hornilla» en palabras mientras se pueda
instalar. En la portada, además,
una tarjeta «Instala Hornilla.» debajo del buscador, con «Instalar» y «Ahora no» (lo cierra para
siempre en ese dispositivo, con la misma marca que la tarjeta de `/reparto`; el botón de la
cabecera sigue). Las tarjetas de la
portada, de `/cuenta` y de `/reparto` **se quedan mientras el diálogo está abierto** («En la
ventana que apareció, toca «Instalar».», con el botón en «Abriendo…») y dicen el resultado: «Listo.»
con «Entendido», o «No se instaló.» con «Cargar de nuevo» (recarga la página, no guarda nada) y
«Ahora no» (en `/cuenta` solo la cierra hasta la próxima oferta). El botón de la cabecera y la
entrada del menú no cuentan resultados: se van en cuanto la persona responde, acepte o cancele
(el navegador ya usó su oferta), y vuelven si el navegador ofrece instalar otra vez. **Foco al
cerrar una tarjeta** («Ahora no», «Entendido»): en la portada, al botón «Instalar» de la cabecera
si se ve y, si no, a «Quiero pedir gas»; en `/cuenta`, al título «Tu cuenta.»; en `/reparto`, al
título de la pantalla (por ejemplo «Sin jornada aprobada.»). Nunca queda en el cuerpo de la
página. Al instalarla, botón y oferta desaparecen sin
recargar; dentro de la app instalada no aparecen nunca. En iPhone y iPad no hay nada en lo
público: los pasos de Compartir siguen solo en `/cuenta` y `/reparto`.

| Ruta | VI | SV | ST | CL | RE | CE | DU | DO | DS | SA |
|---|---|---|---|---|---|---|---|---|---|---|
| `/` portada y buscador | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| `/para-distribuidoras` (3.6) | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| `/terminos`, `/privacidad`, `/cookies`, `/contacto` | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| `/restablecer`, `/verificar-correo` (retiradas el 2026-10-12) | ve "no existe" | ve "no existe" | ve "no existe" | ve "no existe" | ve "no existe" | ve "no existe" | ve "no existe" | ve "no existe" | ve "no existe" | ve "no existe" |
| `/ingresar`, `/registro` (la misma pantalla con otro título: solo "Continuar con Google") | ve | → `/app`, donde ve el aviso | → `/aceptar-terminos` | → su área | → su área | → su área | → su área | → su área | → su área | → su área |
| `/d/{slug}` de una aprobada y activa (A, B) | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| `/d/{slug}` sin aprobar (E) | no ve | no ve | no ve | no ve | no ve | no ve | no ve | no ve | no ve | ve (vista previa) |
| `/d/{slug}` suspendida (C) o vencida (D) | no ve | no ve | no ve | no ve | no ve | no ve | no ve | no ve | ve la suya (vista previa), no ve la otra | ve (vista previa) |
| `/d/{slug}` propia sin aprobar (titular de E) | — | — | — | — | — | — | ve (vista previa "solo tu personal") | — | — | — |
| `/d/{slug}` que no existe | no ve | no ve | no ve | no ve | no ve | no ve | no ve | no ve | no ve | no ve |
| `/app` | → ingresar | ve el aviso | → `/aceptar-terminos` | → `/inicio` | → `/reparto` | → `/central` | → `/central` | → `/central` | → `/central` | → `/plataforma` |
| `/aceptar-terminos` | → ingresar | ve el aviso | ve | → su área | → su área | → su área | → su área | → su área | → su área | → su área |
| `/inicio`, `/pedidos`, `/cuenta` | → ingresar | ve el aviso | → `/aceptar-terminos` | ve | ve | ve | ve | ve | ve | ve |
| `/distribuidora/nueva` | → ingresar | ve el aviso | → `/aceptar-terminos` | ve | ve | ve | ve (hasta 3) | ve (hasta 3) | ve el aviso "por ahora no puedes registrar otra" | ve |
| `/reparto` (4.5, 5.1) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | ve: sin jornada aprobada (no abierta, esperando aprobación, en pausa o rechazada con su motivo) lo dice y lleva a `/reparto/jornada`, y debajo, si el navegador permite instalar y no la cerró antes, la tarjeta «Instala Hornilla en tu celular» (7.1; «Ahora no» o «Entendido» la quita para siempre de `/reparto` en ese dispositivo, y el panel de `/cuenta` sigue ofreciendo instalar; a 360 px, al bajar hasta el final, sus botones quedan por encima de la barra inferior); con jornada aprobada y libre, los pedidos por tomar; con un pedido en mano, ese pedido y ninguna lista | → su área | → su área | → su área | → su área | → su área |
| `/reparto/jornada` (5.1–5.2, mínimo adelantado) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | ve su jornada (esperando, aprobada con la carga que contó la central, rechazada con motivo) y, si no tiene una abierta y la distribuidora se puede escribir, el formulario para abrirla; con la distribuidora en solo lectura, solo el aviso | → su área | → su área | → su área | → su área | → su área |
| `/reparto/catalogo` (3.1) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | ve el catálogo de A en solo lectura (también lo retirado), sin un solo botón | → su área | → su área | → su área | → su área | → su área |
| `/central` | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve (la de A); con la prueba a 7 días o menos, terminada o con pago pendiente, el aviso del plan que lo manda a hablar con la persona titular (9.3a) | ve (la de A); con la prueba a 7 días o menos, terminada o con pago pendiente, el aviso del plan con el botón «Escribir a Hornilla» (→ `/contacto`, 9.3a) | ve (la de B, nada de A) | ve, con aviso de solo lectura (C: el de la suspensión; D: «Tu prueba gratis terminó y tu distribuidora está en solo lectura.») | → su área |
| `/central/ficha` | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve "la edita quien es titular" | ve | ve (la de B) | ve como solo lectura: campos deshabilitados, sin "Guardar cambios", con el aviso | → su área |
| `/central/catalogo` (3.1) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve el de A con "Añadir producto", editar, subir y bajar, quitar y poner a la venta, igual que el titular (PLAN §11, 2026-10-15) | ve el de A con "Añadir producto", editar, subir y bajar, quitar y poner a la venta | ve el de B, nada de A | ve el suyo en solo lectura bajo el aviso, sin botones (vacío: "Todavía no hay productos.") | → su área |
| `/central/personal` (3.2) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve la 403 "Esta parte no es para tu cuenta." en su dirección (sin "Personal" en la navegación ni en "Más") | ve el personal de A, las invitaciones que esperan y los ayudantes, con "Invitar a alguien" | ve el de B, nada de A | ve el suyo en solo lectura bajo el aviso: sin invitar, cambiar ni añadir; solo "Anular" | → su área |
| `/central/vehiculos` (3.3) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve los de A con "Añadir vehículo", editar y "Dejar de usar"/"Volver a usar", igual que el titular | ve los de A con "Añadir vehículo", editar y dejar de usar | ve los de B, nada de A | ve los suyos en solo lectura bajo el aviso, sin botones | → su área |
| `/central/stock` (3.4) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área (sin "Stock" ni "Planta" en su navegación) | ve el stock de A por producto, "Ajustar" con motivo y la bitácora | igual | ve el de B, nada de A | ve el suyo y la bitácora en solo lectura bajo el aviso, sin "Ajustar" | → su área |
| `/central/promociones` (3.5) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve las de A con "Añadir promoción", editar (nombre y alargar), publicar, apagar con pregunta y repetir | igual | ve las de B, nada de A | ve las suyas en solo lectura bajo el aviso, sin botones | → su área |
| `/central/pedidos` (4.4, 4.5; 2026-12-05) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve el tablero de A (los pedidos en curso por estado, con su espera) y, al abrir uno, su contacto, líneas, total y bitácora; "Pedido por teléfono", asignar, pasar a otra persona y cancelar; pestañas «Calificaciones», «Bloqueadas» y «Libreta» (4.9) | igual | ve el de B, nada de A | ve el suyo bajo el aviso, sin "Pedido por teléfono" ni botones que cambien algo | → su área |
| `/central/jornadas` (5.1–5.2 adelantado; 2026-12-05) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve las jornadas de A por aprobar, con la carga contra el stock de planta ("Aprobar salida", "Rechazar") y quién está en reparto | igual | ve las de B, nada de A | ve las suyas bajo el aviso, sin "Aprobar salida" ni "Rechazar" | → su área |
| `/central/jornadas/:id` (5.5, 2026-12-15) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | ve la jornada (vehículo, kilometrajes, estado) y "Esta jornada está por liquidar. La liquida el titular…"; **nunca** efectivo, cobrado por medio, cuadre ni liquidación, ni "Liquidar jornada"; cerrada: "Su liquidación la ven solo el titular y quien repartió." | por liquidar: el formulario de liquidación (llenos y vacíos por producto y efectivo, cada uno junto a lo esperado); cerrada: la liquidación en solo lectura | id de A: "No encontramos esta jornada." | por liquidar: los conteos deshabilitados bajo el aviso, sin "Liquidar jornada" | → su área |
| `/central/reportes` (8.1–8.2, 2026-12-16) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | ve la 403 "Esta parte no es para tu cuenta." (sin "Reportes" en su navegación) | ve la operación de A del rango (pedidos por estado, origen y motivo de cancelación, balones, tiempos, % a tiempo y la tabla por repartidor con calificación); **nunca** un monto (`S/`) ni los botones CSV | lo mismo más ventas por medio de pago, por producto, descuentos, ventas y efectivo por repartidor y "Descargar pedidos (CSV)" / "Descargar jornadas (CSV)" | ve los de B, nada de A | ve los suyos (leer está permitido; los resúmenes no se guardan) | → su área |
| `/central/reportes`: "Imprimir o guardar en PDF" (2026-12-16, impresión del navegador) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | ve la 403 (no llega al botón) | imprime su vista **sin montos**: encabezado con la distribuidora, el rango, la fecha y hora de impresión y "Central"; **ningún `S/`** en la hoja | imprime todo, con montos; encabezado con "Titular". La hoja va en blanco y negro aunque la pantalla esté oscura, sin navegación, selector de rango, botones ni avisos; pie "Hornilla" y número de página | imprime lo de B, nada de A | imprime (leer está permitido) | → su área |
| `/reparto/vehiculos` (3.3) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | ve los de A en solo lectura, sin un solo botón | → su área | → su área | → su área | → su área | → su área |
| `/reparto/promociones` (3.5) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | ve las activas y programadas de A en solo lectura, sin un solo botón | → su área | → su área | → su área | → su área | → su área |
| `/reparto/stock` (3.4) | — | — | — | — | página 404: la ruta no existe | — | — | — | — | — |
| `/unirme#d=…&c=…` (3.2) | → `/ingresar?desde=%2Funirme` con el fragmento y "Ingresa con la cuenta de Google con la que te invitaron: así vemos tu invitación." (2026-11-21; también al volver de "Cambiar de cuenta") | ve el aviso | → `/aceptar-terminos`, y al aceptar vuelve a `/unirme` con el fragmento | ve la invitación ("Gas Demo Norte te invita como repartidor.", "Te invita A. Dueña", en el color de la distribuidora; una invitación anterior al 2026-10-15 sin esas dos cosas) y "Unirme", con "¿No es tu cuenta? Cambiar de cuenta" bajo "Entras como" y "Cambiar de cuenta" en la cabecera (2026-11-21, en lugar de "Salir") | de A: "Ya formas parte de Gas Demo Norte." con "Ir a mi panel"; de otra: ve y puede unirse | igual que RE | igual que RE | ve y puede unirse a A | ve; al unirse a C o D lo rechaza con el mensaje de la distribuidora que no puede sumar personal | ve y puede unirse |
| `/unirme` sin fragmento o con un código de otra forma | — | ve el aviso | → `/aceptar-terminos` | ve "Abre otra vez el enlace de tu invitación." (recargada o enlace cortado) con "Si ya te uniste, toca Ir a mi inicio." (desde el 2026-12-23) | igual | igual | igual | igual | igual | igual |
| `/plataforma` y sus cuatro listas (`?estado=`: en revisión, `aprobadas`, `por-vencer` desde la 9.1a, `suspendidas`) | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | → su área | → su área | → su área | → su área | ve; en «Pruebas por vencer» (9.1a, 2026-12-20) cada fila dice «Quedan N días», «Queda 1 día», «Terminó hoy», «Terminó ayer» o «Terminó hace N días» y debajo «Termina el [fecha]» o «Terminó el [fecha]» (2026-12-21), en el orden en que terminan |
| `/plataforma/altas/{id}` | → ingresar | ve el aviso | → `/aceptar-terminos` | → su área | → su área | → su área | → su área | → su área | → su área | ve, bajo la lista a la que pertenece (y "no existe" si el id no existe) |
| `/d/{slug}/pedir` de una aprobada y activa que toma pedidos (4.2; solo con el interruptor de lanzamiento abierto: cerrado, todos ven "Los pedidos todavía no están abiertos." y ningún formulario) | ve el formulario y "Ingresar para pedir" (sin botón de enviar) | ve el formulario sin poder enviar | → `/aceptar-terminos` | ve y puede pedir | ve y puede pedir | ve y puede pedir | ve y puede pedir | ve y puede pedir | ve y puede pedir | ve y puede pedir |
| `/d/{slug}/pedir` sin aprobar (E), suspendida (C) o vencida (D), o que no existe | no ve ("Esta distribuidora no existe.") | no ve | no ve | no ve | no ve | no ve | no ve | no ve | la suya: "{nombre} no está recibiendo pedidos ahora." sin botón de enviar; la otra, no ve | no ve |
| `/pedidos` (4.6, historial propio: en curso primero, "Ver más") | → ingresar | ve el aviso | → `/aceptar-terminos` | ve sus pedidos | ve los suyos como cliente (no los que reparte) | igual | igual | igual | igual | igual |
| `/pedidos/{id}?d={slug}` de un pedido **propio** (confirmación, seguimiento, cancelar, calificar, pedir lo mismo) | → ingresar | ve el aviso | → `/aceptar-terminos` | ve | ve | ve | ve | ve | ve | ve |
| `/pedidos/{id}?d={slug}` de un pedido **de otra persona** (también de su propia distribuidora: el personal tiene sus pantallas en 4.4 y 4.5) | → ingresar | ve el aviso | → `/aceptar-terminos` | ve "No encontramos este pedido.", sin dato del pedido ni botones | igual | igual | igual | igual | igual | igual |
| `/pedidos/{id}` sin `?d=` o con una distribuidora que no es la del pedido | → ingresar | ve el aviso | → `/aceptar-terminos` | ve "No encontramos este pedido." | igual | igual | igual | igual | igual | igual |
| Cualquier otra ruta | ve "no existe" con "Ingresar" | ve "no existe" con "Ir a mi inicio" | igual | igual | igual | igual | igual | igual | igual | igual |

## 2. Acciones en pantalla

| Acción | VI | SV | ST | CL | RE | CE | DU | DO | DS | SA |
|---|---|---|---|---|---|---|---|---|---|---|
| Buscar distribuidoras por ubicación o coordenadas | puede | puede | puede | puede | puede | puede | puede | puede | puede | puede |
| Ver en el buscador solo aprobadas y activas | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| Llamar o escribir por WhatsApp a una distribuidora | puede | puede | puede | puede | puede | puede | puede | puede | puede | puede |
| Ingresar con "Continuar con Google" (la primera vez crea la cuenta; conserva el destino `desde`) | puede | — | — | — | — | — | — | — | — | — |
| Ingresar o registrarse con correo y contraseña · restablecer la contraseña · verificar el correo | no ve (no existe) | no ve | no ve | no ve | no ve | no ve | no ve | no ve | no ve | no ve |
| Cerrar la ventana de Google sin elegir cuenta | ve "Se canceló el ingreso." en 1–2 s y el botón vuelve a poder pulsarse; el mensaje se borra al intentarlo otra vez | — | — | — | — | — | — | — | — | — |
| Eliminar la cuenta antes de aceptar ("No quiero continuar: eliminar mi cuenta") | — | no ve (solo puede cerrar sesión) | puede (sin perfil; puede volver a entrar con la misma cuenta de Google) · → `/contacto` (con perfil: "No acepto: pedir que eliminen mi cuenta") | — | — | — | — | — | — | — |
| Pulsar dos veces "Continuar con Google" | abre una sola ventana | — | — | — | — | — | — | — | — | — |
| Confirmar el nombre que entrega Google, añadir el celular y aceptar términos y privacidad (crea el perfil) | — | — | puede (conserva el destino `desde`, también tras recargar `/aceptar-terminos`) | — | — | — | — | — | — | — |
| Aceptar en una pestaña con otra pestaña abierta en `/aceptar-terminos` | — | — | la otra pestaña sale de `/aceptar-terminos` hacia su destino (al momento en el mismo navegador; desde otro dispositivo, al volver a la pestaña) | — | — | — | — | — | — | — |
| Cambiar de cuenta en la misma pestaña (cerrar sesión e ingresar con otra) | — | — | no ve nada de la anterior | igual | igual | igual | igual | igual | igual | igual |
| Editar nombre y celular en `/cuenta` | — | — | — | puede | puede | puede | puede | puede | puede | puede |
| Descargar mis datos en `/cuenta` (10.2b-a, 2026-12-29): panel «Copia de tus datos» con enlace a la Política de privacidad; «Descargar mis datos» guarda `hornilla-mis-datos-AAAA-MM-DD.json` (día de Perú) con lo propio y nada de otra persona, y dice «Descargaste …» con los avisos de tope si los hay; un toque a la vez (mientras tanto, «Preparando tu archivo. Puede tardar unos segundos.»); sin conexión el botón se apaga con su aviso; si falla, el mensaje y «Reintentar» | — | — | — | puede (sus pedidos) | puede (además sus jornadas y liquidaciones) | puede (además sus ajustes de stock) | puede (además lo de las distribuidoras que fundó) | puede (lo suyo) | puede (también en solo lectura: solo lee) | puede |
| Cambiar el correo en `/cuenta` | — | — | — | no ve | no ve | no ve | no ve | no ve | no ve | no ve |
| Cerrar sesión (borra lo guardado en el dispositivo) | — | puede | puede | puede | puede | puede | puede | puede | puede | puede |
| Registrar una distribuidora (4 pasos; Atrás y Adelante del navegador recorren los pasos; salir con "Salir" y volver conserva lo escrito; otra cuenta en la misma pestaña no ve nada de la anterior) | — | — | — | puede | puede | puede | puede (tope 3) | puede (tope 3) | no ve (bloqueado) | puede |
| Ver el estado de la ficha y la nota de la plataforma en `/central` (en vivo: cambia sin recargar) | — | — | — | — | — | ve | ve | ve lo suyo | ve | — |
| Copiar el enlace público | — | — | — | — | — | puede | puede | puede lo suyo | no ve | — |
| Editar la ficha pública (`/central/ficha`) | — | — | — | — | — | no ve | puede | puede la suya; rechaza la de A | rechaza (solo lectura) | — |
| Catálogo (3.1, pantalla): añadir un producto, editar sus precios, subir y bajar, quitar o volver a poner a la venta en `/central/catalogo` | — | — | — | — | no ve | puede (desde 2026-10-15) | puede | puede en la suya | no ve (solo lectura) | — |
| Catálogo: guardar un balón completo que no cuesta más que la recarga | — | — | — | — | — | — | ve el error en el campo, no se guarda | ve el error en el campo | — | — |
| Catálogo: con 30 productos (también retirados) | — | — | — | — | — | — | ve el tope en lugar de "Añadir producto" | igual | — | — |
| Barra del celular de la oficina (2026-12-15): una sola barra con Monitor, Pedidos, Jornadas, Más y Cuenta (sin pestañas arriba); "Más" abre un panel con Catálogo, Promociones, Stock, Vehículos y, solo al titular, Personal; el destino actual se marca con "estás aquí"; Escape, Tab fuera del panel y tocar fuera lo cierran sin tocar la página de detrás. En el repartidor: Reparto, Jornada, Catálogo (Precios), Vehículos y Cuenta. En `/cuenta` la barra es la de cliente (Inicio, Pedidos, Central, Cuenta); en escritorio cada pantalla tiene su entrada | — | — | — | — | ve su barra de repartidor | ve la barra de oficina sin Personal | ve además Personal en "Más" | ve la suya | ve la suya | — |
| Vehículos (3.3): añadir, editar, "Dejar de usar"/"Volver a usar" en `/central/vehiculos` (sin pregunta; aviso si la placa ya la tiene otro; doble clic guarda uno) | — | — | — | — | no ve (`/reparto/vehiculos`, sin un botón) | puede | puede | puede en la suya | no ve (solo lectura bajo el aviso) | — |
| Vehículos: guardar vacío, con nombre de espacios, capacidad 0, 1000 o con decimales | — | — | — | — | — | ve el error en el campo, no se guarda (todos los que faltan a la vez) | igual | — | — | — |
| Stock (3.4): "Ajustar" con motivo (conteo físico como total, proveedor, dañado, otro con nota) en `/central/stock`; bitácora con autor y filtro por producto | — | — | — | — | no ve | puede | puede | puede en la suya | no ve "Ajustar" (solo lectura bajo el aviso) | — |
| Stock: conteo físico con la pantalla atrasada (otra persona ajustó ese producto con el formulario abierto) | — | — | — | — | — | no se guarda: la pantalla avisa "El stock cambió mientras contabas", muestra lo que figura ahora y pide contar otra vez; el conteo siguiente queda como total | igual | — | — | — |
| Stock: dejarlo bajo cero, más de 9999 de una vez, "otro" sin nota o con nota de espacios | — | — | — | — | — | ve el error, no se guarda | igual | — | — | — |
| Promociones (3.5): "Añadir promoción" con plantilla, vista previa y "Dejas de cobrar…"; publicar o guardar sin publicar; editar (nombre y alargar); apagar con pregunta ("Sí, apagarla"); repetir | — | — | — | — | no ve (`/reparto/promociones`, activas y programadas, sin un botón) | puede | puede | puede en la suya | no ve (solo lectura bajo el aviso) | — |
| Promociones: nombre o condiciones con urgencia inventada ("Últimas unidades", "hasta agotar stock"), sin nombre, sin producto, rebaja de 0 o mayor que el precio | — | — | — | — | — | ve el error en el campo, no se publica; la rebaja que alcanza el precio se avisa al escribirla, con el máximo, y sin vista previa | igual | — | — | — |
| Promociones: otra activa para el mismo producto y forma de venta | — | — | — | — | — | ve "El cliente verá solo la que le deja el menor precio." | igual | — | — | — |
| "Atrás" del navegador con el formulario de vehículo, de ajuste o de promoción abierto | — | — | — | — | — | lo cierra y queda en la pantalla, como el catálogo | igual | — | — | — |
| Ver en `/d/{slug}` de A sus productos a la venta, en su orden, con "Recarga S/ X" y, si lo vende, "Balón completo S/ Y" (sin botón de pedir) | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| Ver en el buscador el "Recarga 5 kg desde S/ 38.00" de cada distribuidora (la recarga a la venta más barata con su peso, desde el 2026-10-15; sin productos, sin precio) y "recarga 5 kg desde" bajo la portada de `/d/{slug}` | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| Buscador por dirección en `/` y `/inicio` (4.8, 2026-12-22): «¿En qué dirección estás?» con «Buscar» y resultados tocables; «Usar mi ubicación»; «Marcar en el mapa» y dentro «Tengo las coordenadas»; «Cambiar» y «Olvidar esta ubicación». Lo elegido queda solo en el dispositivo (redondeado, con su texto); sin datos ni reglas nuevas | puede (en `/`) | puede (en `/`) | puede (en `/`) | puede | puede (en `/`) | puede (en `/`) | puede (en `/`) | puede (en `/`) | puede (en `/`) | puede (en `/`) |
| Ver en `/d/{slug}` de A el enlace "Libro de Reclamaciones" con su dominio a la vista ("· example.com"; otra pestaña; solo si la distribuidora lo dio; B no lo tiene; 2026-10-16) | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| "Carga tu catálogo" en `/central`: enlace al catálogo, hecha con un producto a la venta | — | — | — | — | — | no ve | ve | ve la suya | ve "Ver catálogo" | — |
| Cambiar nombre, teléfono, WhatsApp, dirección o ubicación de la planta de una aprobada | — | — | — | — | — | no ve | puede, con pregunta antes de guardar; vuelve a revisión y deja de verse en el buscador y en `/d/{slug}` | — | rechaza | — |
| Cambiar radio, horario o color de una aprobada | — | — | — | — | — | no ve | puede, sin volver a revisión | — | rechaza | — |
| Poner, cambiar o quitar el enlace del Libro de Reclamaciones virtual en `/central/ficha` (solo `https://`; 2026-10-15) | — | — | — | — | — | no ve | puede, sin volver a revisión; un enlace que no empieza con https:// ve el error en el campo | puede en la suya | rechaza | — |
| Enviar la corrección sin cambiar nada ("Corregir mis datos") | — | — | — | — | — | no ve | ve "No cambiaste nada todavía"; nada se marca | — | rechaza | — |
| Elegir otra de sus distribuidoras en el selector (cabecera) | — | — | — | — | — | — | puede; con la ficha a medio editar descarta lo escrito y no guarda nada en la otra | — | — | — |
| Registrar una cuarta distribuidora | — | — | — | — | — | — | ve "Ya registraste 3 distribuidoras" en `/cuenta` y en `/distribuidora/nueva` | — | — | — |
| Personal (3.2): invitar central o reparto en `/central/personal` (correo opcional, recomendado) y ver el enlace listo; "Compartir por WhatsApp" con "Se abrirá WhatsApp: elige el chat de la persona y envía." (`wa.me/?text=`; si el equipo tiene menú de compartir, el botón es "Compartir enlace" y abre ese menú; 2026-11-21) y "Copiar enlace"; cada invitación dice cuándo se creó ("Creada hoy, 6:29 p. m.") antes de "Vence el…" | — | — | — | — | — | no ve | puede | puede en la suya | no ve (solo lectura) | — |
| Personal: invitar a un titular (con su correo de Google) | — | — | — | — | — | no ve | puede solo quien fundó (un co-titular no ve "Titular" entre los roles) | igual en la suya | no ve | — |
| Personal: anular una invitación que espera (pregunta antes) | — | — | — | — | — | no ve | puede | puede en la suya | puede | — |
| Personal: cambiar el rol de otro, desactivarlo o reactivarlo (pregunta antes de desactivar y reactivar) | — | — | — | — | — | no ve | puede con central y reparto; con otro titular solo quien fundó; nunca consigo ni con quien fundó (sin botones en esas filas) | igual en la suya | no ve | — |
| Personal: ayudantes — añadir, renombrar, activar y desactivar (tope 30) | — | — | — | — | — | no ve | puede | puede en la suya | no ve | — |
| Unirse con un enlace vigente en `/unirme` (desde el 2026-12-23, tras «Unirme» queda el esqueleto «Entrando a tu panel» hasta que carga el panel; a los 10 s, «Ya te uniste. Está tardando por la señal.» con «Reintentar»; nunca «Ya formas parte»; si la conexión cae entre el alta y la relectura de las membresías, el panel dice «No pudimos cargar tu cuenta.» con «Reintentar», que al volver la red entra al panel: nunca «Esta parte no es para tu cuenta.») | — | — | puede tras aceptar los términos | puede: entra al área de su rol con esa distribuidora elegida | puede en otra distribuidora | igual | igual | puede | rechaza en C o D (aviso en la tarjeta) | puede |
| Abrir un enlace vencido, usado, anulado, atado a otro correo o que no existe (2026-10-16: atado a otro correo y que no existe dicen lo mismo; desde el 2026-11-21, "Esta invitación no es para esta cuenta." con "Estás con {correo}…", el botón principal "Ingresar con otra cuenta de Google" y el enlace "Ir a mi inicio"; tras leerlo, `/unirme` quita el fragmento de la barra de direcciones) | — | — | — | ve "Esta invitación venció." / "ya se usó." / "fue anulada." / "no es para esta cuenta." (con su correo e "Ingresar con otra cuenta de Google") | igual | igual | igual | igual | igual | igual |
| Perder el acceso con el panel abierto porque su titular lo desactivó | — | — | — | — | → `/inicio` al momento, con el aviso "Ya no tienes acceso a {distribuidora}: te desactivaron en su personal…" | igual | — | — | — | — |
| Ver al momento un cambio del catálogo hecho en otra pantalla (otra pestaña, la central, el titular) | — | — | — | — | ve al volver a la pantalla, sin recargar | ve al volver a la pantalla, sin recargar | ve al volver a la pantalla, sin recargar | — | — | — |
| Reordenar el catálogo con la pantalla atrasada (otra persona lo reordenó un momento antes) | — | — | — | — | — | conserva lo que hizo la otra persona: el paso se da sobre el orden guardado y ve "El catálogo cambió en otra pantalla… Revisa el orden." | igual | — | — | — |
| Ver en `/central/personal`, sin recargar, a quien acaba de unirse y que su invitación ya no espera | — | — | — | — | — | — | ve al volver a la pantalla (por ejemplo, tras compartir el enlace por WhatsApp) | igual | — | — |
| Anular desde una pantalla atrasada una invitación que ya se usó | — | — | — | — | — | — | ve "Esa invitación ya se usó: desactiva a la persona si ya no debe entrar." y la invitación sale de la lista | igual | — | — |
| "Ingresar con otra cuenta de Google" desde "Esta invitación no es para esta cuenta." (antes "Cerrar sesión"), o "Cambiar de cuenta" en la cabecera o bajo "Entras como" de una invitación vigente | — | — | — | vuelve a `/ingresar?desde=%2Funirme#…` con el enlace, para entrar con la cuenta correcta | igual | igual | igual | igual | igual | igual |
| Ver "Cambios pedidos" en `/central` cuando hay nota | — | — | — | — | — | ve el estado y "La nota de Hornilla con el detalle la ve quien registró la distribuidora…" | quien fundó ve la nota; un co-titular, el mismo aviso que la central | — | — | — |
| Ver que la distribuidora quedó suspendida, con el panel abierto | — | — | — | — | ve, sin recargar (aviso: no depende de quien reparte, que avise a su titular) | ve, sin recargar | ve, sin recargar | — | — | — |
| Perder el rol con el panel abierto (cambia de rol, se desactiva o baja de titular; desde la 4.7, en `/central/pedidos` y demás pantallas la dirección no cambia y se lee la 403) | — | — | — | — | → su área nueva, con aviso | → su área nueva, con aviso (o la 403 en su dirección) | la ficha pasa a "la edita quien es titular" | — | — | — |
| Corregir RUC, razón social o registro tras una nota | — | — | — | — | — | no ve | puede (quien fundó) | — | rechaza | — |
| Abrir las listas y la ficha de revisión | — | — | — | no ve | no ve | no ve | no ve | no ve | no ve | puede |
| Aprobar · Pedir cambios (nota) · Suspender · Reactivar | — | — | — | no ve | no ve | no ve | no ve | no ve | no ve | puede |
| «Activar plan» (en prueba o con pago pendiente) y «Marcar pago pendiente» (con plan activo), con su pregunta, en `/plataforma/altas/{id}` (9.2a, 2026-12-20); «Reactivar» queda solo para una suspendida. Con la prueba terminada o un pago pendiente, «Activar plan» es la acción principal; «Marcar pago pendiente» y «Suspender» se ven como acciones delicadas y su pregunta empieza en «Cancelar»; cada pregunta dice lo que cambia según el estado (2026-12-21) | — | — | — | no ve | no ve | no ve | no ve | no ve | no ve | puede; si otra persona cambió el estado mientras decidía, ve «El estado de esta distribuidora cambió mientras decidías. Revisa cómo está ahora.» y no se cambia nada |
| Ver en `/central` el aviso del plan (9.3a; forma del 2026-12-21): prueba a 7 días o menos, terminada o con pago pendiente; sin montos, precios ni formas de pago; no se cierra; región «Aviso de tu plan» | — | — | — | — | no ve (`/reparto` no lo muestra) | ve sin chip la prueba que termina (con la prueba terminada, el chip «Prueba terminada»; con pago pendiente, «Solo lectura») y, en negrita, «La prueba gratis termina el [24 de diciembre de 2026].» (o «termina hoy.» / «termina mañana.») / «La prueba gratis terminó y tu distribuidora está en solo lectura.» / con pago pendiente, «Tu distribuidora está en solo lectura por su plan con Hornilla.» (nunca «pago pendiente»); la lista «No recibe pedidos» · «No aparece en el buscador ni en su enlace» · «No se pueden cambiar sus datos»; y «Para seguir operando, habla con la persona titular de tu distribuidora.», sin botón | ve sin chip la prueba que termina (con la prueba terminada, el chip «Prueba terminada»; con pago pendiente, «Pago pendiente») y, en negrita, «Tu prueba gratis termina el [24 de diciembre de 2026].» / «Tu prueba gratis terminó y tu distribuidora está en solo lectura.» / «Hay un pago pendiente de tu plan y tu distribuidora está en solo lectura.»; la misma lista; «Para activar el plan, escribe a Hornilla.» y el botón «Escribir a Hornilla» (→ `/contacto`) | ve lo de B, nada de A | D lo ve (prueba terminada); C no: ve el de la suspensión | — |
| Aprobar una ficha que su titular editó con la revisión abierta | — | — | — | — | — | — | — | — | — | rechaza, con aviso; puede tras "Ya revisé los datos nuevos" (y vuelve a rechazar si llega otra edición después) |
| Decidir a la vez que otro super admin (dos sesiones en la misma ficha) | — | — | — | — | — | — | — | — | — | puede; la otra pantalla se actualiza sola |
| Cargar más de 20 en cada lista ("Cargar más") | — | — | — | — | — | — | — | — | — | puede, sin repetidos; la lista vuelve a 20 al abrir una ficha |
| Abrir Reparto / Central / Plataforma desde `/cuenta` | — | — | — | no ve | ve Reparto | ve Central | ve Central | ve Central | ve Central | ve Plataforma |
| Hacer un pedido en `/d/{slug}/pedir` (productos, dirección, contacto; un pedido en curso por distribuidora) | no ve ("Ingresar para pedir") | no puede | no puede (→ términos; las reglas lo rechazan) | puede | puede | puede | puede | puede | no ve (la suya no toma pedidos) | puede |
| Hacer un pedido con la distribuidora suspendida a mitad del formulario | — | — | — | no se envía, lo dice en español y no queda pedido | — | — | — | — | — | — |
| Cancelar el pedido propio pendiente (con pregunta); con un repartidor ya asignado o cancelado en otra pestaña | — | — | — | puede; si ya cambió, la pantalla se pone al día y lo dice | igual | igual | igual | igual | igual | igual |
| Calificar la entrega de un pedido propio entregado (una vez; la pregunta es por el trato de quien lo llevó y dice que esa persona no la ve; quien hizo esa entrega y la pidió para sí no ve la pregunta, 2026-12-14) · "Pedir lo mismo" (vuelve a leer productos y precios; nunca envía) | — | — | — | puede | puede | puede | puede | puede | puede | puede |
| Jornada (5.1): abrir en `/reparto/jornada` con vehículo en uso, ayudante (opcional y solo si el vehículo es camión), balones llenos por producto (hasta 6 productos) y kilometraje; "Pedir salida" | — | — | — | — | puede (queda "Espera aprobación"; con una jornada abierta no ve el formulario) | no ve | no ve | no ve | no ve | — |
| Jornada: enviar sin vehículo o sin kilometraje, con más balones de los que caben, con más de 6 productos o con un kilometraje que no es número | — | — | — | — | ve el error en su campo, no se envía; el ayudante solo aparece con camión | — | — | — | — | — |
| Jornada: ver la respuesta de la central ("Actualizar" y al volver a la pestaña; no es en vivo) | — | — | — | — | aprobada: ve la carga aprobada (y que "la central contó otras cantidades" si cambió); rechazada: ve el motivo y "Pide otra salida" | no ve | no ve | no ve | no ve | — |
| Pedidos por tomar en `/reparto` (4.5): productos, total, zona a unos N km de la planta, tiempo prometido y antigüedad; "Actualizar" y al volver a la pestaña | — | — | — | — | ve con jornada aprobada y libre; **nunca** nombre, celular ni dirección (decisión del usuario, 2026-11-22 (d)) | no ve (su pantalla es la del paso 4.4) | no ve | no ve | no ve | — |
| Aceptar un pedido pendiente ("Aceptar") | — | — | — | — | puede con jornada aprobada y libre; con la distribuidora en solo lectura no ve el botón; sin conexión lo ve deshabilitado con el aviso | no ve | no ve | no ve | no ve | — |
| Aceptar el mismo pedido dos repartidores a la vez | — | — | — | — | uno lo recibe; el otro lee "Otro repartidor tomó este pedido antes que tú." y su lista se actualiza | — | — | — | — | — |
| Pedido en curso (4.5): ver nombre, celular ("Llamar" y "WhatsApp"), dirección, referencia, "Cómo llegar" (enlace al mapa del celular con el pin), productos y total | — | — | — | — | ve solo mientras el pedido es suyo (asignado, en camino, llegó); lo pierde al entregar | no ve | no ve | no ve | no ve | — |
| Avanzar el pedido en mano: "Voy en camino" → "Llegué" → "Entregado · S/ total" con el cobro (efectivo con "Justo", billetes y vuelto calculado; Yape; Plin) | — | — | — | ve el cambio al actualizar su pedido | puede, un botón por paso; entregar exige elegir cómo pagó y el monto es el total congelado | no ve | no ve | no ve | no ve | — |
| Cobrar con Yape o Plin (PLAN §11, 2026-12-16): solo si la distribuidora puso número de Yape o Plin en su ficha; sin número, solo efectivo | — | — | — | — | con número elige Efectivo, Yape o Plin; sin número no ve Yape ni Plin, y si los manda igual (SDK) se rechaza y lee "Esta distribuidora no puso un número de Yape o Plin. Cobra en efectivo." | no ve | no ve | no ve | no ve | — |
| Entregar con efectivo menor al total o más de S/ 200 por encima | — | — | — | — | ve el error en la pantalla, no se entrega | — | — | — | — | — |
| Cancelar el pedido en mano | — | — | — | — | no ve el botón (el dominio solo deja cancelar a la central y al titular); ve "¿Problemas? Llama a la central" | no ve (su pantalla es la del paso 4.4) | no ve | no ve | no ve | — |
| Jornada y pedidos con la distribuidora suspendida o en solo lectura | — | — | — | — | ve el aviso; sin "Pedir salida", sin "Aceptar" y sin botones del pedido en mano (con el aviso que dice por qué) | — | — | — | — | — |
| Abrir jornada o aceptar un pedido de una distribuidora que no es la suya | — | — | — | — | rechaza (reglas por distribuidora) | — | — | rechaza | — | — |
| Cancelar, calificar o repetir el pedido **de otra persona** | — | — | — | no ve (la pantalla no existe para él) | no ve | no ve | no ve | no ve | no ve | no ve |
| Enviar el formulario de pedido vacío, con nombre de espacios o de 400 letras, con celular corto o con emojis | — | — | — | ve el error en el campo, no se envía; los emojis y espacios sobrantes se guardan recortados | igual | igual | igual | igual | igual | igual |
| Pedidos de la central (4.4, 4.5, 2026-12-05): "Pedido por teléfono" (nombre y celular de quien llama, dirección con referencia, pin obligatorio —se marca en el mapa o se busca la dirección—, productos hasta 99 balones) en `/central/pedidos`; también con la distribuidora todavía sin aprobar | — | — | — | — | no ve (la ruta lo lleva a su área) | puede | puede | rechaza en otra distribuidora | no ve (solo lectura bajo el aviso) | — |
| Pedido por teléfono: enviarlo vacío, sin nombre, sin pin ("Marca dónde se entrega…") o con celular que no es de 9 dígitos, o con más de 99 balones | — | — | — | — | — | ve el error en el campo, no se registra | igual | — | — | — |
| Pedido por teléfono fuera de la zona de reparto | — | — | — | — | — | puede: se registra y dice "Fuera de tu zona" | igual | — | — | — |
| Pedido por teléfono: lo escrito se conserva al abrir otro pedido, al ir atrás o al cambiar de pantalla; "Descartar" (con algo escrito) y esos caminos preguntan "¿Descartar este pedido?" | — | — | — | — | no ve | puede | puede | — | no ve (solo lectura) | — |
| Tablero vivo (`/central/pedidos`, `/central/jornadas`): un pedido o una jornada nuevos o cambiados aparecen sin recargar mientras la pestaña está visible; si se lee otro pedido, "Hay N pedidos nuevos" espera sin mover nada | — | — | — | — | no ve | puede | puede | ve solo los de B | ve (solo lectura) | — |
| Bloquear la cuenta de un pedido de la **app** ("Bloquear cuenta", pregunta que explica el efecto, motivo opcional de hasta 200); un pedido por teléfono no lo ofrece | — | — | — | no ve | no ve | puede | puede | rechaza en A | puede (también en solo lectura) | rechaza |
| Desbloquear una cuenta (en el pedido o en la lista "Cuentas bloqueadas") | — | — | — | no ve | no ve | puede | puede | rechaza en A | botón deshabilitado con el motivo; rechaza | rechaza |
| Ver la lista "Cuentas bloqueadas" de `/central/pedidos` (nombre del contacto del pedido, motivo, fecha; "Cuenta eliminada" si la cuenta se borró) | — | — | — | no ve | no ve (no ve la ruta) | ve | ve | ve la de B, nada de A | ve bajo el aviso | — |
| Ver la pestaña "Calificaciones" de `/central/pedidos` (estrellas, nombre de quien entregó, número de pedido, fecha; aviso con 1 o 2 estrellas; a nadie le salen las de las entregas que hizo cuando repartía, 2026-12-14) (2026-12-13) | — | — | — | no ve | no ve (no ve la ruta ni ninguna calificación, tampoco las de sus entregas) | ve | ve | ve la de B, nada de A | ve | — |
| Libreta de clientes (4.9, 2026-12-21): ver la pestaña «Libreta» de `/central/pedidos` (fichas de la más reciente a la más antigua, hasta 50, con «Con punto»/«Sin punto»; buscar por celular: nueve dígitos buscan en toda la libreta, menos filtran la lista; una ficha sin pedidos hace más de un año sale marcada con «Si ya no te pide, bórrala.») | — | — | — | no ve | no ve (no ve la ruta) | ve | ve | ve la de B, nada de A | ve bajo el aviso, cada ficha con «Ver» | no ve (403; las reglas rechazan) |
| Libreta: crear una ficha (desde «No hay ficha para …» de la búsqueda), editarla (nombre, dirección, referencia, pin con búsqueda o mapa, sin «Usar mi ubicación») y borrarla con pregunta («¿Borrar a … de la libreta?» → «Borrar de la libreta») | — | — | — | no ve | no ve | puede | puede | rechaza en A | no ve (campos deshabilitados, sin «Guardar ficha» ni «Borrar») | no ve (403; las reglas rechazan) |
| Pedido por teléfono con la libreta (4.9): un celular con ficha avisa «Este número está en la libreta. Pide a la persona…» y ofrece «Usar los datos de …» (si ya había algo escrito distinto, pregunta antes de reemplazarlo); casilla «Guardar en la libreta de clientes» siempre desmarcada al empezar, con el guion para preguntar | — | — | — | — | no ve | puede | puede | — | no ve (sin pedido por teléfono) | — |
| Repartidor en la puerta (4.9): «Estoy en la puerta: guardar este punto» solo con un pedido **telefónico** suyo en «Llegaste» cuyo celular tiene ficha; de un solo toque, con el texto fijo debajo que dice para qué antes de que el navegador pida el GPS, una sola lectura; «Ir al punto guardado» junto a «Cómo llegar» si el punto guardado no es el pin del pedido. En un pedido de la app no hay ni botón ni enlace | — | — | — | no ve | puede | no ve | no ve | — | no ve (solo lectura: sin botón) | — |
| Pedir desde la app a una distribuidora que bloqueó la cuenta | — | — | — | ve "No pudimos enviar tu pedido…" (sin decir que está bloqueada); por teléfono sí lo atienden | — | — | — | — | — | — |
| Asignar un pedido pendiente a un repartidor, o pasar uno asignado a otro (pide el motivo) | — | — | — | — | no ve | puede, solo a quien tiene la jornada aprobada y libre y balones para todo el pedido; los demás salen marcados y no se eligen | igual | rechaza en A | no ve | — |
| Cancelar un pedido en curso con un motivo de la lista ("Otro motivo" pide nota de hasta 200) y pregunta antes; el cliente lee el motivo en su pedido | — | — | — | ve el motivo en su pedido | no ve | puede | igual | rechaza en A | no ve | — |
| Actuar sobre un pedido que otra persona ya cambió | — | — | — | — | — | ve el aviso en español, el tablero se lee otra vez y el pedido sale del panel | igual | — | — | — |
| Jornadas (5.2 adelantado, 2026-12-05): aprobar una salida (puede contar menos de lo pedido; descuenta el stock de planta en la misma operación) o rechazarla con motivo | — | — | — | — | no ve (no ve la ruta) | puede | puede | rechaza en A | no ve (solo lectura bajo el aviso) | — |
| Jornadas: aprobar una carga que la planta no cubre | — | — | — | — | — | ve "En planta faltan N." y el botón queda deshabilitado | igual | — | — | — |
| Jornadas (5.3, 2026-12-15): pausar a un repartidor en reparto (pregunta antes: "[Nombre] dejará de recibir pedidos nuevos hasta que se reanude. Termina el pedido que lleva.") y reanudarlo | — | — | — | — | (lo suyo va con sus pantallas, `fase-5/pantallas-reparto`) | puede; la fila muestra "En pausa" (y el pedido que lleva, si lleva uno) | igual | rechaza en A | no ve los botones (solo lectura) | — |
| Jornadas (5.5): "Por liquidar" en `/central/jornadas` | — | — | — | — | no ve | ve la jornada con "La liquida el titular.", sin enlace ni botón | ve "Liquidar", que abre `/central/jornadas/:id` | — | ve "Liquidar" (el formulario queda en solo lectura) | — |
| Liquidar (5.5, solo titular): contar llenos devueltos, vacíos recibidos y efectivo; con cualquier diferencia exige "Nota de la diferencia" (1 a 200); una confirmación; la jornada pasa a cerrada y la liquidación queda en solo lectura | — | — | — | — | no ve | no ve (ni la ruta ofrece el botón) | puede | rechaza en A | no ve el botón | — |
| Ficha (5.4): poner, cambiar o quitar el número de Yape o Plin en `/central/ficha` (9 dígitos; avisa antes que devuelve la ficha a revisión, como un teléfono) | — | — | — | — | — | no ve | puede | puede la suya | rechaza (solo lectura) | — |
| Pedido del cliente (5.4): en curso, "Paga con Yape o Plin: [número]" con "Copiar número" si la distribuidora dio número (y está en el buscador); entregado, filas "Total", "Pagaste con" y, en efectivo, "Vuelto", encima de la calificación y "Pide tu comprobante a [Distribuidora]. Hornilla no emite boleta ni factura." | — | — | — | ve en sus pedidos | — | — | — | — | — | — |
| Cerrar sesión en una pestaña con el tablero (`/central/pedidos`) o `/reparto/jornada` abiertos en otra (2026-12-05) | — | — | — | — | la otra pestaña sale sola a `/ingresar?desde=…` ("Ingresa para continuar"), sin dato del pedido y sin error crudo | igual | igual | — | — | — |
| Sin conexión con el tablero o `/reparto` abiertos (2026-12-05) | — | — | — | — | "Actualizar" lo dice en español; "Entregado" espera con su aviso | "Actualizar" lo dice en español; "Pedido por teléfono" queda deshabilitado | igual | — | — | — |
| Pulsar dos veces "Pedir salida", "Aprobar salida", "Registrar pedido", "Asignar pedido", "Cancelar pedido", "Bloquear cuenta", "Aceptar", "Voy en camino", "Llegué" o "Entregado" (2026-12-05) | — | — | — | — | una sola jornada, aceptación, paso o entrega | una sola aprobación (el stock sale una vez), un solo pedido, una sola asignación o cancelación | igual | — | — | — |
| Perder el rol de central con `/central/pedidos` abierto, sin recargar (2026-12-05) | — | — | — | — | — | se queda en la dirección y lee "Esta parte no es para tu cuenta." (403) con "Ir a mi inicio", sin botones del tablero | igual | — | — | — |
| Leer el aviso de almacenamiento de la primera visita (franja arriba; no tapa ningún control) | ve | ve | ve | ve | ve | ve | ve | ve | ve | ve |
| Cambiar de tema claro/oscuro | sigue al dispositivo | igual | igual | igual | igual | igual | igual | igual | igual | igual |

## 3. Intento directo contra las reglas (cliente modificado)

Lo que cada rol consigue llamando a la base con su propia sesión, sin pasar por la pantalla.

| Intento | VI | SV | ST | CL | RE | CE | DU | DO | DS | SA |
|---|---|---|---|---|---|---|---|---|---|---|
| Leer la ficha de una aprobada y activa | puede | puede | puede | puede | puede | puede | puede | puede | puede | puede |
| Leer la ficha de una sin aprobar, suspendida o vencida | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede solo la suya | puede |
| Listar todas las distribuidoras sin filtro | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Leer `private/control` de A | rechaza | rechaza | rechaza | rechaza | puede | puede | puede | rechaza | rechaza | puede |
| Leer `private/settings` de A (RUC, titular) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede (quien fundó) | rechaza | rechaza | puede |
| Listar los miembros de A | rechaza | rechaza | rechaza | rechaza | rechaza | puede | puede | rechaza | rechaza | rechaza |
| Leer el perfil de otra persona · listar `users` | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Leer el historial de aceptaciones de otra persona (`users/{uid}/acceptances`) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | **puede** (celda nueva: falta decidir si es lo querido) |
| Leer `platformAdmins` | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede el suyo |
| Listar `slugs` · consultas de grupo (`members`, `private`) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Escribir la ficha de A sin pasar por la app | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza (forma inválida) | rechaza | rechaza | rechaza |
| Poner `acceptingOrders` o `listingApproved` a mano | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza (solo con la decisión completa) |
| Aprobar sin decir qué versión se revisó, o para una versión que ya no es la guardada | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Editar la ficha o `private/settings` sin mover su `updatedAt` | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Cambiar la dirección o la planta de una aprobada sin devolverla a revisión | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Marcar "correcciones enviadas" sin corregir nada (lote que solo mueve `updatedAt` o el indicador) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Reescribir `acceptingOrders` con el valor que ya tiene (mueve la versión que nombra una aprobación) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede, junto a su decisión |
| Cambiar el estado (`status`) de una distribuidora a mano | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza (solo con la decisión completa) |
| Darse un rol en `members` (crear el propio sin invitación, o cambiar el propio) · borrar un miembro | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Darse super admin (`platformAdmins/{yo}`) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Crear o editar el perfil propio a mano, sin los consentimientos | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Guardar cualquier dato propio (perfil, aceptación, dirección, distribuidora) sin correo confirmado | — | rechaza | — | — | — | — | — | — | — | — |
| Crear el perfil o aceptar una versión con una sesión que no entró con Google (otro proveedor, aunque tenga el correo verificado) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Apropiarse de un enlace (`slugs/{slug}`) · borrar una ficha | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Catálogo (3.1): leer los productos **a la venta** de A (consulta con `where('active', '==', true)` y tope de 30) | puede | puede | puede | puede | puede | puede | puede | puede | puede | puede |
| Catálogo: leer los productos a la venta de una sin aprobar, suspendida o vencida | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede solo los suyos | rechaza |
| Catálogo: leer el catálogo entero de A (también lo retirado) o un producto retirado | rechaza | rechaza | rechaza | rechaza | puede | puede | puede | rechaza | rechaza | rechaza |
| Catálogo: cualquier consulta sin `limit` o con más de 30 | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Catálogo: añadir un producto, cambiar un precio, quitar o volver a poner a la venta, reordenar | rechaza | rechaza | rechaza | rechaza | rechaza | puede (PLAN §11, 2026-10-15) | puede | rechaza | rechaza (solo lectura) | rechaza |
| Catálogo: producto fuera de las 30 casillas, precio no entero, de 0, negativo o de más de S/ 999, balón completo igual o más barato que la recarga, otra moneda, campos de más; cambiar el peso o la moneda | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Catálogo: borrar un producto | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Personal (3.2): crear una invitación de central o reparto en A (por enlace, o atada a un correo) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede | rechaza | rechaza (solo lectura) | rechaza |
| Personal: crear una invitación de **titular** (siempre atada a un correo de Google) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede solo quien fundó; un co-titular no | rechaza | rechaza | rechaza |
| Personal: leer una invitación **con su código** (`get`) sin correo (con correo, 2026-10-16: solo la cuenta de ese correo y los titulares de su distribuidora; un código que no existe se rechaza igual) | rechaza | rechaza | rechaza | puede | puede | puede | puede | puede | puede | puede |
| Personal: listar las invitaciones de A · buscarlas en todas las distribuidoras | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede listar las suyas (tope 50); buscar en todas, no | rechaza | rechaza | rechaza |
| Personal: usar una invitación vigente (crea su `members` con el rol de la invitación y la marca usada, en un lote) | rechaza | rechaza | rechaza (sin perfil) | puede | rechaza (ya es miembro) | rechaza (ya es miembro) | rechaza (ya es miembro) | puede | puede si la distribuidora de la invitación puede escribirse | puede |
| Personal: usar una invitación vencida (7 días), usada, anulada, de otra distribuidora, atada a otro correo, en una distribuidora en solo lectura, o cuya autoría ya no es titular activo (desactivado, sin el rol, cuenta eliminada; la de titular, si no la creó quien fundó; 2026-10-16) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Personal: anular una invitación pendiente | rechaza | rechaza | rechaza | rechaza (aunque tenga el enlace) | rechaza | rechaza | puede (también en solo lectura) | rechaza | puede las suyas | rechaza |
| Personal: cambiar el rol de central o reparto, desactivarlo o reactivarlo (desactivar o quitar el rol a un co-titular, solo quien fundó, anula en el mismo lote sus invitaciones que esperan; 2026-10-16) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede | rechaza | rechaza (solo lectura) | rechaza |
| Personal: hacer titular a alguien, o cambiar o desactivar a un co-titular | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede solo quien fundó | rechaza | rechaza | rechaza |
| Personal: cambiar o desactivar a quien fundó · cambiarse o desactivarse a sí mismo | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Ayudantes (3.2): leer y listar los de A (tope 30) | rechaza | rechaza | rechaza | rechaza | puede | puede | puede | rechaza | rechaza | rechaza |
| Ayudantes: añadir (casillas `h00`…`h29`), renombrar, desactivar | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede | rechaza | rechaza (solo lectura) | rechaza |
| Promociones (3.5): leer las **publicadas** de A (consulta con `where('active', '==', true)` y tope de 20) | puede | puede | puede | puede | puede | puede | puede | puede | puede | puede |
| Promociones: leer las de una sin aprobar, suspendida o vencida | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede solo las suyas | rechaza |
| Promociones: leer todas las casillas de A (también sin publicar, terminadas o apagadas) | rechaza | rechaza | rechaza | rechaza | puede | puede | puede | rechaza | rechaza | rechaza |
| Promociones: crear (casillas `o00`…`o19`), renombrar, alargar, publicar una guardada, apagar | rechaza | rechaza | rechaza | rechaza | rechaza | puede (decisión del usuario, 2026-10-16) | puede | rechaza | rechaza (solo lectura) | rechaza |
| Promociones: acortar el cierre, cambiar precio, productos, tipo, topes o inicio de una guardada; volver a encender una apagada; más de 30 días; empezar en el pasado; porcentaje de más de 30; "hasta agotar stock" en las condiciones; borrar | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Catálogo (3.5): subir un precio de lista o dejar de vender el balón completo de un producto con promoción vigente o programada (`promotedUntil`) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza (bajarlo, puede) | rechaza (bajarlo, puede) | rechaza | rechaza | rechaza |
| Ayudantes: borrar | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Vehículos (3.3): leer y listar los de A (tope 30) | rechaza | rechaza | rechaza | rechaza | puede | puede | puede | rechaza | puede los suyos | rechaza |
| Vehículos: añadir (casillas `v00`…`v29`), cambiar tipo, nombre, placa o capacidad, sacar de uso (PLAN §11, 2026-10-16) | rechaza | rechaza | rechaza | rechaza | rechaza | puede | puede | rechaza | rechaza (solo lectura) | rechaza |
| Vehículos: placa en minúsculas o con espacios, capacidad 0, no entera o de más de 999, campos de más; cambiar la fecha de alta; borrar | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Stock de planta (3.4): leer el stock y su bitácora de movimientos de A (topes 30 y 50) | rechaza | rechaza | rechaza | rechaza | rechaza (PLAN §11, 2026-10-16) | puede | puede | rechaza | puede el suyo | rechaza |
| Stock de planta: ajustar (stock y su movimiento en el mismo lote, con motivo, autor y diferencia exacta) | rechaza | rechaza | rechaza | rechaza | rechaza | puede | puede | rechaza | rechaza (solo lectura) | rechaza |
| Stock de planta: cambiar el stock sin movimiento, movimiento sin cambio, diferencia que no cuadra, dejarlo bajo cero, reusar un movimiento viejo, "otro" sin nota, firmar con otro autor o nombre; editar o borrar un movimiento o un stock | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Nota de la plataforma (3.2): leer su texto (`private/review`) | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede solo quien fundó (un co-titular no) | rechaza | puede solo la suya, quien fundó | puede |
| Nota de la plataforma: saber que hay una (marca `reviewNoteAt` en `private/control`) | rechaza | rechaza | rechaza | rechaza | puede | puede | puede | rechaza | puede la suya | puede |
| Nota de la plataforma: escribir o borrar su texto | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede, junto a su marca |
| Pedidos (4.3): leer un pedido, su contacto (`orderContacts`) o su bitácora | rechaza | rechaza | rechaza | puede los suyos (del otro cliente: rechaza) | puede los que lleva | puede los de A | puede los de A | rechaza (los de A) | rechaza | rechaza |
| Pedidos: listar `orders` u `orderContacts` sin filtro propio | rechaza | rechaza | rechaza | rechaza | rechaza (solo `pending` con jornada aprobada) | puede los vivos de A (tope 50) | igual | rechaza | rechaza | rechaza |
| Pedidos: cancelar o calificar el pedido de otra persona | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza (cancela por la tabla de transiciones, no como cliente) | igual | rechaza | rechaza | rechaza |
| Cuentas bloqueadas (`blockedCustomers`): leer o listar | rechaza | rechaza | rechaza | rechaza | rechaza | puede las de A (tope 50) | igual | rechaza (las de A) | puede (solo lectura) | rechaza |
| Cuentas bloqueadas: crear (bloquear) | rechaza | rechaza | rechaza | rechaza | rechaza | puede | igual | rechaza en A | puede (también en solo lectura) | rechaza |
| Cuentas bloqueadas: borrar (desbloquear) | rechaza | rechaza | rechaza | rechaza | rechaza | puede | igual | rechaza en A | rechaza (solo lectura) | rechaza |
| Calificaciones (`ratings/{orderId}`, 2026-12-13; quien hizo esa entrega nunca la lee, tampoco si ya es central o titular, 2026-12-14): leer una | rechaza | rechaza | rechaza | la que dio (y saber si ya calificó su pedido) | rechaza siempre, también la de una entrega suya y saber si existe | puede las de A | igual | rechaza (las de A) | puede (solo lectura) | rechaza |
| Calificaciones: listar (solo pidiendo las de otros repartidores, `driverUid != uid`, 2026-12-14) | rechaza | rechaza | rechaza | rechaza | rechaza | puede las de A (tope 50) | igual | rechaza (las de A) | puede | rechaza |
| Calificaciones: crear | rechaza | rechaza | rechaza | una vez, solo su pedido entregado, con el repartidor del pedido (también en solo lectura y con la cuenta bloqueada) | rechaza | rechaza | rechaza | rechaza | — | rechaza |
| Calificaciones: cambiar o borrar | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Liquidaciones (`shiftSettlements/{id}`, 5.5): leer una | rechaza | rechaza | rechaza | rechaza | la de su propia jornada | rechaza (403, probado en `office-settlement.spec.ts`) | puede | rechaza | puede leer (sin probar) | rechaza |
| Reportes, operación del día (`dailyOps/{día}`, 8.1, §11 2026-12-16; sin dinero): leer uno o listar un rango (tope 31) | rechaza | rechaza | rechaza | rechaza | rechaza | puede (probado en `day-summaries.rules.test.ts`) | puede | rechaza en A | puede (solo lectura) | rechaza |
| Reportes, operación del día: guardar un día ya terminado en hora de Perú | rechaza | rechaza | rechaza | rechaza | rechaza | puede si aún no está; no reescribe el del titular | puede y recalcula | rechaza en A | rechaza (solo lectura) | rechaza |
| Reportes, dinero del día (`dailySales/{día}`; invariante 14): leer, listar o guardar | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | puede (guardar solo un día terminado) | rechaza en A | leer sí; guardar rechaza | rechaza |
| Reportes: borrar un resumen, o guardar el de hoy o un día futuro | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |
| Realtime Database: leer o escribir cualquier ruta | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza | rechaza |

## 4. Celdas sin probar

Se anotan aquí con el motivo; una celda no recorrida no se da por buena.

- **La ventana real de Google y el ingreso por redirección**: el recorrido automático pulsa
  "Continuar con Google" y completa la ventana, pero la ventana es la del emulador
  (`tests/e2e/google-sign-in.spec.ts`). La de Google, y el respaldo por redirección en los
  celulares donde la ventana no abre, quedan para la prueba manual de la fase contra el
  servicio real.
- **Repartidor y central de una distribuidora en revisión o con la prueba vencida**: la semilla
  solo tiene titular en D y E. De una suspendida sí se recorrieron (personal escrito por la
  prueba, igual que lo escribe la semilla).
- **Cambio de rol hecho desde una pantalla**: no existe hasta la fase 3. La reacción de
  `/central` y `/reparto` se recorrió cambiando el documento de membresía por fuera.
- **Aviso "La ficha cambió" en la ficha de revisión a 390 px con el teclado abierto** y **gesto
  "atrás" de un celular real**: el recorrido usa el historial del navegador, que es lo que el
  gesto dispara; el gesto mismo es del agente `field-tester`.
- **Sin conexión** y **app instalada**: son del agente `field-tester`.
- **Recargar la pestaña a mitad del alta de distribuidora**: sigue vaciando lo escrito (el
  borrador vive solo en memoria); su test queda con `test.fail` en `role-walker.spec.ts`.
- **Una sesión que no es de Google, en la pantalla**: una persona no tiene forma de abrirla desde
  la app (solo existe "Continuar con Google"). Se probó solo el intento directo contra las reglas
  (§3, todo rechazado salvo la ficha pública de una aprobada); qué muestra la pantalla con esa
  sesión no se recorrió.
- **Repartidor y central de B** (`driverB`, `dispatcherB`): el recorrido de 2026-10-14 entró con
  los de A; los de B se cubren por el aislamiento de §3.

- **Catálogo y personal en pantalla (3.1, 3.2)**: recorridos por role-walker el 2026-10-15
  (§5). Quedan sin recorrer: `dispatcherB` y `driverB` en sus pantallas (cubiertos por el
  aislamiento de §3); un **co-titular desactivado o bajado a central con el panel abierto** (se
  probó solo con reparto y central); **"Compartir por WhatsApp"** abierto de verdad (se comprobó
  el enlace `wa.me/?text=` y el mensaje, no la app de WhatsApp); el **portapapeles de un celular
  real** ("Copiar enlace" se probó en el navegador de escritorio); una **distribuidora vencida
  (D) con una invitación creada antes de vencer** (se probó con B suspendida en vivo: la tarjeta
  se ve y "Unirme" responde "la distribuidora no puede sumar personal ahora").

- **Vehículos, stock y promociones en pantalla (3.3–3.5)**: recorridos por role-walker el
  2026-11-15 (§5). Quedan sin recorrer: `dispatcherB` y `driverB` (cubiertos por el
  aislamiento de §3, probado con `ownerB` en pantalla y con el intento directo); el **tope de 30
  vehículos y de 20 promociones** (no se llenaron); las plantillas de **balón completo** con un
  producto que lo vende, "Lleva más, paga menos" con su tope total y "Elegir fechas"
  (se abrieron, no se publicaron); el **aviso de una promoción por terminar o terminada en vivo**
  (no se esperó su cierre); el **modo oscuro** de estas pantallas; el **teclado del celular**
  sobre los campos de cantidad (el recorrido no abre teclado virtual).

## 4b. Celdas que hoy no cumplen lo que dice la matriz

Pasada de uso real del 2026-12-29 sobre 02b52a8 (360×640 y 390×844 con letra normal y 125 %,
1440, claro y oscuro; todos los roles): USABLE. Un hallazgo, arreglado el mismo día:

- ~~**BAJO** (RE) — Si el pedido nuevo que esperaba detrás del comprobante se cancela o lo toma otro
  antes de que el comprobante se vaya, igual aparece «Entró un pedido nuevo.» sobre «No hay pedidos
  por tomar.»~~ **Arreglado**: al soltarse, el aviso cuenta solo los pedidos nuevos que siguen por
  tomar y, si no queda ninguno, no sale. Test normal en `role-walker-texto-grande.spec.ts`.

Pasada del 2026-12-28 con la letra del navegador al 125 % en un celular de 360×640 (b3e32ff),
arreglada el 2026-12-29 (`fase-4/texto-grande`); siguen como tests normales en
`tests/e2e/flows/role-walker-texto-grande.spec.ts`:

- ~~**MEDIO** (todos los roles con sesión) — `/cuenta`: tarjetas más anchas que la pantalla~~
  **Arreglado**: una sola columna del ancho de la pantalla y los botones largos en dos líneas.
- ~~**BAJO** (RE) — «Ver mis liquidaciones anteriores» se sale de la pantalla (360 y 390 px)~~
  **Arreglado**: el botón crece en alto.
- ~~**BAJO** (RE) — «Llegaste»: «¿Problemas? Llama a la central» se sale del botón; «¿Cómo pagó
  S/ 50.00?» se parte entre «S/» y la cifra; «WhatsApp» se sale de su botón~~ **Arreglado**: dos
  líneas en el botón, el monto unido a su signo, «Llamar» y «WhatsApp» uno bajo el otro si no caben.
- ~~**MEDIO** (RE, field-tester 2026-12-29) — Con un solo aviso a la vista, «El punto de la puerta
  no se guardó…» y «Entregado. Cobraste …» se tapan uno al otro; «Entró un pedido nuevo.» reemplaza
  el comprobante~~ **Arreglado**: un solo aviso con las dos frases, y el de pedido nuevo espera.
- ~~**MEDIO** (RE, field-tester 2026-12-29) — «No pudimos cargar la dirección» y «No pudimos cargar
  tu jornada» no se recuperan solos al volver la señal~~ **Arreglado**: se releen al evento
  `online`. Tests normales en `tests/e2e/field/large-text-street.spec.ts`.
- ~~**BAJO** (RE, ux-reviewer 2026-12-29) — Cobro al 125 %: la razón se parte en tres líneas junto a
  «Ir al cobro»; «Plin» solo a todo el ancho parece la principal; «Entregado ·» deja el punto
  colgando; icono y texto de «¿Problemas? Llama a la central» desalineados en dos líneas~~
  **Arreglado**.

Pasadas del 2026-12-23 y del 2026-12-25 sobre la libreta, el pedido por teléfono, el cobro y `/unirme`,
arregladas el 2026-12-25 (`fase-4/foco-visible`); siguen como tests normales en
`tests/e2e/flows/role-walker-libreta-foco.spec.ts` y `role-walker-libreta-borrado.spec.ts`:

- ~~**MEDIO** (CE, DU; WCAG 2.4.11) — En celular, lo que recibe el foco con Tab puede quedar
  debajo de la barra de navegación fija: «Referencia (opcional)» en el editor de la libreta;
  «Registrar pedido», «Descartar», «Leer a la persona antes de marcar» y los enlaces del mapa en el
  pedido por teléfono~~ **Arreglado**: la página deja libre el alto de la barra más 1 rem
  (`scroll-padding-bottom` en `html`) para todo lo que se trae a la vista, no control por control.
- ~~**BAJO** (CE, DU) — Tras «Registrar pedido» el foco queda en `body` y, en celular, el aviso
  tapa «Asignar repartidor», «Cancelar pedido» y el teléfono; tras «Entendido» del aviso de la
  ficha borrada, lo mismo~~ **Arreglado**: el título «Pedido #…» del pedido abierto toma el foco
  (en celular la cabecera sube arriba, con sus botones por encima del aviso, también a 360×640);
  «Entendido» devuelve el foco al control desde el que se llegó con Tab, o al título si no había.
- ~~**BAJO** (RE, ux-reviewer 2026-12-25) — Cobro a 360×640: «Justo» y los montos rápidos reciben
  el foco tapados por la barra fija de «Entregado»~~ **Arreglado**: se detienen encima de ella.
- ~~**BAJO** (CL con sesión) — `/unirme` abierto sin conexión sigue diciendo «necesitas internet»
  al volver la conexión hasta tocar «Reintentar»~~ **Arreglado**: al volver la conexión vuelve a
  leer la invitación sola.
- ~~**MEDIO** (RE, field-tester 2026-12-25; `tests/e2e/field/focus-street.spec.ts`) — Con Tab, la
  barra fija de «Entregado» tapa «Estoy en la puerta», «Llamar», «WhatsApp», «Cómo llegar» y
  «Guardar igual» (360×640 y 390×844); sin señal la franja tapa «Saltar al contenido»; el aviso de
  un «Entregado» cortado queda bajo la barra~~ **Arreglado**: la página deja libre el alto de la
  barra mientras está fijada; el aviso viaja dentro de la barra; el enlace baja con la franja.
- ~~**MEDIO** (RE, field-tester 2026-12-25) — Un error o una lectura dudosa del GPS que llegan
  tarde desplazan la pantalla o quitan el foco del monto que se está escribiendo~~ **Arreglado**:
  si se escribe en otro campo, se anuncian sin mover la pantalla ni el foco.
- ~~**BAJO** (RE, field-tester 2026-12-25) — Con el teclado numérico que encoge la ventana,
  «Vuelto» queda bajo la barra de navegación~~ **Arreglado** (2026-12-26, `fase-4/foco-repartidor`):
  al cambiar el alto de la ventana mientras se escribe el monto, la línea de debajo se trae encima
  de la barra (`focus-street.spec.ts`, ya sin `test.fail`).
- ~~**BAJO** (RE, role-walker 2026-12-26) — Tras «Voy en camino» con el teclado, el foco cae a
  `<body>` y hay que volver a recorrer la pantalla con Tab~~ **Arreglado** (2026-12-26): tras
  aceptar, «Voy en camino» y «Llegué» el foco pasa a la etiqueta del paso («Pedido · En camino»),
  sin desplazar, y en celular queda por debajo del aviso del paso
  (`role-walker-foco-visible.spec.ts`, ya sin `test.fail`).
- ~~**BAJO** (RE, role-walker 2026-12-26) — Los avisos apilados reciben el foco con Tab (y al
  salir de ellos el foco vuelve atrás, en bucle hasta que se van) o tapan un instante lo enfocado
  («Saltar al contenido» bajo los avisos de arriba del repartidor; en celular, lo que Tab sube desde
  abajo bajo el aviso de la central)~~ **Arreglado** (2026-12-26): los avisos salen del orden de Tab
  (sus botones no), la página deja libre su alto mientras están abajo y «Saltar al contenido» se
  dibuja encima (`role-walker-foco-visible.spec.ts`).
- ~~**MEDIO** (RE, role-walker 2026-12-28, `fase-4/avisos-bajos`) — A 360×640, «Ir al cobro» con un monto
  que no alcanza deja el campo «¿Con cuánto pagó?» y «No alcanza: faltan …» bajo la barra fija de
  «Entregado», con y sin número de Yape o Plin; volver a tocarlo no mueve nada (con el monto vacío,
  «Justo» queda a medias)~~ **Arreglado 2026-12-28**: «Ir al cobro» lleva a lo que falta (los medios
  de pago, o con efectivo elegido los montos, el campo y su mensaje), entero entre la cabecera y la
  barra, y el foco va a ese control (el campo del monto). Tests normales en
  `role-walker-avisos-bajos.spec.ts`.
- **BAJO** (RE, role-walker 2026-12-26) — Si se escribe de una vez un monto que no alcanza,
  «No alcanza: faltan …» puede quedar bajo la barra inferior. Confirmar en un celular real.
- ~~**BAJO** (RE, ux-reviewer 2026-12-26) — «No alcanza: faltan S/ / 40.00.» se partía entre el
  símbolo y la cifra a 360 y 390 px~~ **Arreglado**: texto más corto y símbolo unido a la cifra.
- ~~**MEDIO** (RE, ux-reviewer 2026-12-26) — En la puerta, a 360×640, con una dirección larga y su
  referencia, el botón «Estoy en la puerta» y lo que explica quedan bajo la barra de «Entregado»
  (también en `main`)~~ **Arreglado 2026-12-28** (`fase-4/avisos-bajos`): en «Llegaste» el botón
  de la puerta y su texto van primero, justo bajo «Pedido · Llegaste», y la dirección sigue debajo;
  la dirección ya no baja de tamaño en la puerta. Test normal en `door-point-street.spec.ts`.
- ~~**BAJO** (RE, role-walker 2026-12-26) — Escritorio del repartidor a 1440×900: con los avisos
  abajo, lo que Tab alcanza al final de la página («Pausar jornada», «Terminar jornada») queda bajo
  ellos unos segundos: no queda recorrido para desplazarlo~~ **Arreglado 2026-12-28**
  (`fase-4/avisos-bajos`): en escritorio la página del repartidor termina con el alto de los avisos
  libre (relleno inferior de 2 rem + 6,25 rem), así lo último sube por encima de ellos. Test normal
  en `role-walker-foco-repartidor.spec.ts` (mide contra los avisos: «Pausar jornada» en su cuenta
  atrás está desactivado y deja pasar el puntero).
- ~~**BAJO** (RE, field-tester 2026-12-28, `fase-4/avisos-bajos`) — Cobro del repartidor en la
  calle: con el texto del sistema al 125 % o una página de 560 px que el teclado deja en 260, los
  7 rem fijos de arriba mientras hay avisos cortaban «No alcanza: faltan …» abajo; tras tocar un
  aviso, «Ir al cobro» se perdía (los avisos devolvían el foco al monto y la barra se despegaba bajo
  el dedo); sin conexión, los avisos tapaban la franja «Sin conexión»; a 360 px con el texto al
  125 %, los nombres de la barra inferior se encimaban~~ **Arreglado 2026-12-28**: arriba queda
  libre lo que mide la pila de avisos más 0,25 rem (nunca menos de 5,5 rem); tocar un aviso ya no
  hace que devuelvan el foco al soltarlo (con Alt+T sí); los avisos entran 0,5 rem bajo la franja,
  con su alto real (una o dos líneas), y el monto con su mensaje vuelve a la vista si eso lo tapa;
  cada nombre de la barra inferior crece con el texto hasta lo que cabe en su celda y no más. Tests
  normales en `tests/e2e/field/driver-payment-street.spec.ts`.

Pasada del 2026-12-23 sobre `/unirme` y la libreta, arregladas el mismo día
(`fase-4/libreta-borrado`); siguen como tests normales en
`tests/e2e/flows/role-walker-unirme-arreglos.spec.ts`:

- ~~**MEDIO** (DU, CE) — Libreta: si otra persona borra la ficha mientras está abierta en
  «Editar», «Guardar ficha» la vuelve a crear con el permiso firmado por quien guarda~~
  **Arreglado**: no se guarda nada, se lee «Esta ficha ya no está en la libreta: alguien la
  borró. No se guardó nada.», el editor se cierra y la lista se relee. Igual en el pedido por
  teléfono (legal-compliance): si la ficha estaba al buscar el número y se borra mientras se
  anota, el pedido se registra sin volver a crearla y la central lo lee en un aviso.
- ~~**MEDIO** (CL con sesión) — `/unirme`: «Actualizar» de la franja «Hay una versión nueva de
  Hornilla.» pierde la invitación~~ **Arreglado**: la página vuelve a cargar con la invitación
  a la vista.
- ~~**BAJO** (CL con sesión) — `/unirme`: tras el rechazo de una invitación de una distribuidora
  suspendida, otra invitación abierta en la misma pestaña sigue mostrando «No pudimos usar la
  invitación: …»~~ **Arreglado**: el aviso es de la invitación en la que se intentó.
- ~~**BAJO** (DU suspendida o vencida) — `/distribuidora/nueva`: «Por ahora no puedes registrar
  otra distribuidora.» es `h2` y la página no tiene `h1`~~ **Arreglado**: es el `h1` (también el
  tope de 3 distribuidoras y «ya está creada»).

Séptima pasada (2026-12-05, pantallas de la central y del reparto), con `test.fail` en
`tests/e2e/flows/role-walker-staff-orders.spec.ts`:

- **MEDIO** — Tras registrar un pedido por teléfono, el tablero sigue diciendo "No hay pedidos en
  curso." y ofrece "Hay 1 pedido nuevo. Mostrar" por el pedido que la misma persona acaba de hacer
  (lo mismo tras asignarlo).


Cada una tiene su test con `test.fail` en `tests/e2e/flows/role-walker.spec.ts`. Del alta de
distribuidora quedan dos, las dos a la espera de una decisión sobre almacenamiento
(guardar el borrador o la marca de "alta terminada" fuera de la memoria pasa por
`docs/legal/cookies.md`):

- **Recargar a mitad del alta** vacía lo escrito (el borrador vive solo en memoria).
- **Recargar la central recién creada y pulsar Atrás** muestra el paso 1 del alta vacío.

Arregladas el 2026-11-15 (sus tests quedaron como tests normales), las de la quinta pasada
(vehículos, stock y promociones, 3.3–3.5): el conteo físico es un total y no se guarda si el
stock cambió con el formulario abierto (avisa con lo que figura ahora y pide contar otra vez); la
rebaja que alcanza el precio se avisa al escribirla, con el máximo, sin vista previa ni "Entiendo
y quiero publicarla"; "Atrás" cierra los formularios de vehículo, ajuste y promoción; publicar
sin producto lleva la pantalla y el foco al grupo de productos; quien apaga una promoción ya
apagada lee que ya estaba apagada; "Ajustar" queda dentro de su tarjeta a 390 px. Además: el
vehículo vacío marca todos sus errores a la vez; 999999 contados ya no dice "bajo cero" y
"Dañado" de más lo dice una vez; "Quedan 1 lleno"; la rebaja de 0 dice el rango; la bitácora dice
"se llevaron vacíos"; el doble clic en un botón que está guardando ya no cae sobre lo de detrás;
la suspensión en vivo con el formulario de vehículo abierto avisa que no se guardó, y la central
en solo lectura no lee que "los registran el titular o la central".

Arregladas el 2026-10-15 (sus tests quedaron como tests normales), las nueve de la cuarta
pasada (catálogo y personal): el catálogo (`/central/catalogo`, `/reparto/catalogo`) y
`/central/personal` se releen al volver a la pantalla (no en vivo, PLAN §11); subir o bajar un
producto da el paso sobre el orden guardado y avisa si la pantalla estaba atrasada; quien es
desactivado lee que perdió el acceso a esa distribuidora; el título de un producto ya no se corta
a 1440 px; el formulario de producto es un paso del historial (Atrás lo cierra); el foco vuelve
al botón de venta de su fila; el error del nombre de un ayudante queda bajo su campo; "Cerrar
sesión" desde una invitación para otra cuenta vuelve a ella pasando por `/ingresar`. Además, las
invitaciones vencidas se pliegan en "Vencidas (N)" y, a 390 px, cada invitación muestra
"Compartir por WhatsApp" en una línea y "Copiar enlace" con "Anular" debajo.

Arregladas el 2026-10-14 (sus tests quedaron como tests normales), las cinco de la tercera
pasada: cerrar la ventana de Google se responde en 1–2 s con "Se canceló el ingreso." y el
botón libre; el mensaje se borra al volver a pulsar y el doble clic no selecciona el texto de
debajo; con dos pestañas en `/aceptar-terminos`, la otra sale cuando una acepta; un nombre largo
sin espacios se parte en el saludo de `/inicio` (en la lateral y en `/cuenta` ya se recortaba);
la pantalla de correo sin confirmar tiene su título como encabezado principal.

Arregladas el 2026-10-12 (sus tests quedaron como tests normales): la ficha de una suspendida o
vencida ya es de solo lectura, también si la suspensión llega con la ficha a medio editar;
`/reparto` avisa de la suspensión en vivo y al recargar; la pregunta "¿Guardar y volver a
revisión?" queda entera a la vista; ninguna confirmación (aprobar, pedir cambios, suspender,
reactivar, volver a revisión, eliminar la cuenta) se responde con un doble clic; el doble clic en
"Continuar" deja una sola entrada del historial.

## 4c. Novena pasada (2026-12-16, fase 5): celdas que no cumplían

Arregladas el 2026-12-16 (`fase-5/pantallas-reparto`); siguen como tests normales en
`tests/e2e/flows/role-walker-shifts.spec.ts`:

- ~~**MEDIO** (RE) — Cobro en efectivo menor al total o absurdo (S/ 40, S/ 9999)~~ **Arreglado**:
  bajo el monto se lee en vivo "No alcanza: faltan S/ 8.00." (desde el 2026-12-26) o "Revisa el monto: con
  S/ 9,999.00 el vuelto pasa de S/ 200.00." (sin "Vuelto"), y el aviso del botón dice la causa real:
  "Elige cómo pagó…", "Escribe con cuánto pagó…" o "Corrige con cuánto pagó para entregar".
- ~~**MEDIO** (SA) — La ficha de revisión no muestra el número de Yape o Plin~~ **Arreglado**: fila
  "Yape o Plin" en "Ficha pública, como se verá" cuando la distribuidora puso uno.
- ~~**BAJO** (RE) — `/reparto/jornada` conserva el subtítulo "Pides la salida a…"~~ **Arreglado**:
  ese subtítulo solo sin jornada, pedida o no aprobada; aprobada, en pausa, por liquidar y cerrada
  tienen el suyo.
- Observación sin test (decisión de producto): sin número de Yape o Plin, el repartidor lee "Esta
  distribuidora no puso un número… Cobra en efectivo." pero Yape y Plin siguen eligiéndose y
  se pueden registrar.

## 5. Historial

| Fecha | Qué cubrió la pasada | Rama |
|---|---|---|
| 2026-10-11 | Primera pasada: todo lo construido en las fases 0 a 2 (incluido 2.11) | `fase-2/cuentas-y-distribuidoras` |
| 2026-10-11 | Arreglos de la primera pasada (no es una pasada nueva): historial del alta, aviso de almacenamiento, `/restablecer`, página "no existe", contraseña en blanco, título de las listas de plataforma, coordenadas con coma. Quedan con `test.fail`: recargar a mitad del alta, aprobar datos que la plataforma no vio, panel del titular que no se entera de la decisión | `fase-2/cuentas-y-distribuidoras` |
| 2026-10-12 | Segunda pasada, sobre lo que se quiere unir a `main`: confirmados los 7 arreglos de la primera; alta con Atrás y Adelante en combinación, ficha de revisión en vivo (ediciones seguidas, dos super admins), panel en vivo (suspensión con la ficha a medio editar, cambio de rol), cambio de dirección de una aprobada, corrección sin cambios, franja del aviso en cada área en claro y oscuro, tope de 3 desde la pantalla, selector con tres distribuidoras, listas de más de 20, intento directo de la sección 3 con la sesión de cada rol. Fallos nuevos: 4 medios y 2 bajos (§4b) | `fase-2/cuentas-y-distribuidoras` |
| 2026-10-12 | Arreglos de la segunda pasada (no es una pasada nueva): confirmaciones que no se responden con doble clic, pregunta de vuelta a revisión a la vista, ficha de solo lectura (también en vivo), aviso de suspensión en `/reparto`, una sola entrada del historial por paso del alta, avisos de plataforma (cambio de estado frente a cambio de datos, título en celular), bienvenida de la central que se cierra, listas de plataforma que conservan lo cargado. Quedan con `test.fail` las dos de §4b | `fase-2/cuentas-y-distribuidoras` |
| 2026-10-12 | No es una pasada: la matriz se pone al día con el ingreso solo con Google (PLAN 2.1). Salen `/restablecer` y `/verificar-correo`; `/registro` es la misma pantalla que `/ingresar`; la columna SV cambia de sentido (una sesión que no debería existir y que no obtiene nada); filas nuevas de reglas para el proveedor de ingreso. **Falta la pasada de `role-walker` sobre estas celdas** | `fase-2/pendientes-del-cierre` |
| 2026-10-14 | Tercera pasada, sobre el ingreso solo con Google: primera entrada con el botón y la ventana del emulador (cuenta nueva, cancelar, doble clic, Atrás, Adelante y recarga en `/aceptar-terminos`, eliminar y volver a entrar, cerrar sesión ahí); destino `desde` conservado con y sin términos, y valores raros ignorados; `/restablecer` y `/verificar-correo` con y sin sesión; todos los enlaces y textos de portada, entrada, pie, no existe, contacto, documentos legales y `/cuenta`; recorrido completo de CL, RE, CE, DU, DO, DS (C y D), SA, ST y SV con recarga y Atrás; cierre de sesión con dos pestañas y cambio de cuenta en la misma; intento directo con sesiones de otro proveedor y anónimas sobre cuentas con perfil y membresía, y con una sesión de Google sin perfil. Sin CRÍTICO ni ALTO; 1 medio y 4 bajos (§4b) | `fase-2/pendientes-del-cierre` |
| 2026-10-14 | Arreglos de la tercera pasada (no es una pasada nueva): los cinco de §4b. Además, el nombre de Google llega a términos sin espacios sobrantes y la banda "¿Tienes una distribuidora?" de la portada lleva a una visita a `/registro?desde=/distribuidora/nueva` (PLAN §11). Quedan con `test.fail` las dos del alta de §4b | `fase-2/pendientes-del-cierre` |
| 2026-10-15 | No es una pasada: filas de §3 para el personal, los ayudantes y la nota de la plataforma (paso 3.2, solo lado de datos). La fila "darse un rol" deja de incluir "cambiar el rol de otro", que ahora puede el titular con sus límites | `fase-3/catalogo` |
| 2026-10-15 | No es una pasada: filas de `/central/personal` y `/unirme` en §1 y §2 (pantallas del paso 3.2). **Falta la pasada de `role-walker`** | `fase-3/catalogo` |
| 2026-10-15 | No es una pasada: la central cambia el catálogo y los precios igual que el titular (decisión del usuario, PLAN §11); filas de `/central/catalogo` en §1, §2 y §3. **Falta la pasada de `role-walker`** | `fase-3/catalogo` |
| 2026-10-15 | Cuarta pasada, sobre el catálogo (3.1) y el personal, las invitaciones y los ayudantes (3.2), a 390 y 1440 px en claro y oscuro: precios raros, balón completo igual o más barato, marcas largas, invisibles o con emojis, "Otro peso", doble clic, reordenar con teclado, quitar y poner a la venta, `/d/{slug}` y el buscador; dos personas editando el mismo producto; Atrás y recarga con el formulario abierto; suspensión en vivo con el formulario abierto; invitar sin y con correo, unirse sin sesión pasando por ingreso y términos, enlace usado, anulado, vencido, cortado, editado, de otra distribuidora o de otra cuenta, cambio de cuenta en la misma pestaña, repartidora en dos distribuidoras; cambio de rol, desactivar y reactivar con el panel abierto; co-titular y nota de la plataforma; ayudantes hasta el tope; ruta e intento directo con el SDK de cada rol contra productos, invitaciones, miembros, ayudantes y la nota (todo lo prohibido, rechazado). Filas nuevas en §2. Sin CRÍTICO ni ALTO; 4 medios y 5 bajos (§4b) | `fase-3/catalogo` |
| 2026-10-15 | Arreglos de la cuarta pasada (no es una pasada nueva): las nueve de §4b, más las invitaciones vencidas plegadas y los botones de cada invitación a 390 px. Quedan con `test.fail` las dos del alta de §4b | `fase-3/catalogo` |
| 2026-10-16 | No es una pasada: filas de §3 para vehículos (3.3) y stock de planta (3.4), solo lado de datos. Titular y central escriben los dos (decisión del usuario); el reparto lee los vehículos y no ve el stock. **Falta la pasada de `role-walker`** cuando haya pantallas | `fase-3/vehiculos-stock` |
| 2026-11-15 | No es una pasada: filas de `/central/vehiculos`, `/central/stock`, `/central/promociones`, `/reparto/vehiculos` y `/reparto/promociones` en §1 (pantallas de 3.3–3.5). En celular la barra agrupa "Catálogo" (con Promociones) y "Planta" (Stock y Vehículos) con pestañas arriba; en escritorio cada pantalla tiene su entrada. E2E `tests/e2e/flows/plant-and-promotions.spec.ts`. **Falta la pasada de `role-walker`** | `fase-3/pantallas-stock-promos` |
| 2026-11-15 | Quinta pasada, sobre vehículos, stock de planta y promociones (3.3–3.5) y la barra agrupada del celular, a 390 y 1440 px: titular, central y reparto de A y de distribuidoras propias de la prueba; visitante, sin términos, sin correo confirmado, cliente y dueño de B por URL directa e intento directo contra las reglas (leer stock y bitácora, listar vehículos y promociones, escribir vehículo, promoción y stock: todo lo prohibido, rechazado); suspendida, pago pendiente y prueba vencida en solo lectura sin un botón; suspensión en vivo con formularios abiertos; dos pestañas y cambio de cuenta; doble clic, vacíos, emojis, textos largos, placas repetidas o en minúsculas, cantidades raras, urgencia inventada, rebajas fuera de rango, promociones superpuestas, Atrás y recarga. Filas nuevas en §2. Un ALTO, cinco medios y varios bajos (§4b) | `fase-3/pantallas-stock-promos` |
| 2026-11-15 | Arreglos de la quinta pasada (no es una pasada nueva): el ALTO, los cinco medios y los bajos de §4b. Quedan con `test.fail` las dos del alta de §4b | `fase-3/pantallas-stock-promos` |
| 2026-11-21 | No es una pasada: mejoras de UX del personal (3.2). `/unirme` con otra cuenta: "Esta invitación no es para esta cuenta." (mismo texto si no existe), "Ingresar con otra cuenta de Google" como botón principal; la cabecera dice "Cambiar de cuenta" en lugar de "Salir"; el foco empieza en el título y "Saltar al contenido" ya no pierde el enlace. `/central/personal`: "Creada …" en cada invitación, "Sin correo: la puede usar quien tenga el enlace", botones de fila de 44 px en celular y qué pasa con la sesión abierta al cambiar el rol. **Falta la pasada de `role-walker`** | `fase-3/ux-personal` |
| 2026-12-05 | Sexta pasada, sobre las pantallas de pedido del cliente (4.2, 4.6: `/d/{slug}/pedir`, `/pedidos`, `/pedidos/{id}`), a 390 y 1440 px: visitante, sin términos, sin correo confirmado, cliente, otra cuenta, repartidor, central, titular, dueño de B, suspendida, prueba vencida y plataforma contra el pedido de otra persona, el de otra distribuidora y el que no existe; intento directo contra las reglas (leer pedido, contacto y bitácora, listar, cancelar y calificar ajenos); distribuidora suspendida a mitad del formulario; dos pestañas, cierre de sesión en una y cambio de cuenta; formulario vacío, con espacios, 400 letras y emojis; Recarga y Atrás. Filas nuevas en §1, §2 y §3. Un ALTO arreglado (§4b) | `fase-4/pantallas-pedido` |
| 2026-12-05 | No es una pasada: filas de `/reparto`, `/reparto/jornada` y de las acciones del repartidor (jornada, pedidos por tomar, aceptar, pedido en curso, cobro) en §1 y §2 (pantallas de 4.5 y del mínimo de 5.1–5.2). Las filas de la central y del titular sobre estos pasos (aprobar, asignar, cancelar) llegan con sus pantallas (paso 4.4 y 5.2). Sin recorrer todavía con `role-walker` | `fase-4/pantallas-reparto` |
| 2026-12-05 | Séptima pasada, sobre las pantallas de la central (`/central/pedidos`, `/central/jornadas`, pedido por teléfono, asignar, pasar, cancelar con nota, bloquear y desbloquear) y del repartidor (`/reparto`, `/reparto/jornada`, aceptar, "Cómo llegar" `geo:` en Android y Google Maps en escritorio, avisos de uso de datos, cobro, entregado), a 390 y 1440 px: las cuatro rutas nuevas contra visitante, sin correo, sin términos, cliente, repartidor, central, titulares de A, B y C y plataforma (403 propia, nunca en blanco; 404 dentro de cada área); jornada de punta a punta con doble clic, recarga y Atrás; dos pestañas con cierre de sesión; cambio de cuenta en el mismo navegador; suspensión y pérdida del rol con el tablero abierto; cuenta bloqueada que pide y lee "No pudimos enviar tu pedido…"; intento directo contra `blockedCustomers` (crear, leer, listar y borrar con titular de B, repartidor, plataforma y la propia cuenta: todo rechazado) y contra pedidos, contactos, jornadas y stock de otra distribuidora; sin conexión. Un MEDIO (§4b); el aviso "Es tuyo" se dibuja sobre la barra fija a 390 px en la captura, sin impedir el toque | `fase-4/personal` |
| 2026-12-14 | Octava pasada, antes de cerrar la fase 4, sobre ofertas en el pedido (apagada, agotada o terminada con el formulario abierto; cuatro ofertas con el tope de 3; mejor de dos ofertas), pedido por teléfono (cambio de ventana, promociones que no cargan y reintento), calificación (repartidor que pidió y entregó el suyo, repartidor ascendido a central), términos y privacidad de una edición anterior (repartidor con 0.7/0.8, cliente con la edición vencida a mitad del formulario), y recorrido con capturas de cliente, repartidor, central, titular, titular de una suspendida y plataforma a 390 y 1440 px. Un MEDIO arreglado (la pregunta de calificar salía a quien entregó su propio pedido y fallaba en silencio); un hallazgo sin causa establecida (recarga de `/reparto` con jornada aprobada sin pedidos en la prueba con `approveShiftOf`, `test.fail`). Test: `tests/e2e/flows/role-walker-closing.spec.ts` | `fase-4/roles-cierre` |
| 2026-12-15 | No es una pasada: filas de `/central/jornadas/:id`, pausar y reanudar desde la oficina, "Por liquidar", liquidar (solo titular), el número de Yape o Plin de la ficha, el pago en el pedido del cliente y la lectura directa de una liquidación por la central. Probadas en `tests/e2e/flows/office-settlement.spec.ts`; sin recorrer todavía con `role-walker` | `fase-5/pantallas-oficina` |
| 2026-12-16 | Novena pasada, sobre jornada, cobro, pausa, cuadre y liquidación (5.1–5.5) a 390 y 1440 px: repartidor (abrir con la pista del kilometraje, aprobación de la central, aceptar, en camino, llegué, los 30 s, efectivo con vuelto, Yape y Plin con y sin número, pausa propia y de la oficina en vivo, no terminar con pedido en mano, kilometraje vacío/bajo/enorme, cuadre, su liquidación con kilometraje corregido y el historial), central (pausar con pregunta, "Por liquidar" sin dinero, "Liquidadas", URL directa a una liquidación: 403 al leerla), titular (liquidar con y sin diferencia, nota con emoji, kilometraje corregido, vista cerrada, número de Yape o Plin que devuelve la ficha a revisión y se aprueba), cliente (línea de Yape en curso, "Pagaste con…" con vuelto y comprobante), visitante, repartidor y titular de B (todo rechazado, también por reglas), suspendida en vivo (sin pausa, sin entregar, liquidar en solo lectura), términos 0.9 y privacidad 0.10 vencidos. Dos MEDIO y un BAJO (§4c) | `fase-5/q-rw` |
| 2026-12-16 | Arreglos de la novena pasada (no es una pasada nueva): las tres de §4c, más los botones de pago con su ancho a 390 px y la pastilla "Sobra" con un más en vez de las barras de pausa | `fase-5/pantallas-reparto` |
| 2026-12-16 | No es una pasada: fila del cobro con Yape o Plin solo con número de la distribuidora (decisión anti-robo). Lado de datos y reglas en `fase-5/yape-sin-numero`; la pantalla que esconde Yape y Plin llega aparte. Sin recorrer todavía con `role-walker` | `fase-5/yape-sin-numero` |
| 2026-12-17 | No es una pasada: hallazgos del `ux-reviewer` sobre instalar y la versión nueva (7.1–7.2): botones de 56 px en la franja de las rutas del repartidor, texto de confirmación nuevo y foco devuelto, sin «Después» mientras actualiza, segunda traba con su línea, la franja entera al volver al inicio del área, la tarjeta de `/reparto` libre de la barra inferior a 360 px y el panel de `/cuenta` como otra vía del repartidor. Probadas en `tests/e2e/field/pwa.spec.ts` y `pwa-street.spec.ts`; sin recorrer todavía con `role-walker` | `fase-7/instalable` |
| 2026-12-22 | Recorrido por rol previo a unir 4.8 y 4.9 (`role-walker-book.spec.ts`), a 390, 360 y 1440 px, claro y oscuro: fila del buscador por dirección y columna del super admin en la libreta |
| 2026-12-23 | Pasada de `role-walker` solo sobre `/unirme` tras el esqueleto «Entrando a tu panel», a 390 y 1440 px, claro y oscuro, con red lenta, sin conexión, recarga, Atrás, doble pulsación y dos pestañas. Sin CRÍTICO ni ALTO; lo anotado queda en `tests/e2e/flows/role-walker-join.spec.ts`. No se repitieron los intentos directos con el SDK (no cambiaron reglas) | `fase-4/libreta-clientes` |
| 2026-12-23 | Recorrido antes de unir `fase-4/unirme-arreglos`, a 390 y 1440 px: `/unirme` con cada tipo de invitación (reparto, central, titular, otro correo, vencida, usada, anulada, inexistente, de una suspendida, cortada) y con cada rol; 403, 404, 500, parte que no se descarga, versión nueva y sin conexión desde la navegación y la dirección directa de cada rol, pulsando cada botón, con Atrás, Adelante y cierre de sesión en otra pestaña. Sin CRÍTICO, ALTO ni MEDIO; un BAJO (botones del 403 y del 404 en fila en celular), corregido el mismo día en la pantalla de error común; su prueba en `tests/e2e/flows/role-walker-errors.spec.ts`. Claro solamente; sin intentos directos con el SDK | `fase-4/unirme-arreglos` |
| 2026-12-23 | Arreglos de la pasada sobre `/unirme` y la libreta (no es una pasada nueva): los cuatro de §4b del 2026-12-23 | `fase-4/libreta-borrado` |
| 2026-12-25 | Arreglos de las pasadas sobre la libreta, el pedido por teléfono y `/unirme` (no es una pasada nueva): los tres de §4b del 2026-12-25 (foco tapado por la barra inferior en celular, foco tras registrar un pedido por teléfono, `/unirme` que se recupera solo al volver la conexión) | `fase-4/foco-visible` |
| 2026-12-26 | Pasada sobre `fase-4/foco-visible` a 360×640, 390 y 1440 px: el repartidor con el teclado de punta a punta, el pedido por teléfono de la central y `/unirme` sin señal. USABLE; sin CRÍTICO, ALTO ni MEDIO; dos BAJO (§4b). Su prueba en `tests/e2e/flows/role-walker-foco-visible.spec.ts` | `fase-4/foco-visible` |
| 2026-12-26 | Pasada sobre `fase-4/foco-repartidor` a 360×640, 390×844 y 1440×900: el repartidor de punta a punta con teclado y con el dedo (pasos, puerta, cobro con montos que alcanzan, que no y absurdos, doble toque, recarga, Atrás y Adelante, teclado numérico), Tab y Shift+Tab con avisos, «Saltar al contenido», y la central con un aviso abajo a 360×640. USABLE; sin CRÍTICO, ALTO ni MEDIO; un BAJO (§4b). Su prueba en `tests/e2e/flows/role-walker-foco-repartidor.spec.ts` | `fase-4/foco-repartidor` |
| 2026-12-28 | Pasada sobre `fase-4/avisos-bajos` a 360×640, 390×844 y 1440×900, claro y oscuro, con dedo y con teclado: el repartidor de punta a punta (aceptar, pasos, puerta con dirección corta y muy larga, barra de «Entregado» e «Ir al cobro», efectivo, Yape y Plin, «Entregado», final de `/reparto` y `/reparto/jornada`, recarga, Atrás y Adelante, segunda pestaña) y la central con el pedido por teléfono y la ficha. Solo repartidor y central; sin intentos directos con el SDK. USABLE; sin CRÍTICO ni ALTO; un MEDIO (§4b). Su prueba en `tests/e2e/flows/role-walker-avisos-bajos.spec.ts` | `fase-4/avisos-bajos` |
