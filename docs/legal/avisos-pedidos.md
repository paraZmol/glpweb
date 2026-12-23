# Avisos de pantalla de los pedidos (pasos 4.2 a 4.6)

> Textos para pegar en las pantallas de pedidos. **No es un documento legal versionado** (no se
> acepta ni se muestra en `/terminos`): son los avisos que deben coincidir con
> `docs/legal/privacidad.md` (0.12), `docs/legal/terminos.md` (0.11) y `docs/legal/cookies.md` (0.9). Si cambia uno de esos, se
> revisan estos. Borrador pendiente de revisión por un profesional. Lo que va entre `[ ]` lo
> pone la pantalla con datos reales. Revisión de cumplimiento del 2026-11-22, puesta al día el 2026-11-28 (contacto del pedido aparte y jornadas) y el 2026-12-05 (avisos del formulario más cortos, condiciones plegadas; aprobados por revisión legal), y el 2026-12-13 (la calificación es de la entrega y el repartidor no la ve; términos 0.8 y privacidad 0.9: promociones en el pedido, bloqueo, botón «Llamar al…»).
> Puesto al día el 2026-12-15 con la fase 5 (sección 9: Yape o Plin, comprobante, pausa, cierre y liquidación de la jornada).
> Puesto al día el 2026-12-20 con la fase 9 (sección 10: aviso del plan en la oficina y decisiones de la plataforma) y revisado por `legal-compliance` el 2026-12-21 (sección 10.3: cambios a los textos y términos 0.10, aplicados el mismo día).
> Puesto al día el 2026-12-21 con los pasos 4.8 y 4.9 (sección 3b: libreta de clientes; sección 11: cambios pendientes en privacidad, términos y cookies, que exigen versión nueva y reaceptación).
> Revisado por `legal-compliance` el 2026-12-22 (sección 3b: textos nuevos de la ficha creada en la libreta, de la búsqueda —un solo aviso en la ficha— y del punto de la puerta con la precisión del GPS; sección 11: mensajes de sin conexión del buscador). Privacidad 0.12, términos 0.11 y cookies 0.9 siguen describiendo la app: no cambian.
> Revisado por `legal-compliance` el 2026-12-23 (§3b: ficha borrada mientras se edita o se anota un pedido). Privacidad 0.12, términos 0.11 y cookies 0.9 no cambian.
> Reglas: ninguna casilla marcada de antemano, enlaces legibles, y cada texto debe seguir siendo
> cierto aunque el usuario no lea nada más.

## 1. Formulario del pedido (cliente con cuenta)

Encabezado, siempre visible junto al precio:
- `Vende y entrega [Nombre de la distribuidora]. Hornilla solo te conecta con ella.`

Antes del botón, a la vista y en este orden:
- `Total a pagar: S/ [total]. Precio final, con impuestos y reparto.`
- `Pagas al recibir, directo a [Distribuidora].` No dice qué medios acepta: la aplicación no lo sabe.
- `Tiempo estimado: unos [N] minutos (referencia, no garantía).`
- Solo si el carrito tiene alguna recarga: `Recarga: entregas un balón vacío por cada balón que recibes. Sin vacío, la entrega puede no completarse.`
- `Puedes cancelar sin costo mientras no tengan repartidor.`
- `[Distribuidora] y su repartidor verán tu nombre, celular y dirección para entregarte el pedido. Más en la Política de privacidad.` (enlace a `/privacidad`)

Plegado en un `<details>` cerrado (se abre con teclado; el texto está en la página). Su título dice qué contiene: `Condiciones del pedido: balón completo y tus datos`, o `Condiciones del pedido y tus datos` si el carrito no tiene balón completo:
- Solo con balón completo: `Balón completo: incluye el envase. No incluye regulador ni manguera, salvo que el nombre del producto lo diga.` La línea del producto dice `Balón completo (incluye envase)`.
- `Hornilla solo te conecta con la distribuidora: no cobra ni guarda tu dinero.`
- `Su repartidor ve tus datos solo cuando el pedido pasa a ser suyo y deja de verlos al entregarlo. Antes solo ve los productos y una zona de unos 1 000 metros, no tu casa.`

Botón: `Hacer pedido`. Sin casilla de aceptación: los términos ya se aceptaron al crear la cuenta. Después del botón, en este orden:
- `Al hacer el pedido pides a [Distribuidora] lo que ves aquí, a ese precio.`
- Reclamos: `¿Algo no está bien con este pedido o su precio? Reclama a [Distribuidora]: [enlace a su Libro de Reclamaciones]. Si no hay enlace: «Pídele su Libro de Reclamaciones por su teléfono: [teléfono]». También puedes avisar a Hornilla (Contacto y reclamos) o acudir al Indecopi.`

Promociones (paso 4.2, decisión del usuario del 2026-12-13; los términos 0.8, §4.11 a §4.16, ya
las describen; el formulario sigue detrás del interruptor de lanzamiento como todo el pedido de
la aplicación):
- En la tarjeta del producto con una promoción vigente: la etiqueta (`S/ 10 menos`, `15 % menos`,
  `2x1`…), su nombre, lo que ahorra o `Lleva [X], paga [Y]`, `Máximo [N] por pedido`, `Quedan [N]`
  si tiene tope total, hasta cuándo vale y sus condiciones, sin recortar.
- Se aplica sola, sin cupón ni casilla. En el resumen, cada línea con promoción lleva `Oferta`
  (o `Gratis` para la unidad gratis de «lleva X, paga Y»), su nombre y `Ahorras S/ [monto]`, y el
  precio de lista tachado como «antes» (para lectores de pantalla: `Antes S/ […]`, `Ahora S/ […]`).
  Junto al total: `Ahorras S/ [monto] con ofertas.` El total ya es el precio con promoción.
- Las unidades por encima del máximo por pedido van en su propia línea a precio de lista.
- Un pedido lleva como máximo 3 promociones distintas (`MAX_PROMOTIONS_PER_ORDER`, aceptado por el
  usuario el 2026-12-13); si aplicarían más, quedan las que más ahorran y junto al total se lee:
  `Cada pedido lleva como máximo 3 ofertas distintas: se aplican las que más ahorran.` (también en
  el resumen del pedido por teléfono, §3; solo cuando la causa es el máximo de ofertas). Además, en la tarjeta del
  producto que se queda fuera, en lugar del ahorro y con el sello de la oferta en gris, la causa: por el máximo de
  ofertas, `Esta oferta no entra: tu pedido ya tiene 3 ofertas distintas. Pagas S/ [precio] cada uno.`; porque las
  líneas del pedido pasarían el límite, `Esta oferta no entra en tu pedido. Pagas S/ [precio] cada uno.` En su línea
  del resumen: `Sin oferta: el pedido ya tiene 3 ofertas distintas.` o `Sin oferta en esta línea.`
- Si al enviar la promoción ya terminó, se agotó o cambió un precio, no se envía nada: `Los
  precios o los productos cambiaron mientras armabas tu pedido. Revisa el total y vuelve a tocar
  «Hacer pedido».` y la pantalla muestra el total nuevo.

Si el pedido no se puede hacer:
- Ya tiene uno en curso: `Ya tienes un pedido en curso con [Distribuidora]. Podrás hacer otro cuando se entregue o se cancele.`
- Fuera de la zona: `[Distribuidora] no llega hasta esta dirección.`
- Más del tope: `[Distribuidora] atiende hasta [N] balones por pedido.`
- No recibe pedidos: `[Distribuidora] no está recibiendo pedidos ahora.`
- Cualquier otro rechazo del servidor (un producto que salió de la venta mientras tanto, los pedidos todavía cerrados al público o una cuenta que esa distribuidora bloqueó, paso 4.4): `No pudimos enviar tu pedido a [Distribuidora]. Si vuelve a pasar, pídelo por teléfono a la distribuidora.` Es el mismo texto para todos, y dentro del mismo aviso, debajo del texto, la pantalla pone un botón `Llamar al [teléfono]` con el teléfono de la ficha de la distribuidora (`contactPhone`) escrito en grupos de tres cifras (`Llamar al 900 000 001`), para pedir por teléfono. El botón solo aparece en este rechazo (no en los de arriba, ni sin conexión) y solo si ese teléfono es un celular peruano válido; si no lo es, el aviso queda sin botón: la aplicación no le dice a nadie que su cuenta está bloqueada (privacidad §2 y §7 explican el bloqueo y cómo preguntar por él).

Seguridad (texto corto fijo en la confirmación y el seguimiento): `Si hueles a gas: no enciendas luces ni fuego, ventila, cierra la válvula y llama a los bomberos (116).`

## 2. Confirmación del pedido (pantalla tras crearlo)

Todo desde el pedido guardado, sin recalcular: `[Distribuidora]` (nombre, teléfono y enlace a su Libro de Reclamaciones si lo dio); cada producto con marca, nombre, peso, forma de venta (recarga o balón completo con envase), cantidad y precio (`cada uno`); en las líneas con promoción, `Oferta` o `Gratis`, `Ahorras S/ [monto]` y el precio de lista tachado; el total en soles y, si hubo promociones, `Ahorras S/ [monto] con ofertas.` (el nombre de la promoción se congela en la línea al crear el pedido, como el precio, y se lee junto a `Oferta`: `[Nombre de la promoción] · Ahorras S/ [monto]`; un pedido creado antes del 2026-12-13 no lo guarda y solo lee `Oferta`); según las líneas, los avisos de recarga y de balón completo del formulario; la dirección y la referencia; `Tiempo estimado: unos [N] minutos (referencia, no garantía)`; `Pago: al recibir, directamente a [Distribuidora]`; fecha y hora; estado. Qué más exige la ley y qué falta: sección al final.

## 3. Pedido por teléfono (central y titular)

Aviso fijo sobre el formulario (la central lo lee a quien llama):
- `Antes de anotar, avisa a quien llama: «Voy a anotar tu nombre, tu celular y tu dirección para entregarte el pedido. Los ven [Distribuidora] y el repartidor. Si quieres corregirlos o que los borremos, pídelo a [Distribuidora].»`
- Casilla sin marcar, obligatoria para guardar: `Ya le avisé a la persona que sus datos se anotan.` Es un recordatorio al personal: no se guarda (el pedido no tiene campo para ello) y no sustituye lo que la distribuidora deba hacer por su cuenta.
- Bajo los campos: `Anota solo lo necesario para entregar. No escribas DNI, correo ni datos de otras personas.`
- Promociones: las vigentes se aplican solas, igual que en la app (§1); el producto muestra la etiqueta y el nombre de la promoción, y el resumen las líneas con `Oferta` y lo que ahorra, para que la central lo diga. Si al guardar el total cambió: `El total cambió: una oferta terminó o se agotó, o cambió un precio. Revisa el total nuevo antes de registrar.` Si las promociones no se pudieron cargar, el pedido se registra igual a precio de lista (decisión del usuario del 2026-12-13), con este aviso bajo `Productos` y un botón `Volver a cargar las promociones`: `No se pudieron cargar las promociones. Puedes registrar el pedido a precio de lista: el total que ves es el que se guarda. Si la persona pregunta por una oferta, vuelve a intentar antes de registrar.`
- Total y tiempo: `Dile a quien llama el total (S/ [total]) y que los [N] minutos son un estimado. Paga al recibir, a [Distribuidora].`
- Fuera de zona: `Esta dirección queda fuera de tu zona de reparto. Confirma con la persona el precio y el tiempo antes de guardar. El pedido solo guarda el total de los productos: no cobres nada aparte que no se haya dicho.`

El pedido telefónico no pide ni guarda DNI, correo ni aceptación de la persona.

Guion corto para la llamada (la central puede leerlo tal cual; son 20 segundos):
1. `Para entregarte el pedido voy a anotar tu nombre, tu celular y tu dirección.`
2. `Los verá [Distribuidora] y el repartidor que te lo lleve, solo para esta entrega.`
3. `Si quieres corregirlos o que los borremos, se lo pides a [Distribuidora]: [teléfono].`
4. `¿Estás de acuerdo?` Si la persona no quiere dar sus datos, no se anota el pedido por teléfono con ellos (sin nombre, celular y dirección no hay entrega); no se insiste ni se anotan datos inventados.
Solo después se marca la casilla de arriba. Hecho en la pantalla el 2026-12-05.

## 3b. Libreta de clientes (paso 4.9; textos exactos)

La libreta es de la distribuidora (responsable); Hornilla solo la aloja (encargada) [confirmar con
un profesional]. Guardar a alguien va más allá de entregar el pedido de hoy, así que se pide su
permiso de palabra y la casilla **sigue sin marcar**. **Ninguna de estas pantallas debe usarse con
personas reales antes de que la privacidad 0.12 y los términos 0.11 estén publicados en la
aplicación (en el código desde el 2026-12-21, sección 11) y revisados por un profesional (10.2).**

**En el pedido por teléfono, si el número no está en la libreta.** El guion de la sección 3 sigue
igual y, solo si la central quiere guardarlo, añade:
5. `¿Quieres que [Distribuidora] guarde tu nombre, tu dirección y el punto de tu puerta para tus próximos pedidos? Así no tienes que dictarlos otra vez. Los ven solo [Distribuidora] y el repartidor que te lleve el gas, y los borramos si pasa un año sin que nos pidas o cuando tú nos digas. Es opcional: si no quieres, igual te llevamos el pedido.`
6. Solo si dice que sí, se marca la casilla.

- Casilla, sin marcar y nunca obligatoria: `Guardar en la libreta de clientes`.
- Debajo, siempre visible, una línea: `Márcala solo si la persona dijo que sí después de oír el texto.` (revisión del 2026-12-21, propuesta (a) de ux-reviewer).
- Desplegable con el guion (punto 5), con el resumen `Leer a la persona antes de marcar`; dentro, después del guion: `Si no acepta, el pedido se registra igual y sus datos no quedan en la libreta.` El guion no puede quedar fuera de la vista de quien marca: si el desplegable está cerrado, la línea de arriba remite a él.
- Si la persona dice que no, o no se le preguntó, la casilla queda sin marcar: no se insiste.

**En el pedido por teléfono, si el número ya está en la libreta** (los campos se llenan solos):
- `Este número está en la libreta. Pídele su nombre y su dirección y compáralos; no se los leas tú.` (versión corta del 2026-12-21, propuesta (b) de ux-reviewer; evita que quien llama con un número ajeno se entere de dónde vive otra persona).
- Si la persona corrige un dato y la casilla está marcada, se guarda lo nuevo. Si pide que la borren: `Bórrala desde la libreta al terminar la llamada.`
- Si la ficha se borra mientras se anota el pedido, el pedido se registra pero la ficha no se vuelve a crear, y en lugar de `Registraste el pedido [#número].` se lee un solo aviso, que queda hasta tocar `Entendido` (ux-reviewer, 2026-12-23): `Registraste el pedido [#número]. La ficha de este número se borró mientras anotabas: no se guardó. Si la persona quiere estar en la libreta, pregúntale otra vez y créala en «Libreta».` Para guardarla otra vez hay que leer el punto 5 y que la persona diga que sí.

**Pantalla de la libreta (titular y central).**
- Encabezado: `Libreta de clientes de [Distribuidora]. Solo para quien aceptó que lo guardes. La ven el titular y la central; el repartidor ve solo la ficha del pedido que lleva. Si alguien te pide corregir o borrar sus datos, hazlo ese mismo día.`
- Junto a los campos: `Anota solo lo necesario para entregar. No escribas DNI, correo, deudas ni opiniones sobre la persona.` (la referencia es texto libre: «moroso» o «agresivo» no van ahí).
- Ficha sin pedidos hace más de un año (dato `lastOrderAt`, sección 11): `Sin pedidos desde [fecha]. Si ya no te pide, bórrala.`
- Borrar: `¿Borrar a [nombre] de la libreta?` / `Se borran su nombre, su dirección, su referencia y el punto de su puerta. Sus pedidos no cambian.` / botón `Borrar de la libreta` / después `Ficha borrada.` Una ficha creada en la puerta sin nombre se muestra con su número en grupos de tres cifras.
- Búsqueda de direcciones y mapa en la ficha (revisión del 2026-12-22, hallazgo de ux-reviewer:
  había dos avisos seguidos que decían casi lo mismo). Queda **un solo aviso de la búsqueda**, la
  ayuda del campo `Buscar una dirección`, la misma del pedido por teléfono y de las direcciones del
  cliente: `Lo que escribas se envía a OpenStreetMap (Nominatim), con tu dirección IP, para
  encontrar el lugar. No enviamos tu nombre ni tu cuenta. Evita escribir datos que no sean la
  dirección.` Se quitó la línea propia de la libreta (`La búsqueda envía lo que escribes a
  OpenStreetMap. Escribe solo la dirección, sin nombres.`): la ayuda dice más (la IP, que no va la
  cuenta), es la que coincide con la privacidad 0.12 §5, va unida al campo (la lee el lector de
  pantalla al entrar en él) y su última frase cubre «sin nombres». Además, la línea quitada se
  mostraba también en la ficha de solo lectura, donde no hay búsqueda. Bajo el mapa sigue el aviso
  de las imágenes (`Mapa de OpenStreetMap: tu navegador le pide las imágenes…`): habla de otra
  petición (las imágenes, no el texto) y no se repite. La privacidad 0.12 no cambia.
- **Crear ficha desde la libreta** (revisión del 2026-12-22, hallazgo de role-walker): la ficha
  nueva guarda quién confirmó el permiso y cuándo, así que exige el mismo permiso que el pedido por
  teléfono. El editor muestra el desplegable `Leer a la persona antes de marcar` con el guion del
  punto 5 (sin la línea `Si no acepta…`, porque ahí no se anota ningún pedido), la casilla sin
  marcar `Guardar en la libreta de clientes` y debajo `Márcala solo si la persona dijo que sí
  después de oír el texto.` Si se toca «Guardar ficha» sin marcarla, no se guarda y esa misma línea
  aparece como error junto a la casilla. Visto bueno: el error no empuja a marcar, repite la
  condición. Editar una ficha existente no vuelve a pedir la casilla (la constancia ya existe y no
  cambia). Si la ficha abierta se borró mientras se editaba, no se guarda nada y la pantalla dice:
  `Esta ficha ya no está en la libreta: alguien la borró. No se guardó nada.` y cierra el editor
  (role-walker, 2026-12-23). Guardarla otra vez dejaría la constancia de un permiso que nadie
  confirmó.
- Búsqueda y filtro: `Buscar por celular` / `Con los nueve dígitos se busca en toda la libreta.` /
  `Buscando…`; filtros `Todas` y `Vencidas (N)`; en la fila, la marca `Vencida` (el texto largo
  `Sin pedidos desde [fecha]…` queda en el editor). Visto bueno.
- Sin conexión: `Sin conexión: no se puede guardar ahora.` y `Sin conexión: no se puede borrar
  ahora.` Visto bueno.
- Al editar una ficha sin mover el pin, se conserva el punto guardado y su firma (quién y cuándo),
  aunque un repartidor lo haya guardado mientras la ficha estaba abierta (PLAN §11, 2026-12-22).
  Es lo que dice la privacidad 0.12 §2 («quién puso el punto … y cuándo»).

**Repartidor, en la puerta** (pedido suyo en `arrived`).
- Botón `Estoy en la puerta: guardar este punto`, de un solo toque (revisión del 2026-12-21, propuesta (c) de ux-reviewer). Debajo, siempre visible antes de tocarlo: `Úsalo solo frente a la puerta de este cliente. Hornilla toma una sola vez la ubicación de tu celular para guardarla; no se guarda tu recorrido. Si no la das, la entrega sigue igual.` Después: `Punto guardado.` La explicación queda así antes del permiso del navegador sin guardar en el celular que ya se vio (no hace falta declarar nada nuevo en cookies). La frase `[Distribuidora] lo usará para sus próximas entregas` puede ir en la confirmación: `Punto guardado. [Distribuidora] lo usará para sus próximas entregas.`
- **Solo se ofrece si la ficha ya existe** (la persona aceptó la libreta): las reglas lo exigen desde el 2026-12-21 (sección 11, punto 1).
- **Precisión de la lectura** (field-tester, PLAN §11 2026-12-22). El celular dice cuántos metros
  puede estar errada la lectura; la app lo usa en ese momento para decidir y **no lo guarda ni lo
  envía** (solo se escriben `lat` y `lng`, comprobado en `src/data/customers-repo.ts`): no es un
  dato nuevo y la privacidad 0.12 no cambia. Hasta ±30 m se guarda; de 30 a 100 m pregunta; más de
  100 m no guarda. Textos:
  - Pregunta: `La señal es imprecisa (±[N] m): el punto podría quedar lejos de la puerta. ¿Guardar igual?`
    con `Volver a intentar` y `Guardar igual`. Dice la consecuencia por el principio de calidad
    (art. 8 de la Ley N.º 29733: los datos deben ser exactos; [confirmar con un profesional],
    pregunta 115); aplicado el 2026-12-22 (antes: `La señal es imprecisa (±[N] m). ¿Guardar igual?`).
    `Volver a intentar` toma otra lectura solo porque la persona tocó el botón: sigue siendo una
    lectura por toque, como dice la privacidad §4.
  - Más de 100 m: `La señal del GPS es muy imprecisa (±[N] m): el punto no se guardó. Espera un momento o sal a la calle y vuelve a intentar.` Visto bueno.
- Otros mensajes del botón, con visto bueno: `Buscando tu ubicación…`; `Disponible en [N] s`;
  `Sin conexión: no se puede guardar ahora.`; `No sabemos si se guardó: revisa tu conexión.`;
  `El punto de la puerta no se guardó: la ubicación llegó tarde.` (si sale de la pantalla mientras
  el GPS busca, la lectura se descarta, no se guarda); `Este punto se guardó hace unos segundos.
  Podrás guardarlo otra vez desde las [hora].` (no dice quién lo guardó); `Esta persona ya no está
  en la libreta: el punto no se guardó.` (la ficha se borró mientras llevaba el pedido: el
  repartidor ya la conocía y no se le muestra nada más de ella).
- `Cómo llegar al punto guardado` sigue el aviso de la sección 6 (abre la app de mapas del celular con ese punto).

## 4. Cancelar y sus motivos

Cliente: botón `Cancelar pedido`; confirmación `¿Cancelar este pedido? No tiene costo.`; después `Cancelaste tu pedido.` Solo puede mientras no esté asignado. Cancelar (cliente, central o titular) devuelve a cada promoción las unidades que el pedido usó (decisión del usuario del 2026-12-13); no hay texto nuevo en pantalla. Si ya lo está: `Tu pedido ya tiene repartidor. Para cancelarlo, llama a [Distribuidora]: [teléfono].`

Etiquetas de `CANCEL_REASONS`, para el personal y para el cliente cuando la distribuidora cancela (`[Distribuidora] canceló tu pedido. Motivo: …`):

| Código | Personal | Cliente |
|---|---|---|
| `customerRequest` | Lo pidió el cliente | Lo pediste tú |
| `noEmptyCylinder` | Sin balón vacío | No tenías un balón vacío para entregar |
| `customerUnreachable` | No se pudo contactar al cliente | No pudimos comunicarnos contigo |
| `outOfStock` | Sin stock | No tenía el producto disponible |
| `outOfCoverage` | Fuera de la zona de reparto | Tu dirección queda fuera de su zona |
| `duplicate` | Pedido repetido | Estaba repetido |
| `other` | Otro (la nota es obligatoria) | Otro motivo: [nota] (la nota se lee de la bitácora) |

Junto al campo de la nota de cancelación y de la nota al quitar o cambiar al repartidor: `El cliente y quien lleve el pedido pueden leer esta nota. No escribas teléfonos, direcciones ni datos de otras personas.` (el cliente lee la bitácora de su pedido, también las notas del personal; la nota vive solo en la bitácora, y el repartidor la lee solo mientras el pedido está con él: una nota de cancelación no la lee).

## 5. Calificación de la entrega

Es del trato de quien llevó el pedido, no de la distribuidora (decisión del usuario del 2026-12-13): se guarda aparte del pedido y ningún repartidor la ve ni sabe quién la puso.

- Con el pedido entregado: `¿Cómo te trató la persona que te llevó el gas?` y debajo `Califica la entrega de 1 a 5 (opcional): si fue amable y respetuosa contigo, o si te incomodó o te faltó el respeto.`
- Bajo las estrellas: `La ven solo [Distribuidora]: su titular y su central de pedidos. Quien te entregó el pedido no la ve ni sabe quién la puso. No se publica en Hornilla. Se da una sola vez y no se cambia.`
- Después: `Gracias por calificar.` y `Calificaste la entrega. Quien te la entregó no ve tu calificación.`
- Titular y central, pestaña `Calificaciones` de la pantalla de pedidos: `El trato de quien entregó, de la más nueva a la más antigua. Las ven solo quien es titular y la central, y nadie ve las de sus propias entregas.` Con 1 o 2 estrellas: `Calificación baja: conversa con quien entregó.` Sin ninguna: `Aún no hay calificaciones.` y `Cuando un cliente califique cómo lo atendió quien le entregó el pedido, la verás aquí. El personal de reparto no ve las calificaciones.`

## 6. Repartidor: antes y después de aceptar un pedido

Cada línea con promoción lleva `Oferta` (o `Gratis`) y el nombre de la promoción congelado en el pedido (si es anterior al 2026-12-13, solo `Oferta`): el repartidor cobra el total congelado del pedido, que ya la incluye.

Pendientes (el repartidor con jornada aprobada; no ve nombre, celular ni dirección):
- Encima de la lista: `Aquí ves los pedidos que nadie ha tomado: productos, total, tiempo estimado y una zona de unos 1 000 metros. El nombre, el celular y la dirección del cliente los verás solo cuando el pedido sea tuyo.`
- En cada pedido, junto a la zona: `Zona aproximada: la dirección exacta está dentro de unos 1 000 metros de este punto.` La distancia se muestra como `Unos [N] km (aproximado)`.
- Botón: `Aceptar pedido`. Bajo el botón: `Al aceptarlo, el pedido pasa a ser tuyo y verás los datos del cliente para entregarlo.`
- Sin jornada aprobada: `Para ver y aceptar pedidos necesitas una jornada aprobada por [Distribuidora].`

Pedido que ya es suyo (asignado, en camino o llegó):
- Junto al botón `Cómo llegar` (y a `Llamar` y `WhatsApp`): `Cómo llegar abre la app de mapas de tu celular (en iPhone, Google Maps) con el punto de entrega; Llamar y WhatsApp usan el celular del cliente. Úsalos solo para entregar este pedido.` En Android el enlace es `geo:` (la app que el repartidor eligió); en iPhone y computadoras, la ruta de Google Maps (privacidad §5). Si cambia, se cambia este texto. Hecho en la pantalla el 2026-12-05, junto con el aviso siguiente.
- Al abrir el pedido, bajo el nombre y la dirección: `Los datos del cliente son solo para entregar este pedido. No los uses para otra cosa ni los guardes fuera de Hornilla.`
- Al entregarlo o cancelarse (o si se lo quitan o se lo dan a otro): `Este pedido ya no está contigo: dejas de ver los datos del cliente. En tu historial quedan los productos, el total y la zona.` Si la aplicación aún tiene una copia del contacto en el dispositivo (caché), **no la muestra**: `readsContact` decide qué se enseña.
- Al cerrar sesión, si hay contactos de pedidos en el dispositivo: sin aviso especial; el aviso general de cerrar sesión ya dice que se borra la copia local.

## 7. Jornada del repartidor

Al abrir la jornada (pantalla de apertura, antes del botón que la envía):
- `Tu jornada la ve [Distribuidora]: tu nombre, el vehículo con su placa, la carga que declaras, el kilometraje de salida y, si sales con ayudante, su nombre. La aprueba el titular o la central.`
- `Declara lo que realmente cargas: lo que se apruebe sale del stock de la planta a tu nombre.`
- Botón: `Pedir salida`. Sin casilla de aceptación (los términos ya se aceptaron al crear la cuenta).
- Después: `Tu jornada espera la aprobación de [Distribuidora].` Rechazada: `[Distribuidora] rechazó tu jornada. Motivo: [nota]`.
- Al aceptar o abrir pedidos con jornada aprobada: `Mientras lleves un pedido no puedes tomar otro.`

Ayudante (campo opcional, solo si el vehículo es un camión). Quien anota o elige al ayudante es el titular o el repartidor, no la persona anotada; por eso:
- Al anotar un ayudante (titular), junto al campo del nombre: `Esta persona no tiene cuenta en Hornilla. Su nombre se guarda en la lista de ayudantes y en cada jornada en que sale, y lo ven el titular, la central y el repartidor de esa jornada. Avísale antes de anotarla: puede pedirte que se corrija o se quite.`
- Casilla sin marcar, obligatoria para guardar un ayudante nuevo: `Ya le avisé a esta persona que su nombre se anota en Hornilla.` Es un recordatorio al personal: no se guarda y no sustituye lo que la distribuidora deba hacer por su cuenta. **Hoy la pantalla no existe**: debe añadirse con la de ayudantes.
- Al elegir al ayudante al abrir la jornada: `[Nombre] saldrá contigo y su nombre quedará en esta jornada.`
- Solo el nombre: `Anota solo el nombre. No escribas DNI, teléfono ni otros datos del ayudante.`

## 7b. Bloquear una cuenta (central y titular, paso 4.4)

Junto a un pedido de la aplicación (nunca en uno telefónico: no hay cuenta). Textos en `BLOCK_COPY` de `src/features/customers/block-messages.ts`:
- Pregunta: `¿Bloquear esta cuenta?` y debajo `Esta persona ya no podrá pedir desde la aplicación. Podrá seguir pidiendo por teléfono. No se le avisa del bloqueo.`
- Campo opcional: `Motivo (opcional)`, con la ayuda `No se muestra en la app, pero la persona puede pedir una copia. Escribe solo lo que pasó con los pedidos, sin datos de la persona ni opiniones.` (hasta 200 caracteres).
- Botón `Bloquear cuenta`; después `Cuenta bloqueada.`
- Para quitarlo: `¿Desbloquear esta cuenta?`, `Esta persona podrá volver a pedir desde la aplicación.`, botón `Desbloquear`, después `Cuenta desbloqueada.` No se puede mientras la distribuidora está en solo lectura; bloquear sí.
- En la lista de cuentas bloqueadas, una cuenta eliminada se muestra como `Cuenta eliminada` (su contacto ya no existe).

## 8. Eliminar la cuenta (cuando exista el botón, 10.2b)

Cliente:
- `Al eliminar tu cuenta se borra el contacto de tus pedidos (tu nombre, tu celular y tu dirección con su referencia y su punto exacto) y las notas de su historial. En el pedido queda solo una zona de unos 1 000 metros. Se conservan los productos, el total, la forma de pago, las fechas, la calificación de la entrega y un código interno que ya no corresponde a ninguna cuenta, para el historial de la distribuidora.`
- `Una copia que tu dispositivo ya tenga no se borra al instante: se borra al cerrar sesión.`
- Si una distribuidora la bloqueó, el bloqueo se borra con la cuenta. No se dice en este texto: la cuenta no sabe que lo está (privacidad §6 lo cuenta para todos).

Repartidor:
- `Al eliminar tu cuenta tu nombre queda como «Cuenta eliminada» en tus jornadas y se borran los punteros a tu última jornada. Las jornadas se conservan, con el vehículo, la carga, el kilometraje y un código interno que ya no corresponde a ninguna cuenta, como constancia del stock que salió de la planta.`

Ayudante (no tiene cuenta; se atiende a mano a su pedido o al de la distribuidora, con `--distributor <d> --helper <hNN>`; no hay botón):
- Texto para quien la distribuidora o [correo de contacto] respondan: `Quitamos tu nombre de la lista de ayudantes y de las jornadas en que saliste: ahora dice «Cuenta eliminada». Las jornadas se conservan sin tu nombre.`

## 9. Cobro, jornada y liquidación (fase 5; textos exactos que deben mostrar las pantallas)

Todo lo de abajo es nuevo. **Hoy no existen las pantallas**: se añaden con el paso 5.x que se indica. Ninguna lleva casilla de aceptación: los términos (0.8, sección 5 punto 10 y sección 10) y la privacidad (0.9) ya se aceptaron al crear la cuenta, y nada de esto cambia la versión.

**9.1 Número de Yape o Plin (paso 5.4).** Lo escribe el titular en "Editar ficha"; es opcional.
- Bajo el campo `Número de Yape o Plin (opcional)`: `Lo verá tu repartidor al cobrar y tus clientes en su pedido. Es parte de tu ficha pública: pon el número de tu negocio, no uno personal. Hornilla no comprueba que sea tuyo ni que los pagos lleguen.`
- Si queda vacío, no se muestra ninguna línea de Yape ni Plin (ni "paga con", ni ayuda).
- El número se valida como celular peruano de 9 dígitos y no se acepta texto libre (que no pueda llevar un enlace ni un nombre).

**9.2 Repartidor al cobrar (paso 5.4).** Con el número cargado: `Yape o Plin al [número] (de [Distribuidora]). Confirma en tu celular que el pago llegó antes de marcarlo como pagado.` Sin número: `Esta distribuidora no puso un número de Yape o Plin. Cobra en efectivo.` Hornilla no verifica el pago: lo anota el repartidor. Desde el 2026-12-16 (PLAN §11, contra el robo de caja), sin número la entrega solo se cobra en efectivo: Yape y Plin no se ofrecen, y si llegan igual se rechazan con ese mismo texto.

**9.3 Cliente, con el pedido en curso (paso 5.4).** Solo si la distribuidora puso un número:
- Como línea principal, `Paga con Yape o Plin: [número]`, y debajo, más pequeña: `El pago va directo a [Distribuidora], no a Hornilla. Confirma el número con el repartidor antes de pagar.` Al lado, el botón `Copiar número` (si el navegador no deja copiar, se pide anotarlo a mano). Hornilla no cobra ni recibe ese dinero.
- Además del anterior, siempre que pague al recibir: `Pagas al recibir, directo a [Distribuidora].` (el texto de la sección 1 sigue valiendo antes de pedir; no se muestra el número en el formulario).

**9.4 Cliente, con el pedido entregado (paso 5.4).**
- En filas de dato y valor: `Total` S/ [total] y `Pagaste con` [Efectivo | Yape | Plin]. En efectivo, `Pagaste con` muestra el billete (S/ [billete]) y se añade `Vuelto` S/ [vuelto]. Va encima de la calificación, que es opcional.
- `Pide tu comprobante a [Distribuidora]. Hornilla no emite boleta ni factura.` (junto al enlace al Libro de Reclamaciones de la distribuidora, si lo dio, o al texto alterno de la sección 1).

**9.5 Pausa de la jornada (paso 5.3).**
- Repartidor, botón `Pausar jornada` y, en pausa: `Estás en pausa: no recibes pedidos nuevos. Terminas el que llevas.` Botón `Reanudar`.
- Titular y central, al pausar a un repartidor: `[Nombre] dejará de recibir pedidos nuevos hasta que se reanude. Termina el pedido que lleva.` En la jornada queda quién pausó y cuándo.
- Si la oficina pausa a un repartidor, a este le llega al instante (su jornada abierta se sigue en directo): `Tu jornada está en pausa: [quien la pausó] no te envía pedidos nuevos.` Hay que esperar 10 s entre una pausa y su reanudación: `Espera unos segundos antes de volver a cambiar la pausa.` (sin acusar a nadie; es un límite de la plataforma).
- No se pide motivo en texto libre (evita datos de salud u otros ajenos); si el plan añade uno, debe llevar el aviso de `Notas` de la sección 4.

**9.6 Terminar la jornada (paso 5.5).**
- Al terminarla el repartidor (o la oficina por él), con el kilometraje de llegada: `Al terminar tu jornada se anota el kilometraje de llegada y [Distribuidora] cuenta contigo lo que devolviste. Verás tu cuadre: lo que saliste, lo que entregaste, lo que te queda y lo que cobraste.`
- Con un pedido en curso: `Termina o devuelve tu pedido antes de cerrar la jornada.`
- Viaje de más de 1 000 km: `El viaje de una jornada no puede pasar de 1 000 km. Revisa los kilometrajes.` (límite de la plataforma; no es una acusación).
- Kilometraje menor que el último del vehículo: `El kilometraje de salida no puede ser menor que el de llegada de la última jornada de este vehículo ([km] km).`
- Entrega antes de 30 s desde «Ya llegué»: mientras espera, el botón dice `Entregado en [N] s` y encima se lee `Marca la entrega cuando el cliente ya tenga su balón. Se activa en [N] s.`; al terminar la espera se anuncia una sola vez `Ya puedes marcar la entrega`. La espera nunca pasa de [N] s, aunque la hora del celular esté atrasada. Si aun así llega un intento antes de tiempo (la hora del celular adelantada): `Espera un momento: la entrega se puede marcar [N] s después de llegar.` y el botón vuelve a esperar [N] s desde ese momento; si tras esa segunda espera se rechaza otra vez, se lee el aviso general de permiso (sin acusar al repartidor; el mínimo es de la plataforma).

**9.7 Liquidar (paso 5.5, solo titular).**
- Encima del formulario: `Esta liquidación la ven solo tú y [Nombre del repartidor]. Queda registrada con la fecha y no se cambia desde Hornilla.`
- Campos: llenos devueltos y vacíos recibidos por producto, efectivo recibido; la aplicación muestra al lado lo esperado.
- Con cualquier diferencia, el campo obligatorio `Nota de la diferencia (obligatoria)` con la ayuda: `Cuenta qué pasó con los balones o el efectivo. Escribe solo hechos: sin acusaciones, sin datos de otras personas ni de salud.` (de 1 a 200 caracteres, como las demás notas).
- Bajo el botón `Liquidar jornada`: `Lo que decidas hacer con una diferencia lo decides y respondes tú, como empleador o contratante: Hornilla no descuenta nada ni revisa si la diferencia es justa.`
- Kilometraje: el formulario muestra el de salida y el de llegada que declaró el repartidor y deja al titular corregirlos, con la ayuda: `Corrige el kilometraje solo si el que declaró [Nombre del repartidor] es un error. Se guardan los dos, el que declaró y el que dejas, y el repartidor los ve. El de llegada pasa a ser el último kilometraje del vehículo.` La corrección no puede dejar la salida por debajo del último kilometraje liquidado del vehículo ni la llegada por debajo de la salida, ni el viaje en más de 1 000 km.
- La pantalla de la central no muestra la liquidación ni su botón; sí puede ver la lista de jornadas liquidadas, sin dinero ni nota (`La liquidación de cada jornada la ve solo su titular.`).
- La lista de jornadas liquidadas (titular y central) muestra repartidor, vehículo, fecha y estado `Liquidada`; ninguna cifra de efectivo.

**9.8 Repartidor viendo su liquidación (paso 5.5).** Encabezado: `Así quedó la liquidación de tu jornada del [fecha]. La ven solo [Distribuidora] (su titular) y tú.` Si el titular corrigió un kilometraje, se muestran los dos: `Kilometraje de llegada: declaraste [km] km; quedó en [km] km.` (igual para la salida). Pie: `Si no estás de acuerdo con una diferencia o con su nota, habla con [Distribuidora]. Puedes pedir una copia y anotar tu desacuerdo escribiendo a [correo de contacto].`

**9.9 Al eliminar la cuenta de un repartidor (ver sección 8).** Se añade a su texto: `Las liquidaciones de tus jornadas se conservan, con los números y las notas, y un código interno que ya no corresponde a ninguna cuenta.`

## 10. Plan de la distribuidora (fase 9, pasos 9.1a a 9.3a; textos exactos)

Deben coincidir con `docs/legal/terminos.md` §10 (fin de la prueba y solo lectura). Solo dentro de
la aplicación: sin correo ni notificación. **Nunca** dicen montos, precios ni formas de pago, ni
prometen un plazo o una condición que los términos no digan. El canal para el titular es el mismo
que el de la suspensión: «Contacto y reclamos» (`/contacto`).

**10.1 Aviso en `/central` (titular y central; el repartidor no lo ve).** Bajo el título y el chip
del plan, en la misma pantalla de inicio, con el nombre accesible «Aviso de tu plan». No se cierra
(es el porqué del solo lectura, cambia cada día y recordar que se cerró guardaría algo en el
aparato). Con la distribuidora suspendida no aparece: rige el aviso de la suspensión. Forma
(2026-12-21): una primera línea en negrita, una línea que introduce la lista, la lista de lo que
cuesta el solo lectura (en peso normal) y la salida. Tono de pausa mientras la prueba corre; tono
de alerta (peligro suave) con la prueba terminada o el pago pendiente, igual que el chip.

Mientras la prueba termina en 7 días o menos, el chip del plan no se muestra (2026-12-21): el aviso
dice el día con la fecha completa (`24 de diciembre de 2026`, hora de Lima), o `hoy` / `mañana`
según el calendario, y un chip que contara los días encima lo diría dos veces.

| Situación | Primera línea, titular | Primera línea, central | Introduce la lista |
|---|---|---|---|
| Prueba con 7 días o menos | `Tu prueba gratis termina el [24 de diciembre de 2026].` (o `termina hoy.` / `termina mañana.`) | `La prueba gratis termina el [24 de diciembre de 2026].` (ídem) | `Cuando termine, tu distribuidora queda en solo lectura:` |
| Prueba terminada | `Tu prueba gratis terminó y tu distribuidora está en solo lectura.` | `La prueba gratis terminó y tu distribuidora está en solo lectura.` | `Puedes ver todo, pero:` |
| Pago pendiente | `Hay un pago pendiente de tu plan y tu distribuidora está en solo lectura.` | `Tu distribuidora está en solo lectura por su plan con Hornilla.` (no se le dice «pago pendiente») | `Puedes ver todo, pero:` |

Lista, siempre la misma: `No recibe pedidos` · `No aparece en el buscador ni en su enlace` · `No se
pueden cambiar sus datos`.

Salida: titular, `Para activar el plan, escribe a Hornilla.` y el botón `Escribir a Hornilla` (lleva
a `/contacto`; ancho completo en el celular). Central, sin botón: `Para seguir operando, habla con
la persona titular de tu distribuidora.`

Chip del plan: `Prueba gratis · quedan N días` con más de 7 días; `Prueba terminada` (alerta); con
pago pendiente, `Pago pendiente` para el titular y `Solo lectura` para la central (alerta, antes
pausa).

Este aviso reemplaza en la pantalla de inicio al genérico `Tu distribuidora está en solo lectura:
puedes ver todo, pero no registrar cambios hasta activar el plan.`; las demás pantallas de la
oficina conservan el suyo, que termina en `…hasta activar el plan.` (antes `…hasta regularizar el
plan.`).

**10.2 Plataforma (`/plataforma`, solo super admin).** Pestaña `Pruebas por vencer`, título
`Pruebas por vencer.`, entrada `Las que terminan su prueba en 7 días o menos, y las que ya la
terminaron.`; vacía: `No hay pruebas por vencer.` / `Cuando a una distribuidora le queden 7 días de
prueba va a aparecer aquí.` Cada fila: `Quedan N días` o `Queda 1 día`, o bien `Terminó hoy`,
`Terminó ayer` o `Terminó hace N días`; y debajo el día, `Termina el [24 dic. 2026]` o `Terminó el
[18 dic. 2026]`. En la ficha, la fila de contacto dice `Fin de la prueba [fecha]`, o `La prueba
terminó el [fecha]` si ya terminó. Con la prueba terminada o un pago pendiente, `Activar plan` es la
acción principal; `Marcar pago pendiente` y `Suspender` son acciones delicadas (texto y contorno de
peligro) y su pregunta se abre con el foco en `Cancelar`.
- `Activar plan` → `¿Activar el plan de esta distribuidora?` / según el estado:
  - prueba en curso: `Termina su prueba gratis y queda con el plan activo, sin fecha de fin. Se
    muestra al público solo si su ficha está aprobada.`
  - prueba terminada: `Sale de solo lectura y queda con el plan activo, sin fecha de fin. Se muestra
    al público solo si su ficha está aprobada.`
  - pago pendiente: `Deja de tener un pago pendiente, sale de solo lectura y queda con el plan
    activo, sin fecha de fin. Se muestra al público solo si su ficha está aprobada.`

  / `Sí, activar` / `Activando el plan…` / `Plan activado.`
- `Marcar pago pendiente` → `¿Marcar un pago pendiente?` / `Queda en solo lectura y deja de verse
  en el buscador y en su enlace hasta que actives el plan otra vez. Su titular lee en su panel que
  hay un pago pendiente, sin montos; su central, solo que está en solo lectura por su plan con
  Hornilla.` / `Sí, marcar pago pendiente` / `Marcando el pago
  pendiente…` / `Pago pendiente marcado.`
- `Reactivar` (solo una suspendida) → `¿Reactivar esta distribuidora?` / `Vuelve a su prueba
  gratis, que termina el [24 de diciembre de 2026], y sale de solo lectura. Se muestra de nuevo solo
  si su ficha está aprobada.` si la prueba todavía corre; si no, `Vuelve con el plan activo, sin
  fecha de fin, y sale de solo lectura. Se muestra de nuevo solo si su ficha está aprobada.` /
  `Sí, reactivar` / `Reactivando…` / `Distribuidora reactivada.`
- Si otra persona cambió el estado mientras tanto: `El estado de esta distribuidora cambió mientras
  decidías. Revisa cómo está ahora.`

**10.3 Revisión de cumplimiento (2026-12-21; aplicada el mismo día).** Las tablas de arriba ya
tienen el texto final. Aplicado: los términos 0.10 con reaceptación (la 0.9 deja de poder
aceptarse), con el texto propuesto abajo y el aviso previo a marcar un pago pendiente entre
corchetes hasta D6; los puntos 1, 2, 3 y 5 de la pantalla, y la confirmación de «Marcar pago
pendiente» de 10.2, que ya no dice que la central lee «pago pendiente». **Sigue pendiente** el
punto 4 (el correo de contacto y `/contacto`), que depende de publicar el canal (paso 2.10). Lo de
abajo se conserva como registro de la revisión.

*Veredicto sobre el «pago pendiente»: hace falta una versión nueva de los términos (0.10) con
reaceptación, no basta una aclaración.* Motivos:
- Los términos 0.9 §10 ponen en solo lectura a una distribuidora solo por dos causas: el fin de
  la prueba sin plan activo y la suspensión. «Marcar pago pendiente» se aplica a una distribuidora
  **con el plan activo**, que no está en ninguna de las dos: es una tercera causa, nueva y en su
  contra (deja de recibir pedidos y de verse en el acto). Que §3 nombre de pasada «con un pago
  pendiente» (solo para el tope de 3 distribuidoras) y que la Política de privacidad lo liste como
  estado no la convierten en una consecuencia pactada. Añadir una causa de restricción es un
  «cambio importante» en el sentido de la sección 11: se avisa y se acepta.
- La regla del encabezado de los términos prohíbe tocar el texto de una versión ya aceptada, y
  `src/domain/legal/text-editions.ts` guarda la huella de la 0.9: cambiar `terminos.md` sin
  versión nueva rompe la prueba. Por eso esta revisión **no edita `terminos.md`**: la 0.10 exige
  tocar código (`versions.ts`, `text-editions.ts`, la lista de versiones de
  `firebase/firestore.rules` y sus pruebas), y eso lo hace quien construye, en el mismo cambio.
- Hoy la reaceptación no cuesta nada: no hay personas reales registradas (paso 2.10). Hacerla
  ahora evita que la primera distribuidora real acepte un texto que no cubre lo que el botón hace.
- Mientras tanto, **«Marcar pago pendiente» no debe usarse con una distribuidora real** (ya cubierto por la 0.10).

*Texto propuesto para los términos 0.10, §10* (sustituye al tercer y cuarto párrafo; lo que va
entre corchetes depende de D6 y no se inventa):

> Al terminar el periodo de prueba sin un plan activo, si queda pendiente un pago del plan
> contratado o si Hornilla suspende a la distribuidora, su panel queda en solo lectura: no puede
> recibir pedidos ni cambiar sus datos hasta regularizar su situación. También deja de mostrarse
> en el buscador y su página propia deja de poder verse: quien abra su enlace no encuentra la
> página ni sus datos de contacto, y solo la ven su personal y Hornilla. Cuando Hornilla la
> suspende o marca un pago pendiente, eso ocurre en el momento. Cuando la causa es el fin de la
> prueba, ocurre en cuanto alguien de su personal abre el panel o la administración de Hornilla
> revisa las pruebas por vencer, y hasta entonces puede seguir apareciendo aunque ya no reciba
> pedidos.
>
> Desde 7 días antes del fin de la prueba, y mientras la prueba esté terminada o haya un pago
> pendiente, la pantalla de inicio del panel lo avisa a sus titulares y a su central. Ese aviso
> solo se ve dentro de la aplicación: Hornilla no lo envía por correo ni por otro medio. Hornilla
> activa el plan y marca o quita un pago pendiente a mano: no hay cobros automáticos y la
> aplicación no guarda ningún medio de pago. [Antes de marcar un pago pendiente, Hornilla avisa a
> la distribuidora con (plazo por definir) de anticipación por (medio por definir).] Al pagar lo
> pendiente, Hornilla vuelve a activar el plan y la distribuidora vuelve a operar y, si su ficha
> está aprobada, a mostrarse.
>
> Su situación con Hornilla (revisión, prueba, plan, pagos o suspensión) no es pública: la ven su
> personal y la administración de Hornilla. Su RUC, su razón social y su número de registro de
> Osinergmin (Registro de Hidrocarburos) tampoco son públicos: los ven solo quien registró la
> distribuidora y la administración de Hornilla. (Sigue igual el resto del párrafo.)

El último párrafo corrige además una contradicción que ya existía: la 0.9 dice que la situación
con Hornilla la ven «solo quien registró la distribuidora y la administración», pero las reglas
la dejan leer a todo su personal (`isStaff`: titulares, central y repartidores), el chip del plan
ya la mostraba a la central y la Política de privacidad (fila «Estado de la distribuidora») dice
«el personal de esa distribuidora». Lo correcto es la privacidad.

*Cambios propuestos a los textos de 10.1 (pantalla; los hace quien construye):*
1. Las tres frases dicen «no recibe pedidos» pero callan que deja de verse en el buscador y en su
   enlace, que para un negocio es la consecuencia más grave y la que dicen los términos y la
   confirmación de 10.2. Propuesta: `…queda en solo lectura: no recibe pedidos, no aparece en el
   buscador ni en su enlace, y no se pueden cambiar sus datos.` (y lo mismo en «terminó» y «pago
   pendiente»: `…no recibe pedidos ni aparece en el buscador, y no puedes registrar cambios.`).
2. Plazo: el chip dice los días que quedan, redondeados hacia arriba y calculados al abrir la
   pantalla; con medio día dice «queda 1 día». Conviene que el aviso de «termina pronto» diga la
   fecha: `Tu prueba gratis termina el [27 de diciembre]. Cuando termine, …`.
3. Central y «pago pendiente»: si la distribuidora es una persona natural con negocio, decirle a
   su empleado que su titular tiene un pago pendiente revela un dato económico de esa persona.
   A la central le basta saber por qué no puede operar. Propuesta para la central: `La
   distribuidora está en solo lectura por su plan con Hornilla: puedes ver todo, pero no recibe
   pedidos ni puedes registrar cambios.` (a confirmar con el abogado, ver lista privada).
4. El cierre del titular remite a «Contacto y reclamos», que **hoy no es una vía real**: mientras
   el correo de `terminos.md` siga entre corchetes, `/contacto` dice que el canal no está
   publicado (paso 2.10). Es aceptable solo porque no hay distribuidoras reales; antes de la
   primera, el correo tiene que estar publicado y `/contacto` debería nombrar este caso («Si eres
   titular de una distribuidora y quieres activar tu plan o pagar lo pendiente…»).
5. Las demás pantallas de la oficina conservan `…hasta regularizar el plan.`, que con la prueba
   terminada (sin plan nunca contratado) suena a deuda. Propuesta: `…hasta activar el plan.`

## 11. Libreta y buscador con mapa: cambios en los documentos (pasos 4.8 y 4.9, revisión del 2026-12-21)

**Aplicados el 2026-12-21** (rama `fase-4/libreta-clientes`): privacidad 0.12, términos 0.11 y
cookies 0.9, con sus ediciones, constantes, listas de las reglas, semilla y tests; las versiones
anteriores dejan de poder aceptarse. Los textos publicados describen la app con las dos ramas
(`fase-4/libreta-clientes` y `fase-4/buscador-direccion`) unidas; si una se une sin la otra, los
documentos prometen algo que no está (el buscador con dirección y mapa, o la libreta). Además de lo
de abajo, se añadió: el texto de la dirección elegida que el buscador guarda en el dispositivo
(`label` de `hornilla.lastLocation`, hasta 160 caracteres, más preciso que el punto redondeado), que
la caché de búsquedas solo vive en la memoria de la pestaña, el autocompletar del navegador en el
campo de dirección, y "Cómo llegar al punto guardado". Los puntos 1 a 3 de abajo ya están en el
código (PLAN §11, 2026-12-21).

**Fichas antiguas sin constancia** (rules-breaker, 2026-12-21): `consentBy` y `consentAt` solo se
escriben al crear la ficha; una ficha creada antes, sin ellos, no puede recibirlos con una edición.
Para que tenga constancia hay que borrarla y crearla de nuevo, preguntando otra vez a la persona.
Hoy solo existen fichas de prueba; si alguna vez se importa una libreta o se migra una ficha vieja,
vale lo mismo: sin constancia no hay prueba del permiso [confirmar con un profesional].

Texto original de la revisión: cambiar `privacidad.md` o `terminos.md` exige versión nueva, una edición en
`src/domain/legal/text-editions.ts`, la constante de `versions.ts` y la lista de
`firebase/firestore.rules`, y deja de poder aceptarse la versión anterior (reaceptación). Lo hace
quien construye, en el mismo cambio que las pantallas, con este texto. `cookies.md` no se acepta,
pero también lleva edición nueva. Hoy no hay personas reales registradas (paso 2.10): la
reaceptación no cuesta nada.

Correcciones de código que pide esta revisión (para quien construye):
1. **El repartidor crea fichas sin permiso de la persona.** `firebase/firestore.rules`
   (`customers`, creación por el repartidor en `arrived`) y `src/data/customers-repo.ts` dejan
   guardar el punto de una puerta aunque no haya ficha: el celular y la casa de alguien que nunca
   aceptó la libreta (también un cliente de la app con cuenta) quedan guardados. Que el repartidor
   solo pueda **actualizar** el punto de una ficha que ya existe, o que la pantalla le haga
   preguntar en la puerta y la ficha lo anote. Bloquea usar la función con personas reales.
2. **Constancia del permiso.** La ficha no dice quién marcó «Guardar en la libreta» ni cuándo; la
   carga de probar el consentimiento es de la distribuidora [confirmar con un profesional]. Campos
   opcionales `consentBy` (la central que confirmó) y `consentAt` (`request.time`), escritos solo
   al crear la ficha desde el pedido telefónico o desde la libreta.
3. **Plazo de conservación.** Propuesta: la ficha se borra a los **12 meses sin pedidos**. Hace falta
   un `lastOrderAt` (se actualiza con cada pedido telefónico de ese número) y, sin Cloud Functions,
   que la libreta marque las vencidas y el titular o la central las borren (o se borren al abrir la
   libreta). Mientras no exista, el aviso telefónico dice «un año» y la pantalla no lo cumple solo.
4. El mapa y la búsqueda del pedido telefónico (`src/components/dispatch/phone-order-pin.tsx`, con
   `PinPicker`) **ya** mandan a OpenStreetMap la dirección que dicta quien llama y piden el mapa de su
   zona, y la privacidad 0.11 §5 dice que el mapa solo existe en «Tus direcciones». Se corrige en la
   0.12 (abajo).

**Privacidad 0.12** (secciones afectadas):
- §2, tabla de pedidos, fila nueva: `Libreta de clientes de una distribuidora: el celular (que la identifica), el nombre, la dirección escrita, la referencia y el punto de la puerta; quién puso el punto (el identificador interno de quien lo guardó, la central o el repartidor) y cuándo; quién editó la ficha por última vez y cuándo [y, si se añaden, quién confirmó tu permiso y cuándo, y la fecha de tu último pedido]` · De quién: `Personas que piden por teléfono a una distribuidora y aceptan que las guarde; lo anota su personal. El punto lo guarda su repartidor, en tu puerta, con una lectura del GPS de su celular` · Para qué: `Que en tus próximos pedidos por teléfono no tengas que dictar tus datos otra vez y que el repartidor encuentre tu puerta` · Quién la ve: `Titulares y central de esa distribuidora. Su repartidor, solo la ficha del celular del pedido que lleva, mientras está con él. No la ven las demás distribuidoras, ni Hornilla la usa para nada propio, ni es pública. Si tienes cuenta, tu dirección de "Tus direcciones" no cambia por esto`.
- §2, «Quién responde»: añadir `La libreta de clientes es de la distribuidora: ella decide a quién guarda, debe pedir permiso a esa persona antes y la borra cuando se lo pide. Hornilla la guarda en su nombre y no la usa para otro fin [confirmar con un profesional: encargo del tratamiento].`
- §4: el permiso de ubicación del repartidor se pide al tocar `Estoy en la puerta: guardar este punto`, tras leer para qué; es una sola lectura, no seguimiento.
- §5, OpenStreetMap: el mapa y la búsqueda aparecen también en el buscador de la portada (4.8: cualquiera, con o sin cuenta; recibe la zona que miras y el texto que buscas), en el pedido por teléfono y en la libreta (la central envía la dirección que dicta quien llama). Quitar «el buscador de distribuidoras y el registro de una distribuidora no lo cargan». La fila del punto de búsqueda (§2) dice además que, si usas el mapa o la búsqueda, OpenStreetMap recibe la zona y el texto, aunque el punto siga sin enviarse a Hornilla.
- §6: `La ficha de la libreta se conserva mientras la persona siga pidiendo; se borra a los 12 meses sin pedidos, cuando ella lo pida o cuando la distribuidora la borre. Borrarla no cambia sus pedidos.` [plazo a confirmar].
- §7: `Si una distribuidora te guardó en su libreta, pídele que corrija o borre tus datos (te los borra al momento desde la aplicación). También puedes pedirlo a [correo de contacto]: lo trasladamos a la distribuidora [confirmar con un profesional si Hornilla debe borrarla directamente].`

**Términos 0.11**, sección de la distribuidora (junto a §5 punto 7, pedidos por teléfono): `La distribuidora puede guardar en Hornilla una libreta de quienes le piden por teléfono. Antes de guardar a alguien le pide permiso y le dice para qué, quién lo ve, cuánto se conserva y que puede pedir el borrado; no guarda a quien no aceptó, borra o corrige a quien se lo pida y no anota más que lo necesario para entregar. Es responsable de esa libreta [y de inscribirla donde la ley lo pida: confirmar con un profesional]; Hornilla solo la guarda por su cuenta, no la usa para otro fin y no la entrega a terceros salvo a los proveedores de la Política de privacidad §5.`

**Textos cortos del buscador de la portada (4.8, revisión del 2026-12-21)**, en
`src/components/finder/address-question.tsx` de `fase-4/buscador-direccion`:
- Línea bajo el campo: `Buscamos tu dirección en OpenStreetMap. No enviamos tu nombre ni tu cuenta.` (propuesta (d) de ux-reviewer aceptada en parte: se acorta, pero se nombra a OpenStreetMap; "un servicio de mapas" esconde al tercero que recibe el texto en el momento en que se escribe).
- `Más sobre privacidad`, tercer párrafo: `El punto que elijas, y la dirección si la buscaste, quedan solo en este dispositivo, no en tu cuenta, hasta 30 días o hasta que cierres sesión o toques «Olvidar esta ubicación».`
- Los otros dos párrafos y `FINDER_GEOLOCATION_FAILURE_TEXT` quedan como están.
- Sin conexión (field-tester, 2026-12-22), con visto bueno: `Sin conexión.` / `No pudimos cargar la búsqueda de distribuidoras. Tu ubicación sigue guardada: vuelve a intentar cuando tengas señal.` con `Reintentar` («guardada» es en este dispositivo, como dice cookies 0.9); `Sin conexión: la búsqueda necesita internet.`; `No pudimos abrir el buscador (revisa tu conexión). Toca «Buscar» otra vez cuando tengas señal.`; `No pudimos abrir el mapa (revisa tu conexión). Ciérralo y vuelve a abrirlo cuando tengas señal.` La lista que se muestra sin conexión sale de la copia local ya declarada en cookies 0.9 (fichas públicas de distribuidoras).

**Cookies 0.9**: en la copia local de quien trabaja en una distribuidora, añadir `si eres titular o central, las fichas de la libreta de clientes que abriste (nombre, celular, dirección y punto de su puerta); si eres repartidor, la ficha del pedido que llevaste`, y en el párrafo del mapa: el mapa aparece también en el buscador de la portada (4.8), el pedido por teléfono y la libreta, y tampoco guarda nada. La caché de búsquedas de `src/lib/map/address-search.ts` vive solo en la memoria de la pestaña: no se declara como almacenamiento.

## Qué debe mostrar la confirmación (Código de Protección y Defensa del Consumidor, Ley N.º 29571)

**Fuentes**: no releí los artículos en El Peruano en esta revisión. Solo cuento como leídos los ya anotados en el PLAN (art. 14.1 del Código; Libro de Reclamaciones, Ley 32495 arts. 150-151, a confirmar). Lo de abajo parte de la regla general de información veraz, suficiente y accesible y del precio total a la vista; se confirma con un profesional (lista privada para el abogado).

| Debe mostrar | ¿Está en el pedido? | Qué hacer |
|---|---|---|
| Quién vende (nombre y datos de la distribuidora) | No: el pedido no copia su nombre, solo está en su ruta | La pantalla lo lee de la ficha actual; si la distribuidora cambia de nombre, los pedidos viejos mostrarían el nuevo |
| Productos, cantidades, forma de venta, precio de cada línea | Sí, congelados (`lines`) | Mostrarlos todos |
| Precio total a pagar | Sí, `totalCents`, sin otros cargos | Decir «precio final, con impuestos y reparto». No existe campo para un cargo de envío: un recargo aparte sería un cobro no mostrado antes |
| Forma de pago | No se elige al pedir: se anota al entregar | Decir «Pagas al recibir, directo a [Distribuidora]». Desde la fase 5 la distribuidora puede dar un número de Yape o Plin y se muestra en el pedido ya hecho (sección 9.3), no en el formulario |
| Tiempo estimado | Sí, `promisedMinutes` (distancia a 20 km/h más 5 min, calculado por Hornilla, no por la distribuidora) | Llamarlo «estimado», nunca «prometido» ni «garantizado» |
| Libro de Reclamaciones | Solo si la distribuidora dio el enlace (`complaintsBookUrl`, opcional) | Mostrarlo; si falta, el texto alterno de la sección 1. El de Hornilla no existe todavía |
| Comprobante de pago | No: Hornilla no emite ni guarda boleta o factura | `Pide tu comprobante a [Distribuidora]` (sección 9.4, en el pedido entregado; términos §5.10) |
| Constancia para el cliente | La pantalla del pedido, mientras la cuenta exista | Sin copia por correo |

Huecos que bloquean abrir los pedidos al público:
1. El Libro de Reclamaciones de Hornilla, que el PLAN 10.2b exige antes de empezar la fase 4 o de abrir al público, **aún no existe** en la aplicación.
2. ~~Los términos 0.7 no mencionaban el pedido por teléfono, la calificación ni que la distribuidora cancela con un motivo.~~ Resuelto en los términos 0.8 (2026-12-13, §5 puntos 5 a 9), con reaceptación. Siguen pendientes de la revisión de un profesional antes de publicar.
3. No hay campo para el nombre de la distribuidora, para cargos de envío ni para los medios de pago que acepta.
