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
    pedido sigue donde estaba. Si en su lugar sale "No pudimos abrir esta pantalla." (en iPhone es
    lo esperado: Safari no dice qué archivo faltó), anótalo y comprueba que "Reintentar" la abre.
23. Sin datos y con la app instalada ya abierta antes, ábrela: hoy no hay service worker, así que
    sin conexión se espera "Sin conexión" y no la app. Anótalo como pendiente del paso 7.1.

## G. Jornada, pausa, espera de 30 s y cuadre (fase 5, Android Chrome con la app instalada)
Antes: instala Hornilla desde el menú de Chrome ("Instalar app"; si hoy no lo ofrece, anótalo y usa una pestaña de Chrome) y ábrela desde el icono. Usa una
distribuidora de prueba con un repartidor con jornada aprobada y un pedido por tomar. Estos pasos
completan los de la sección A: lo que el navegador simulado no demuestra es el reloj del celular
real, la pantalla apagada de verdad y la señal mala de verdad.
28. En **Tu reparto**, toca **Pausar jornada**. Debe verse "Estás en pausa" y, debajo del botón,
    "Podrás reanudar en N s" bajando. Antes de que llegue a 0 el botón no debe dejarse pulsar. Al
    llegar a 0 se activa solo, sin tocar nada.
29. En pausa, bloquea la pantalla 30 segundos y desbloquea. **Reanudar** debe estar ya activo (no
    quedarse en "Podrás reanudar en 10 s" ni mostrar un número viejo). Reanuda: el aviso de pausa
    desaparece.
30. Pausa y, en pausa, apaga los datos y vuelve a prenderlos. Con datos apagados **Reanudar** debe
    estar apagado y decir "Sin conexión: para pausar o reanudar necesitas internet". Con datos, se
    activa solo.
31. Que la central pause tu jornada desde su computadora mientras tienes la pantalla bloqueada o
    estás en otra app. Al volver a Hornilla, en menos de 10 segundos debe decir "Estás en pausa" y
    no ofrecer **Pausar jornada**. Anota cuánto tardó.
32. Toca **Pausar jornada** con 1 barra de señal y, justo después de tocar, apaga los datos. No debe
    quedarse en "Guardando…" más de unos 10 segundos. Con datos otra vez, la pantalla debe decir la
    verdad (en pausa o no) y, si no quedó pausado, dejarte intentar de nuevo.
33. Con un pedido en camino, toca **Ya llegué**. El botón **Entregado** debe decir "Entregado en 30 s"
    y bajar; la línea de arriba "Marca la entrega cuando el cliente ya tenga su balón". No debe
    activarse antes de llegar a 0. Compara con un cronómetro: tarda unos 30 s desde que tocaste
    **Ya llegué**, no desde que abriste la pantalla.
34. Repite el paso 33 y a los 10 segundos cierra la app del todo (deslízala fuera) y ábrela de
    nuevo. La cuenta debe seguir donde iba (unos 20 s), no empezar de 30.
35. Repite el paso 33 y a los 10 segundos apaga los datos 5 segundos y préndelos. La cuenta no debe
    haberse parado ni reiniciado; al llegar a 0, **Entregado** se activa solo cuando hay datos.
36. Repite el paso 33 y bloquea la pantalla 40 segundos. Al desbloquear, **Entregado** debe estar ya
    activo (con el cobro elegido intacto si no cerraste la app).
37. Cambia la hora del celular 5 minutos hacia **adelante** (Ajustes, Fecha y hora, apaga "Automática")
    y haz el paso 33. Toca **Entregado** de inmediato. Esperado hoy: no se entrega y avisa; anota
    el texto que ves (se sabe que hoy dice "No tienes permiso", que es engañoso). Después pon la
    hora 5 minutos hacia **atrás** y repite: anota cuánto marca el botón (se sabe que hoy marca
    más de 30 s). Deja la hora en Automática al terminar.
38. Con el pedido entregado, toca **Terminar jornada**, escribe un kilometraje menor al de salida: debe
    pedir uno mayor. Escribe uno bueno, toca **Terminar jornada** y luego **Sí, terminar**. Debe verse
    tu cuadre (salí, entregué, me queda, cobré).
39. Repite una jornada y, al tocar **Sí, terminar**, apaga los datos. Con datos apagados el botón debe
    estar apagado con "Sin conexión: para terminar la jornada necesitas internet". Con datos, termina
    una sola vez. Revisa en la central que haya una sola jornada por liquidar.
40. Con el cuadre en pantalla, cierra la app, apaga los datos y ábrela instalada. Hoy no hay service
    worker: se espera que no abra o pida conexión. Anótalo. Con datos, el cuadre debe volver igual
    (mismo efectivo a entregar).
41. Abre el cuadre al sol, con brillo máximo: ¿se leen "Efectivo a entregar" y la tabla de balones sin
    forzar la vista? Haz scroll con un dedo: ¿se traba o salta?

## Para cuando existan las fases 6 y 7
24. GPS en movimiento real: con jornada y pedido en camino, maneja 10 minutos. El punto en el mapa
    de la central y del cliente debe moverse sin saltos de 2 km y marcar "sin señal" si apagas los
    datos más de 1 minuto (nunca mostrar una posición vieja como actual).
25. Segundo plano: con el reparto activo, cambia de app 2 minutos y vuelve. Debe retomar el
    envío y avisar que estuvo sin enviar.
26. Aviso push con la app cerrada, en Android y en iPhone instalado: debe llegar en menos de 10
    segundos, con sonido, y al tocarlo abrir el pedido.
27. Instalación real: manifiesto, icono, pantalla completa, arranque sin red tras la primera visita.

## Sonido y vibración con la app abierta (paso 7.4)
42. Android, con volumen y jornada aprobada, sin pedido en mano: toca la pantalla una vez y déjala
    quieta en **Tu reparto**. Que entre un pedido: debe sonar (dos notas), vibrar y decir "Entró un
    pedido nuevo." una sola vez. Recarga: no debe sonar.
43. Lo mismo en la calle, con la moto encendida: ¿se oye en el bolsillo del pecho y en el soporte?
44. Cambia de app 2 minutos mientras entran dos pedidos y vuelve: como mucho un aviso.
45. iPhone, sin el modo silencio: igual que el 42, sin vibración (el iPhone no la tiene). Después
    bloquea la pantalla, desbloquéala y, **sin tocar nada**, que entre otro pedido: anota si suena. Si
    no suena, toca la pantalla una vez y repite. Prueba también con el interruptor de silencio.
46. Con música puesta en el celular, que entre un pedido: anota si la música se corta o sigue.
47. Cliente: con el pedido abierto, cada paso del repartidor debe sonar una vez; cancelar tu propio
    pedido, no.

## H. Buscador de la portada y punto de la puerta (4.8 y 4.9)
Lo que ya cubre el navegador simulado: `tests/e2e/field/door-point-street.spec.ts` y
`finder-street.spec.ts`. La app ya se instala y abre sin conexión (pasos 7.1 y 7.2), así que en los
pasos 23 y 40 lo esperado ahora es que abra. Usa una distribuidora de prueba, con un cliente en la
libreta y un pedido **por teléfono** para él.

48. Repartidor, Android: con el pedido en **Llegaste**, párate frente a la puerta, en la calle, y
    toca **Estoy en la puerta: guardar este punto**. Permite la ubicación. Debe decir "Punto
    guardado". En la libreta (central) abre la ficha y mira el punto en un mapa: anota a cuántos
    metros quedó de la puerta.
49. Lo mismo **dentro de una casa o un mercado techado**, y también con la ubicación del celular en
    modo "aproximada" (Ajustes, permisos de Chrome, Ubicación, apaga "Usar ubicación precisa").
    Hoy guarda el punto aunque esté muy lejos y no avisa: anota el error en metros.
50. Apaga el GPS del celular (no los datos) y toca el botón: debe decir que no hay señal de GPS o
    que permitas la ubicación, y **Entregado** sigue disponible. Vuelve a encenderlo y reintenta.
51. Toca el botón y enseguida apaga la pantalla. Camina 50 m, desbloquea. Anota qué pasó: si dice
    "Punto guardado", revisa en la libreta **dónde** quedó (la puerta o donde desbloqueaste).
52. Toca el botón con 1 barra de señal. Si dice "Sin conexión: el punto no se guardó", revisa la
    libreta antes de repetir: a veces sí se guardó (defecto conocido).
53. Al sol: ¿se lee "Disponible en 30 s" y el texto de debajo? Con TalkBack encendido, toca el botón
    durante la cuenta: anota qué lee.
54. iPhone: repite el 48 y el 49. En Ajustes, Privacidad, Localización, Safari, apaga "Ubicación
    exacta" y anota el error.
55. Cliente, Android e iPhone, primera visita (borra antes los datos del sitio): en la portada,
    escribe tu dirección real y toca **Buscar**. ¿Aparece tu calle? Pide lo mismo a alguien que no
    conozca la app, sin ayudarle, y anota dónde se traba.
56. Toca **Marcar en el mapa**, arrastra el mapa con un dedo y toca tu puerta. ¿La página se
    desplaza cuando quieres mover el mapa, o al revés? ¿Se distinguen las calles al sol?
57. Primera visita, con 1 o 2 barras: toca **Usar mi ubicación**. Si dice "Todavía no hay
    distribuidoras en tu zona" donde sí las hay, es el defecto conocido: recarga y anótalo.
58. Con la app instalada: úsala una vez, pon modo avión y ábrela. Debe abrir, decir "Sin conexión"
    y mostrar tu punto y la última lista.
59. Sin borrar nada, toca **Usar mi ubicación** y escribe una dirección con la señal yendo y
    viniendo (un sótano, un ascensor). Anota todo mensaje que solo se quite al recargar.

## Lo que no tiene solución en una PWA (decirlo al usuario, no prometerlo)
- Con la pantalla apagada o la app en segundo plano, el navegador detiene el GPS: la posición no
  se publica. Solo Capacitor (fase 11) lo resuelve.
- En iPhone, el aviso push solo llega con la app instalada (iOS 16.4 o más) y con permiso dado.
- Wake Lock mantiene la pantalla encendida (más batería); si el repartidor la apaga, la central lo
  verá "sin señal".
- Una señal que "existe" pero no deja pasar datos (2 barras con zona muerta) el navegador la ve
  como conectada: el botón se activa y la espera termina con el mensaje de "No hay conexión".
