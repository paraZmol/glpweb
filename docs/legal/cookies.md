# Cookies y almacenamiento en tu dispositivo

> **BORRADOR v0.11 (2026-12-30) — pendiente de revisión por un profesional antes del lanzamiento.**

Hornilla guarda en tu navegador solo lo necesario para funcionar. **No usa cookies de publicidad
ni de seguimiento, ni herramientas de analítica de terceros.**

## Qué se guarda

| Qué | Para qué | Cuánto dura |
|---|---|---|
| Sesión iniciada | No pedirte ingresar con Google cada vez | Hasta que cierres sesión |
| Copia local de tus datos recientes (tu perfil, las distribuidoras que consultaste con sus productos y precios, tus direcciones guardadas y, cuando existan los pedidos, tus pedidos con su contacto: nombre, celular y dirección). Si trabajas en una distribuidora, también lo que abriste de su panel según tu rol: por ejemplo su personal, sus promociones, sus vehículos y, si eres titular o central, su stock, su bitácora de ajustes con el nombre de quien hizo cada uno y las fichas de la libreta de clientes que abriste (nombre, celular, dirección, referencia y punto de su puerta); si eres repartidor, la ficha de la libreta del pedido por teléfono que llevaste; si eres repartidor, además, cuando existan, las jornadas (con tu nombre, el vehículo, el ayudante, la carga y el kilometraje) y, de las que se liquidaron, su liquidación (lo que devolviste, lo que se contó, el kilometraje declarado y el final, y la nota), que también guarda así el titular, junto con la lista de jornadas liquidadas (el titular y la central, sin dinero) y el último kilometraje de los vehículos, los pedidos que leíste y el contacto y la bitácora de los que llevaste. Un dato que dejas de poder leer (por ejemplo, el contacto de un pedido ya entregado) no se borra de la copia en ese momento: se borra al cerrar sesión | Abrir rápido, funcionar con mala señal y gastar menos datos | Hasta que cierres sesión: al cerrarla se borra de este dispositivo. Si el navegador no deja borrarla en ese momento, se borra la próxima vez que abras Hornilla, antes de usarla. Si usas Hornilla sin cuenta, la copia solo contiene fichas públicas de distribuidoras y los productos y precios que publican, y dura hasta que borres los datos del sitio |
| Último punto desde el que buscaste distribuidoras: sus coordenadas, redondeadas a tres decimales (unos cien metros), la fecha y la hora en que se guardó, si las dio tu dispositivo o las elegiste tú (buscando la dirección, en el mapa o escribiéndolas) y, si buscaste tu dirección, el texto de la dirección que elegiste (hasta 160 caracteres; es más preciso que el punto redondeado). Se guarda aunque no tengas cuenta | Mostrarte otra vez quién llega hasta ahí sin volver a preguntártelo | Hasta que toques "Olvidar esta ubicación", busques desde otro punto (que lo reemplaza) o cierres sesión. Con cuenta o sin ella, caduca a los 30 días de haberse guardado: volver a ver la lista no renueva ese plazo. Pasado el plazo se borra la siguiente vez que abres el buscador de Hornilla; si no vuelves a abrirlo, queda sin usar hasta que borres los datos del sitio |
| Distribuidora elegida, junto con el identificador interno de tu cuenta (solo si trabajas en una distribuidora) | Abrir tu panel en la última distribuidora que elegiste | Hasta que elijas otra o cierres sesión |
| Marca interna de la sesión en este dispositivo (un código al azar, que no te identifica) | Saber qué copia local hay que borrar al cerrar sesión y terminar de borrarla si quedó pendiente | Hasta que se borra la copia local |
| Marca de que ya viste el aviso de almacenamiento | No mostrártelo cada vez | Hasta que borres los datos del sitio. Cerrar sesión no la borra |
| Marca de que cerraste la invitación a instalar Hornilla en la portada ("Ahora no") o en el inicio del repartidor ("Ahora no" o "Entendido"). Solo dice que la cerraste en este dispositivo; no contiene datos tuyos | No volver a mostrarte esa invitación en este dispositivo: cerrarla en un lugar la quita de los dos. El botón "Instalar" de la cabecera y el de "Tu cuenta" siguen disponibles | Hasta que borres los datos del sitio. Cerrar sesión no la borra |
| Fecha de tu última descarga de "Descargar mis datos" (en "Tu cuenta"), guardada junto al identificador interno de tu cuenta (un código, no tu nombre ni tu correo). Solo la fecha: el archivo descargado no se guarda aquí | Permitir una descarga al día por cuenta en este dispositivo, para no agotar la capacidad gratuita diaria del servicio. No sirve para seguirte ni sale del dispositivo | Hasta que borres los datos del sitio; una descarga de otro día la reemplaza. Cerrar sesión no la borra, a propósito: si no, bastaría con cerrar e iniciar sesión para volver a descargar el mismo día |
| Archivos de la aplicación (su código, estilos, letras e iconos), que guarda el trabajador de servicio del navegador (service worker) en el almacenamiento de caché. Son los mismos para todas las personas: no contienen tus datos, ni los de ninguna distribuidora, ni tu sesión | Instalar Hornilla y abrirla sin conexión después de la primera visita | Cada versión nueva reemplaza a la anterior; los de la versión vieja se borran al activar la nueva. Si no vuelves a abrir Hornilla, quedan hasta que borres los datos del sitio. Cerrar sesión no los borra |
| Algunas fotos de la aplicación (las mismas para todos), guardadas en ese almacenamiento de caché la primera vez que las ves: hasta 40 y por un máximo de 30 días | Que se vean otra vez sin gastar datos | Hasta 30 días desde que se guardaron, o hasta que borres los datos del sitio. Cerrar sesión no las borra |

El modo claro u oscuro no se guarda: la aplicación sigue el ajuste de tu dispositivo.

El archivo de "Descargar mis datos" se arma en tu dispositivo y lo guarda tu navegador donde
guarda cualquier descarga; Hornilla no lo envía a nadie ni lo guarda en su almacenamiento. Mientras
la página siga abierta, ese archivo ya armado queda en la memoria de la pestaña para volver a
guardarlo sin leer de nuevo tus datos; desaparece al cerrarla o recargarla y al cerrar sesión.

El último punto de búsqueda, con la dirección elegida, se queda en tu dispositivo: no se guarda
en tu cuenta ni se envía a Hornilla. La lista de distribuidoras se descarga igual para todos y es tu navegador el que calcula
cuáles llegan hasta ese punto.

El mapa no guarda nada tuyo, ni en "Tus direcciones" ni en el buscador de la portada, el pedido por
teléfono o la libreta de clientes: la biblioteca que lo dibuja no usa cookies ni
almacenamiento. Las imágenes del mapa las pide tu navegador a OpenStreetMap y las guarda en su
caché normal de imágenes, como cualquier página, hasta que el navegador la vacíe; OpenStreetMap
es un tercero que recibe esas peticiones, no una herramienta de seguimiento de Hornilla (ver la
política de privacidad, sección 5). Hornilla no guarda tu último mapa ni tus búsquedas de
direcciones: los resultados de una búsqueda se recuerdan solo en la memoria de la pestaña abierta,
para no repetirla, y desaparecen al cerrarla o recargarla. La única dirección que se guarda es la
que elegiste en el buscador de la portada, como parte del último punto de búsqueda (arriba). El
campo de dirección del buscador permite que tu navegador te sugiera direcciones que él mismo tenga
guardadas (autocompletar); esas sugerencias son del navegador, y lo que haya en el campo no sale
de tu dispositivo hasta que tocas "Buscar".

Si la aplicación no puede cargar una parte de sí misma porque salió una versión nueva, ofrece un
botón para actualizar y, al tocarlo, guarda en el almacenamiento de sesión de la pestaña la hora
de ese intento (no te identifica ni contiene datos tuyos). Sirve para no ofrecer la misma
actualización en bucle si falla; se borra al cerrar la pestaña y nunca sale del dispositivo.

Técnicamente se usan el almacenamiento local, la base de datos interna del navegador, el
almacenamiento de caché del navegador con su trabajador de servicio (solo para los archivos y las
fotos de la aplicación, que son iguales para todos) y, solo para esa marca, el almacenamiento de
sesión de la pestaña. Hornilla no crea cookies propias. El servicio de Google que aloja las cuentas y los datos (Firebase) guarda en
esas mismas áreas sus propios registros técnicos, por ejemplo para coordinar varias pestañas
abiertas o para terminar el ingreso con Google cuando el navegador no deja abrir una ventana;
Hornilla no los usa para publicidad ni para seguirte. Al tocar "Continuar con Google", que es la
única forma de ingresar, se abre una ventana de Google, que usa sus propias cookies para reconocer tu cuenta de Google según su política;
Hornilla no las lee.

## Instalar Hornilla y abrirla sin conexión
El trabajador de servicio solo guarda archivos de la propia aplicación, los mismos para todas las
personas. **No guarda ni intercepta** tus datos, tu sesión ni lo que se lee de las cuentas y bases
de datos (eso sigue en la copia local de arriba), ni las imágenes del mapa ni la búsqueda de
direcciones: esas peticiones van directo del navegador a sus servicios, sin pasar por él. Por eso
cerrar sesión no borra estos archivos y no hace falta. Cuando hay una versión nueva, la aplicación
te avisa y tú decides cuándo actualizar; mientras tanto, cada hora con la aplicación abierta y
al volver a ella tras un rato en otra aplicación (como mucho una vez cada diez minutos),
tu navegador le pregunta a Hornilla (a la misma dirección de la aplicación, a nadie más) si hay
una versión nueva, como cualquier carga de la página. Para instalarla, el navegador usa un archivo
de descripción de la aplicación (nombre, colores e iconos) que no contiene datos tuyos. Nada de
esto envía información tuya a terceros ni sirve para seguirte. Borrar los datos del sitio desde los
ajustes del navegador también borra estos archivos.

## Lo que se añadirá más adelante
Todavía no existe. Esta página se actualizará antes de activarlo:
- Identificador para avisos, para enviarte el estado de tu pedido si lo permites; durará hasta
  que desactives los avisos o cierres sesión.

## Qué puedes hacer
- Tocar "Cambiar" y luego "Olvidar esta ubicación" en el buscador borra el último punto de
  búsqueda y la dirección elegida, tengas o no cuenta.
- Cerrar sesión borra de este dispositivo la sesión iniciada, la copia local de tus datos, la
  distribuidora elegida y el último punto de búsqueda, también en las otras pestañas de
  Hornilla que tengas abiertas. Solo quedan la marca de que ya viste el aviso de almacenamiento,
  la de que cerraste la invitación a instalar, la fecha de tu última descarga de tus datos y los
  archivos y fotos de la aplicación (tabla de arriba). Si el navegador se cierra justo en ese
  momento, lo que falte se borra la próxima vez que abras Hornilla en ese dispositivo.
- Si hiciste cambios sin conexión que todavía no se enviaron, al cerrar sesión la aplicación te
  avisa antes: si cierras igual, esos cambios se pierden.
- Si tu sesión termina sin que tú la cierres (por ejemplo, porque la cuenta se deshabilita o se
  elimina), la copia local y el último punto de búsqueda se borran cuando la aplicación lo
  detecta: al abrirla o, con la aplicación abierta, como mucho alrededor de una hora después. Si no vuelves a abrir Hornilla en
  ese dispositivo, la copia se queda ahí hasta que borres los datos del sitio.
- Puedes borrar los datos del sitio desde los ajustes de tu navegador; tendrás que volver a ingresar.
- En un dispositivo compartido o prestado, cierra sesión al terminar. El borrado usa el mecanismo
  normal del navegador y no sobrescribe el disco: si quieres más seguridad, borra además los
  datos del sitio.
- El permiso de ubicación solo se pide cuando tocas "Usar mi ubicación" (en el buscador o al
  registrar una distribuidora) o, si eres repartidor, "Estoy en la puerta: guardar este punto",
  después de leer para qué se usa. Puedes negarlo y buscar tu dirección, marcarla en el mapa o
  escribir el punto a mano: la aplicación funciona igual. Se concede y se retira desde tu navegador o celular.
- El permiso de avisos todavía no se pide.

## Aviso en la aplicación
Como solo se usa almacenamiento necesario, Hornilla muestra un aviso informativo la primera vez,
con enlace a esta página, y no un panel de consentimiento. **Si en el futuro se añade analítica o
publicidad, antes se pedirá tu consentimiento expreso** y esta página se actualizará.

## Historial de cambios
- 0.11 (2026-12-30): la invitación a instalar Hornilla también aparece en la portada (y un botón
  en la cabecera de las páginas públicas, que no guarda nada). Cerrarla con "Ahora no" pone la
  misma marca que ya se declaraba para el inicio del repartidor (cerrarla en un lugar la quita de
  los dos); no se guarda nada nuevo. No se
  añade ninguna cookie, analítica ni tercero.
- 0.10 (2026-12-29): paso 10.2b-a del plan, "Descargar mis datos". Se declara la fecha de la última
  descarga, guardada en el almacenamiento local con el identificador interno de la cuenta, que no se
  borra al cerrar sesión; que el archivo descargado lo guarda el navegador como cualquier descarga y
  el ya armado vive solo en la memoria de la pestaña. Se corrige qué queda al cerrar sesión, que
  ya no nombraba la marca de la invitación a instalar ni los archivos de la aplicación (declarados
  en la 0.8). No se añade ninguna cookie, analítica ni tercero.
- 0.9 (2026-12-21): pasos 4.8 y 4.9 del plan. El último punto de búsqueda guarda además, si
  buscaste tu dirección, el texto de la dirección elegida, que se borra con él. La copia local de
  titulares y central incluye las fichas de la libreta de clientes que abrieron, y la del
  repartidor, la del pedido por teléfono que llevó; se borra igual al cerrar sesión. El mapa
  aparece también en el buscador de la portada, el pedido por teléfono y la libreta, y tampoco
  guarda nada; los resultados de una búsqueda viven solo en la memoria de la pestaña. El permiso
  de ubicación del repartidor en la puerta. No se añade ninguna cookie, analítica ni tercero.
- 0.8 (2026-12-17): pasos 7.1 y 7.2 del plan (aplicación instalable y sin conexión). Se declaran los
  archivos de la aplicación y algunas fotos, que guarda el trabajador de servicio en la caché del
  navegador (iguales para todos, sin datos personales ni de las cuentas; cerrar sesión no los
  borra), la marca de que se cerró la invitación a instalar (almacenamiento local) y la consulta
  de versión nueva a la propia aplicación (cada hora y al volver a ella, como mucho una vez cada
  diez minutos). El identificador para avisos sigue pendiente.
  No se añade ninguna cookie, analítica ni tercero.
- 0.7 (2026-12-16): fase 5 del plan. La copia local puede incluir la liquidación de una jornada, solo en el dispositivo del titular y del repartidor que la leyeron, y la lista de jornadas liquidadas y el último kilometraje de un vehículo, y se borra igual al cerrar sesión. No hay nada nuevo de otro tipo: la fase 5 no añade cookies ni otro almacenamiento.
- 0.6, pantallas de error (paso 4.7 del plan; la 0.6 no se había publicado, por eso se amplía en
  lugar de abrir una 0.7): se declara la marca de la hora del último intento de actualizar la
  aplicación, que se guarda en el almacenamiento de sesión de la pestaña y desaparece al cerrarla.
  No hay nada nuevo de otro tipo.
- 0.6 (2026-11-22): se aclara que el mapa de "Tus direcciones" (paso 4.1 del plan) no guarda cookies
  ni almacenamiento de Hornilla, y que sus imágenes, pedidas a OpenStreetMap, quedan en la caché
  normal de imágenes del navegador. La copia local ya nombraba las direcciones. Paso 4.3 del plan
  (la 0.6 no se había publicado, por eso se corrige en lugar de abrir una 0.7): la copia local
  nombra los pedidos con su contacto, las jornadas y lo que lee un repartidor, y avisa de que un
  dato que se deja de poder leer sigue en la copia hasta cerrar sesión. No hay nada nuevo de otro
  tipo: sigue siendo la misma copia que se borra al cerrar sesión.
- 0.5 (2026-11-15): la copia local nombra lo que guarda quien trabaja en una distribuidora: lo que
  abrió de su panel, incluidos sus promociones, vehículos, stock y bitácora de ajustes (pasos 3.3
  a 3.5 del plan). Se borra igual al cerrar sesión. No se guarda nada nuevo de quien pide gas.
- 0.4 (2026-10-14): la copia local incluye ahora los productos y precios que publican las
  distribuidoras consultadas (catálogo, paso 3.1 del plan), también si usas Hornilla sin cuenta.
  No se guarda nada nuevo de ti.
- 0.3 (2026-10-12): a Hornilla se ingresa solo con una cuenta de Google. Sale de la tabla el
  nombre y el celular que antes esperaban en la pestaña entre el registro y la aceptación de los
  términos: ya no existe ese registro, y Hornilla deja de usar el almacenamiento de sesión de la
  pestaña. La sesión iniciada evita volver a ingresar con Google, no escribir una contraseña.
- 0.2 (2026-10-11): desde esta versión cada cambio de este texto lleva número nuevo. El
  contenido es el de la séptima redacción de la 0.1.
- 0.1, séptima redacción (2026-10-11): tercera revisión de cumplimiento. Se precisa que el
  último punto de búsqueda caduca a los 30 días de haberse guardado (no de la última vez que se
  usó), que se borra al abrir el buscador pasado ese plazo y que guarda fecha y hora; que una
  pestaña duplicada hereda el nombre y el celular pendientes del registro.
- 0.1, sexta redacción (2026-10-11): el último punto de búsqueda se guarda redondeado a unos
  cien metros, con su fecha, y se descarta solo a los 30 días; el destino al que ibas antes de
  registrarte viaja en el historial de la pestaña, no en el almacenamiento.
- 0.1, quinta redacción (2026-10-11): se añade el nombre y el celular del registro, que quedan en
  la pestaña hasta que se verifica el correo y se aceptan los términos; cerrar sesión los borra;
  si el navegador se cierra al cerrar sesión, el borrado termina al abrir Hornilla de nuevo.
- 0.1, cuarta redacción (2026-10-10): segunda revisión de cumplimiento. Se añade el último punto
  de búsqueda, que se guarda también sin cuenta y se borra con "Olvidar esta ubicación" y al cerrar
  sesión; se explica que no sale del dispositivo; el permiso de ubicación ya se pide, tras tocar
  un botón; se aclara qué copia local queda cuando se usa Hornilla sin cuenta y que el servicio de
  Google guarda sus propios registros técnicos.
- 0.1, tercera redacción (2026-10-10): cerrar sesión ahora borra la copia local y la
  distribuidora elegida, en todas las pestañas; se explica qué pasa con los cambios sin enviar y
  cuando la sesión termina sin que la cierres; se añade la marca interna de la sesión.
- 0.1, segunda redacción (2026-10-10): primera revisión de cumplimiento. La tabla dice lo que la
  aplicación guarda hoy; se corrige que cerrar sesión no borra la copia local ni la distribuidora
  elegida; se aclara que el modo claro u oscuro no se guarda y que los archivos sin conexión y el
  identificador para avisos todavía no existen; se menciona la ventana de Google.
- 0.1 (2026-10-10): primer borrador.
