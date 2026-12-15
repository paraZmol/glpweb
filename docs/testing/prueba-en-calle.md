# Prueba en calle: lista para un celular real

Lo que el navegador simulado (`tests/e2e/field/`) no puede demostrar: GPS en movimiento, sol,
batería, instalación, avisos con la app cerrada y una señal mala de verdad. Se hace con **dos
celulares**: un Android barato (el de un repartidor) y un iPhone. Un tercero, o la computadora, hace
de central. Usa una distribuidora de prueba, nunca la real. Toma nota de la hora y de lo que viste
en cada paso; si algo falla, captura la pantalla.

**Alcance de hoy (fin de la fase 4):** la publicación de ubicación, el Wake Lock, el mapa, el
manifiesto, el service worker y el push **todavía no existen** (fases 6 y 7). Esta lista prueba lo
que sí hay: pedidos, jornada, cobro, "Cómo llegar" y el comportamiento sin señal. Los pasos 24 a 27
se dejan para cuando lleguen esas fases.

Estado de lo que ya cubre el navegador simulado: `tests/e2e/field/` (sin conexión en cada paso,
Slow 3G con doble toque, corte a mitad de aceptar, cobrar o enviar, recarga a mitad del cobro,
segundo plano, CPU 4x a 360 x 640, versión nueva). No se repite aquí.

## A. Repartidor, Android barato (Chrome)
1. Abre Hornilla, entra como repartidor con jornada aprobada y toca **Tu reparto**. Debe verse la
   lista sin parpadeos y el botón de aceptar a la altura del pulgar.
2. Que la central cree un pedido. Debe aparecer en tu lista en menos de 10 segundos, sin tocar
   nada. Acéptalo con **un solo toque**: debe decir "Es tuyo" y mostrar dirección y contacto.
3. Toca **Cómo llegar**. Debe abrirse tu app de mapas (Google Maps, Waze…) con el punto del
   pedido. Vuelve a Hornilla con el botón atrás: el pedido sigue ahí.
4. Sube a la moto y toca **Voy en camino**. Camina o maneja 5 minutos con la pantalla encendida.
   La central debe ver el pedido "En camino" en su tablero, sin pedir recargar.
5. Con el pedido en camino, apaga los datos 1 minuto y vuélvelos a encender. Debe aparecer
   "Sin conexión: mostrando lo último que vimos" y el botón avisar "Sin conexión: no se puede
   marcar todavía". Al volver la señal, el botón se activa solo y tu posición se actualiza en menos
   de 10 segundos.
6. Apaga los datos justo después de tocar **Llegué**. Debe decirte "No hay conexión. Vuelve a
   intentar cuando regrese" y nunca quedarse en "Guardando…" más de unos 10 segundos. Al volver
   la señal, comprueba en la central en qué estado quedó el pedido; debe ser uno solo
   (en camino o llegó), nunca raro.
7. Llega, elige **Efectivo**, toca **Justo** y apaga los datos antes de **Entregado**. El cobro
   elegido debe seguir en pantalla. Enciende los datos y toca **Entregado**: el pedido se cierra
   una vez, y en la central se ve cobrado una sola vez.
8. Con **Llegué** hecho y antes de cobrar, bloquea la pantalla 2 minutos y desbloquea. El pedido
   sigue ahí, nada cobrado ni rellenado solo. Cambia a otra app 1 minuto y vuelve: lo mismo.
9. Lo mismo con la app **instalada** (menú de Chrome, "Instalar app"): ábrela desde el icono, debe
   abrirse a pantalla completa y entrar sin pedir clave otra vez.

## B. Repartidor, iPhone (Safari)
10. Safari, **Compartir > Añadir a pantalla de inicio**. Abre desde el icono. Entra como repartidor.
    Si no deja instalar o pide cosas raras, anótalo: hoy no hay manifiesto (paso 7.1 del plan).
11. Toca **Cómo llegar**. Abre Google Maps (en iPhone no hay enlace `geo:`); si no tienes la app,
    abre el mapa en el navegador. Anota cuál.
12. Bloquea la pantalla 1 minuto con un pedido en camino y desbloquea. Debe seguir el pedido y
    pedir actualizar solo si pasó mucho. Anota cuánto tardó en volver a mostrar datos al día.

## C. Sol, mano y batería (en la calle, 30 minutos)
13. Con el brillo al máximo y al sol directo, lee en el Android: la dirección, el botón grande y el
    total del cobro. Todo debe leerse sin sombra; los botones de método de pago se distinguen
    marcados y sin marcar.
14. Usa la app 30 minutos seguidos con un pedido en curso, pantalla encendida. Anota la
    batería al empezar y al final (se espera menos de 15 % por media hora) y si el celular se
    calienta o la pantalla se pone lenta al desplazar.
15. Con guantes o dedo húmedo, intenta **Aceptar** y **Entregado**: ¿se pulsa a la primera? ¿alguna
    vez se pulsó dos veces? (No debe pasar nada raro: un pedido, un cobro.)
16. Camina 100 m cubierto (pasillo, mercado) con 1 o 2 barras: la pantalla debe seguir viva y decir
    "Sin conexión" solo si de verdad se fue.

## D. Central, computadora
17. Con el tablero abierto, desconecta el wifi 30 segundos y vuelve a conectarlo. Debe decir "Sin
    conexión: mostrando lo último que vimos"; **Pedido por teléfono** debe quedar apagado. Al
    volver, no debe haber pedidos repetidos ni avisos dobles.
18. Registra un pedido por teléfono. Si se corta la conexión justo al enviar, **no lo toques otra
    vez** hasta ver el tablero: revisa que no haya dos pedidos de la misma llamada (riesgo conocido,
    ver el informe de calle del 2026-12-06).

## E. Cliente
19. En el celular del cliente, haz un pedido con 1 barra de señal. Un toque en **Hacer pedido**:
    debe verse "Enviando tu pedido…" y terminar en "Pedido enviado". Revisa en la central que haya
    un solo pedido.
20. Con el pedido en curso, apaga los datos: la pantalla debe seguir mostrando el estado, con
    "Sin conexión". Al volver, se actualiza sola.

## F. Instalada y con la app cerrada
21. Con la app **instalada** y cerrada del todo, que la central asigne un pedido. **Aviso push**:
    hoy no existe (fase 7). Anota si te llega algo; lo esperado es que no, y que al abrir la app el
    pedido se vea al instante.
22. Tras una versión nueva publicada, con la app instalada abierta a mitad de un pedido, la pantalla
    "Hay una versión nueva de Hornilla" debe pedir **Actualizar** y no recargar sola. Al tocar, el
    pedido sigue donde estaba.
23. Sin datos y con la app instalada ya abierta antes, ábrela: hoy no hay service worker, así que
    sin conexión se espera "Sin conexión" y no la app. Anótalo como pendiente del paso 7.1.

## Para cuando existan las fases 6 y 7
24. GPS en movimiento real: con jornada y pedido en camino, maneja 10 minutos. El punto en el mapa
    de la central y del cliente debe moverse sin saltos de 2 km y marcar "sin señal" si apagas los
    datos más de 1 minuto (nunca mostrar una posición vieja como actual).
25. Segundo plano: con el reparto activo, cambia de app 2 minutos y vuelve. Debe retomar el
    envío y avisar que estuvo sin enviar.
26. Aviso push con la app cerrada, en Android y en iPhone instalado: debe llegar en menos de 10
    segundos, con sonido, y al tocarlo abrir el pedido.
27. Instalación real: manifiesto, icono, pantalla completa, arranque sin red tras la primera visita.

## Lo que no tiene solución en una PWA (decirlo al usuario, no prometerlo)
- Con la pantalla apagada o la app en segundo plano, el navegador detiene el GPS: la posición no
  se publica. Solo Capacitor (fase 11) lo resuelve.
- En iPhone, el aviso push solo llega con la app instalada (iOS 16.4 o más) y con permiso dado.
- Wake Lock mantiene la pantalla encendida (más batería); si el repartidor la apaga, la central lo
  verá "sin señal".
- Una señal que "existe" pero no deja pasar datos (2 barras con zona muerta) el navegador la ve
  como conectada: el botón se activa y la espera termina con el mensaje de "No hay conexión".
