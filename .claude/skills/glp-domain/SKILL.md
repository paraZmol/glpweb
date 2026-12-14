---
name: glp-domain
description: Reglas del negocio de distribución de gas (GLP) de glpWEB — estados del pedido y sus transiciones, aceptación y asignación, jornada del repartidor, aprobación de salida, cobro (efectivo/Yape/Plin), cuadre y liquidación, stock de planta llenos/vacíos, precios congelados y los invariantes con test obligatorio. Cargar ANTES de tocar pedidos, jornada, cobro, stock, catálogo o sus reglas de seguridad.
---

# Dominio GLP

Origen: análisis hecho para una distribuidora real en `../GLP-DEV/.agents/memory/`
(CASOS_DE_USO, SCHEMA, DECISIONS). Aquí está generalizado para cualquier distribuidora.

## Regla de oro
Toda la lógica vive en `src/domain/` como funciones puras: sin Firebase, sin React, sin `Date.now()`
interno (la hora entra por parámetro). Las reglas de seguridad repiten las mismas condiciones y
los tests comprueban que coinciden. **La lista de estados existe en un solo archivo**
(`src/domain/orders/status.ts`); nadie escribe `'assigned'` a mano.

## 1. Pedido

Estados (`OrderStatus`): `pending → assigned → onTheWay → arrived → delivered`, y `cancelled`.

| Transición | Quién | Condiciones |
|---|---|---|
| (crear) → `pending` | cliente, central | items válidos, precios = catálogo actual, dentro de cobertura, distribuidora escribible |
| `pending → assigned` | repartidor (acepta) o central (asigna) | repartidor con jornada `approved`, sin pedido activo, stock suficiente para **todo** el pedido |
| `assigned → onTheWay` | ese repartidor | — |
| `onTheWay → arrived` | ese repartidor | — |
| `arrived → delivered` | ese repartidor | `payment.method` obligatorio; `payment.amountCents == totalCents` |
| `assigned → pending` | central (quita la asignación) | motivo obligatorio |
| `assigned → assigned` | central (reasigna a **otro** repartidor, en una sola escritura) | nota obligatoria (≤ 200); mismas condiciones que asignar; la bitácora guarda el repartidor anterior (`previousDriverUid`) |
| `pending → cancelled` | cliente (el suyo), central | motivo obligatorio para la central; el cliente puede cancelar el suyo **aunque la distribuidora esté en solo lectura** (usuario, 2026-10-16) |
| `assigned|onTheWay|arrived → cancelled` | solo central/dueño | motivo obligatorio |

Conjuntos derivados (definidos una vez): `WITH_DRIVER = [assigned, onTheWay, arrived]`,
`ALIVE = [pending, ...WITH_DRIVER]`. Un repartidor "libre" es el que no tiene pedido en
`WITH_DRIVER` (olvidar `arrived` causó doble asignación en GLP-DEV).

Reglas:
- Cada transición es una **transacción condicionada al estado anterior** y escribe la marca de
  tiempo (`assignedAt`, `onTheWayAt`, `arrivedAt`, `deliveredAt`) y una entrada en `history`.
- **Precios congelados**: `items[].unitPriceCents` y `totalCents` se fijan al crear y no cambian
  jamás. "Pedir lo mismo" copia los items con el precio de hoy.
- Un pedido nunca se parte entre dos repartidores.
- Límite de balones por pedido de cliente: `distributor.maxCylindersPerOrder` (por defecto 3).
  La central puede superarlo en pedidos telefónicos (camión).
- Un cliente tiene como máximo un pedido `ALIVE` por distribuidora.
- Hasta 6 líneas por pedido (`MAX_ORDER_LINES`; lo que las reglas pueden comprobar en una
  evaluación, PLAN §11 2026-11-22). El pedido telefónico va sin cuenta (`customerUid: null`).
- Datos en Firestore (PLAN 4.3, construidos el 2026-11-22): las reglas repiten la tabla y la
  matriz de tests sale de `ORDER_TRANSITIONS` + `transitionRefusal`; las promociones en el pedido
  esperan a 4.2.
- **Aceptar y asignar** (PLAN 4.5, 2026-11-22): el pedido nombra la jornada (`shiftId`) y la
  jornada nombra el pedido (`currentOrderId`) en la misma petición; las reglas exigen jornada
  `approved` de **ese** repartidor y que esté libre (el pedido que la jornada nombraba ya no está con
  él en `WITH_DRIVER`: entregar, cancelar, quitar o reasignar lo liberan sin escribir la jornada).
  **Un repartidor lleva un solo pedido a la vez.** Debe llevar los balones de todo el
  pedido (`driverReadiness` en `src/domain/shifts/readiness.ts`).
  El repositorio es `giveOrderToDriver` (aceptar, asignar, reasignar); `changeOrderStatus` ya no
  da pedidos.
- **Quién recibe el pedido va aparte** (PLAN §11 2026-11-22, decisión (d) del usuario):
  `OrderContact` (nombre, teléfono, dirección, referencia, pin) en `src/domain/orders/contact.ts`;
  el `Order` lleva `zone` (centro de la celda de ~1 km, `zoneOf`) y `promisedMinutes`. Antes de
  aceptar, el repartidor ve productos, zona y tiempo; el contacto (`readsContact`) lo leen su
  cliente, el titular y la central siempre, y el repartidor **solo mientras el pedido está con
  él** (`WITH_DRIVER`): ni pendientes ni entregados (menos datos; su historial no lo necesita).
- **Las notas viven solo en la bitácora** (PLAN §11 2026-11-28), porque pueden nombrar al
  cliente: el pedido cancelado guarda solo el motivo (`Cancellation = { reason }`); la nota entra
  con la petición (`CancellationRequest`, `cancellationIssue`: obligatoria con `other`,
  opcional con los demás) y queda en la entrada, como la de quitar o reasignar.
- Origen: `app` o `phone`. El telefónico puede no tener cuenta de cliente (nombre + teléfono).
- El pedido del cliente debe caer dentro de la cobertura; el telefónico de la central puede quedar
  fuera, con el aviso "Fuera de tu zona" que no bloquea y queda en el pedido (`outsideCoverage`).
- Calificación 1–5: solo el cliente, solo en `delivered`, una sola vez. **Es del repartidor por
  la entrega** (cómo trató al cliente quien llevó el gas), no de la distribuidora, y vive **aparte
  del pedido** (PLAN §11 2026-12-13): `DeliveryRating` en `src/domain/orders/rating.ts`
  (`ratings/{orderId}` = `{ customerUid, driverUid, score, createdAt }`, `ratingRefusal`,
  `readsRating`). La leen el cliente que la dio, el titular y la central; **ningún repartidor**
  (ni la suya ni quién la puso: riesgo de represalias), y quien hizo la entrega tampoco si
  después pasa a central o titular (2026-12-14). Quien reparte no califica la entrega que
  hizo de un pedido de su propia cuenta. El pedido ya no lleva `rating`.
- Tiempo prometido: distancia planta→dirección a 20 km/h + 5 min de despacho (mínimo 0,5 km);
  se guarda en `promisedMinutes` para medir puntualidad.

## 2. Jornada del repartidor (control anti-robo)

Estados (`ShiftStatus`): `requested → approved ⇄ paused → closed`, o `requested → rejected`.

- El repartidor **declara** carga por producto, vehículo, kilometraje de salida y (camión) ayudante.
- El dueño cuenta físicamente y **aprueba** (puede ajustar cantidades). `declared` y `approved`
  se guardan por separado; lo declarado nunca se sobrescribe. Rechazar exige motivo.
- Aprobar descuenta `plantStock.full` **en la misma transacción** y valida capacidad del vehículo.
- Sin jornada `approved` el repartidor no ve ni acepta pedidos.
- El repartidor **no puede** aprobar ni cerrar su propia jornada (regla de seguridad + test),
  tampoco si le cambian el rol a central o titular mientras espera: nadie decide la jornada que
  abrió (`ownShift`, PLAN §11 2026-12-05).
- Pausa: no recibe pedidos nuevos; termina primero el que lleva.
- Stock del repartidor = `approved` − items de sus pedidos `delivered` en esa jornada (se calcula, no se guarda aparte).
- Un ayudante no puede estar en dos jornadas el mismo día (fase 5). Una
  jornada abierta por repartidor (`driverShifts/{uid}`, puntero que solo se reemplaza cuando la
  anterior está rechazada o cerrada).
- Construido el mínimo (PLAN 5.1–5.2, 2026-11-22, `src/domain/shifts/`): abrir (`requested`),
  aprobar con lo contado o rechazar con motivo. Carga = mapa producto → balones llenos, de 1 a 6
  productos (`MAX_LOAD_PRODUCTS`: lo que la regla puede leer), de 1 a 999 cada uno, sin pasar la
  capacidad de la copia del vehículo. Ayudante solo con camión. Aprobar escribe por producto el
  stock y un movimiento `shiftOut` (`reason: 'departure'`) de id fijo `{jornada}-out-{producto}`
  (`departureMovementIdOf`). Pausa, cierre y liquidación: fase 5.
- Ayudante (PLAN 3.2, `src/domain/staff/helper.ts`): solo un dato, sin cuenta ni contacto —
  nombre y activo, en 30 casillas fijas `h00`…`h29` que nunca se borran (la jornada lo nombra
  por su casilla). Lo crea y edita el titular; lo lee todo el personal. La jornada (fase 5) solo
  ofrece los activos.

## 3. Cobro
- En persona: `cash`, `yape`, `plin`. Solo se registra; no hay pasarela ni estado "pago fallido".
- Efectivo: se guarda `paidWithCents` y `changeCents`. Yape/Plin: se muestra el número de la
  distribuidora; lo confirma el repartidor mirando la pantalla del cliente.
- Sin cobro no hay `delivered`.

## 4. Cuadre y liquidación
- Cuadre (repartidor): salió con / vendió / le queda, totales por método, kilometraje de llegada.
  Solo entrega el **efectivo**; Yape/Plin ya está en la cuenta de la empresa.
- Liquidación (dueño): llenos devueltos por producto, vacíos recuperados, efectivo recibido.
  `expectedCashCents` = suma de pedidos cobrados en efectivo. Diferencia → `mismatchCents` con
  **nota obligatoria**; nunca se ajusta en silencio.
- Al liquidar, en una transacción: devueltos → `plantStock.full`, vacíos → `plantStock.empty`,
  jornada → `closed`. No se puede liquidar con un pedido en `WITH_DRIVER`.

## 5. Catálogo y stock
- Producto (`src/domain/catalog/`, PLAN 3.1 y §11 del 2026-10-14): `brand` (texto libre de la
  distribuidora; el tipo de válvula va en la marca, D8), `brandColor` opcional, `weightKg`
  entero, `name` ("Balón 10 kg" por defecto), `refillPriceCents`, `fullPriceCents` o `null`,
  `currency` (la de la distribuidora), `active`, `sortOrder`. La distribuidora indica
  `acceptsOtherBrandEmpties`. Motivo de cancelación conocido: `noEmptyCylinder` ("Sin balón vacío").
- Precios: céntimos enteros de 1 a 99 900 (tope de cordura S/ 999 contra errores de dedo).
  **El balón completo cuesta más que la recarga** (`full > refill`): igual o menor es una
  promoción, no un precio de lista. La recarga siempre se vende.
- Hasta 30 productos, en casillas fijas `p00`…`p29`; nunca se borran (se retiran con
  `active: false`). El peso y la moneda no cambian: otro peso es otro producto.
- Precios y catálogo los escriben **el titular y la central** (PLAN §11, 2026-10-15;
  `canEditCatalog`); el reparto lee. El público
  ve solo lo `active` y solo mientras la distribuidora atiende pedidos.
- "Recarga desde" y las marcas del buscador se derivan del catálogo (`summarizeCatalog`): la
  recarga a la venta más barata, nunca un balón completo ni un precio que exija comprar dos.
  Desde el 2026-10-15 lleva el peso de esa recarga (`priceFromWeightKg`; si empatan en precio,
  la primera en el orden del catálogo): "Recarga 10 kg desde S/ 48.00" (`priceFromLabel`). La
  distribuidora publica precios finales con impuestos y reparto en su zona incluidos
  (términos 0.5, §4).
- Stock de planta por producto (PLAN 3.4, `src/domain/stock/`): `full`, `empty`, nunca bajo cero (`applyStockChange`). Todo ajuste manual lleva motivo (`count`, `supplier`, `damaged`, `other` con nota) y autor, en una línea de `stockMovements` escrita en el mismo lote. Lo leen y ajustan titular y central; el reparto no lo ve. Un conteo físico se escribe como total (`adjustmentToReach`). 5.2/5.5 añadirán movimientos de jornada con el mismo cálculo.
- Vehículos (PLAN 3.3, `src/domain/vehicles/`): tipo, nombre, placa opcional, capacidad total en balones, en casillas `v00`…`v29` sin borrar; los escriben titular y central, los lee todo el personal.
- Cambiar la capacidad de un vehículo no reescribe cargas ya aprobadas: la jornada guarda su copia (`vehicleSnapshotOf`) y la carga se mide contra ella (`loadFitsVehicle`).

## 5b. Formas de venta y promociones

**Formas de venta** (`SaleKind`), por línea de pedido:
- `refill` — recarga: el cliente entrega un balón vacío por cada unidad y paga solo el gas.
- `full` — balón completo: gas más envase; no se espera vacío a cambio.

Cada producto tiene `refillPriceCents` (obligatorio) y `fullPriceCents` (opcional: si falta, esa
distribuidora no vende envases de ese producto). Consecuencias:
- Vacíos esperados de un pedido = unidades `refill`. En el cuadre y la liquidación,
  `vaciosEsperados` de la jornada = suma de unidades `refill` entregadas; la diferencia con los
  vacíos recuperados se anota, no se ajusta en silencio.
- Una unidad `full` saca un lleno del stock sin devolver vacío: el parque de envases baja.
- La pantalla nunca deja ambiguo cuál se está comprando; el repartidor ve cuántos vacíos recoger.

**Promociones** (`/distributors/{d}/promotions/{o00..o19}`), creadas por el titular **y la
central** (decisión del usuario, PLAN §11 2026-10-16; `PROMOTION_EDITOR_ROLES`). Lo construido
en 3.5 manda sobre la lista de abajo donde choquen: una sola forma de venta (`saleMode`) por
promoción; 20 casillas reutilizables al terminar o apagarse; el precio especial es de un solo
producto; el producto lleva `promotedUntil` (bloqueo de precio) y una promoción solo se aplica a
un producto cuyo bloqueo alcanza su cierre; cada línea congela **un** `unitPriceCents` y las
unidades gratis de "lleva X, paga Y" van en su propia línea a 0 (`OrderPricer`,
`orderPricerWith` en `src/domain/pricing/price-order.ts`); el máximo por pedido es de todo el
pedido; apagar no levanta el bloqueo de precio. Campos pensados al principio:
- Campos: `title`, `type`, `productIds` (o todos), `saleKinds`, `startsAt`, `endsAt`, `active`,
  `maxUnitsPerOrder`, `conditions` (texto visible) y los parámetros del tipo.
- Tipos (cerrados con `marketing-advisor`, ver `docs/marketing/oferta-y-promociones.md`):
  `fixedPrice` (precio especial; con `priceSource: 'refill'` sobre `full` es "balón completo al
  precio del gas" y sigue al precio de recarga vigente), `percentOff` (máx. 30 %), `amountOff`
  ("S/ 5 menos"; `amountCents < listPriceCents`), `buyXPayY` ("lleva 2 paga 1", "lleva 3 paga 2").
- `endsAt` obligatorio; vigencia máxima 30 días. Editar una promoción activa solo permite
  alargarla, renombrarla o apagarla; apagarla antes de tiempo registra quién y cuándo.
- `totalUnits` (tope total) con contador `soldUnits` que se incrementa en la **misma transacción**
  que crea el pedido; al llegar al tope la promoción deja de aplicarse. Opcional en `fixedPrice`
  normal, `percentOff` y `amountOff`; **obligatorio** en `fixedPrice` con `priceSource: 'refill'`
  y en `buyXPayY`. **Cancelar devuelve las unidades** (usuario, 2026-12-13): la misma petición
  que cancela baja `soldUnits` exactamente lo del pedido y nombra el pedido en
  `lastCancelledOrderId` (`returnedByCancel`); la regla del pedido la exige salvo donde nadie
  podría tomar la promoción (apagada, terminada, hueco reutilizado, distribuidora sin pedidos).
- `maxUnitsPerOrder` en `buyXPayY` es múltiplo de X; las unidades que no completan grupo van a
  precio de lista. Las unidades gratis cuentan igual como salida de stock y como vacíos esperados.
- Mientras un producto tenga una promoción activa o programada no se puede **subir** su precio
  de lista (evita el "antes" inflado).
- En pedidos telefónicos las promociones vigentes se aplican solas con el mismo `priceOrder`; la
  central no puede escribir un descuento a mano.
- Vigente = `active` y `startsAt <= ahora < endsAt` y distribuidora escribible.
- **Una promoción por línea, sin acumular.** Si varias aplican, gana la de menor precio final para
  el cliente; el desempate es determinista (por id).
- El cálculo vive en `src/domain/pricing/` (`priceOrder(items, products, promotions, now)`), puro.
  Redondeo siempre a favor del cliente y a céntimos enteros; nunca precio negativo ni cero salvo
  las unidades gratis de `buyXPayY`.
- Cada línea del pedido congela `listPriceCents`, `unitPriceCents`, `discountCents`, `promotionId`
  y, desde el 2026-12-13, `promotionTitle` (el título de la promoción; `null` a precio de lista y en
  pedidos anteriores, que leen «Oferta»). Hasta 3 promociones distintas por pedido
  (`MAX_PROMOTIONS_PER_ORDER`, aceptado por el usuario el 2026-12-13).
  Las reglas de seguridad recalculan con `get()` del producto y de la promoción y rechazan si no
  coincide o si la promoción no está vigente en `request.time`.
- Editar o apagar una promoción no cambia pedidos ya creados.
- Honestidad: el "antes" que se muestra es el precio de lista vigente del producto, nunca uno inventado.
- La caja, las ventas y el efecto de las promociones en los ingresos los ve **solo el dueño**.

## 6. Invariantes con test obligatorio
1. Dos repartidores aceptando el mismo pedido a la vez → exactamente uno gana.
2. Ninguna transición fuera de la tabla pasa las reglas (probar cada par origen→destino).
3. `delivered` sin cobro es imposible.
4. `totalCents` y precios de items no cambian después de crear.
5. Un repartidor no aprueba ni cierra su jornada, ni cambia `approved`.
6. Tras aprobar + liquidar, `plantStock.full` inicial = final + vendidos (conservación).
7. Repartidor con pedido en `arrived` no figura como libre.
8. Cliente no cancela después de `pending`.
9. Calificación una sola vez y solo en `delivered`.
10. Distribuidora suspendida: ninguna escritura de negocio pasa, salvo que el cliente cancele su propio pedido `pending`.
11. Una promoción inactiva, vencida o de otra distribuidora no se aplica ni pasa las reglas.
12. Nunca dos promociones en la misma línea; el total es exactamente el que da `priceOrder`.
13. Una línea `full` no suma vacíos esperados; una `refill` suma uno por unidad.
14. Un rol distinto de dueño no lee caja, liquidaciones ni totales de venta.
15. `soldUnits` nunca supera `totalUnits`, ni con dos pedidos simultáneos por la última unidad.
16. No se puede subir el precio de lista de un producto con promoción activa o programada.
