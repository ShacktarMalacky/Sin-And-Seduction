# 🌘 Eclipse Nocturna — Conquista Solar

**Jugar ahora:** [Abrir Eclipse Nocturna · Conquista Solar](https://shacktarmalacky.github.io/Sin-And-Seduction/)

> El nombre histórico `Sin-And-Seduction` se conserva en la URL del repositorio para no romper GitHub Pages; el título visible del juego es Eclipse Nocturna.

Núcleo de servidor MMORPG oscuro, escrito en Kotlin sobre Ktor. El repositorio reúne combate, seducción, corrupción, traición, clanes de sangre, eventos globales, WebSockets y persistencia PostgreSQL.

## Estado

> Prototipo técnico de servidor: la base funcional está lista para evolucionar hacia producción. La persistencia aún debe conectarse a una capa de repositorios y autenticación antes de un despliegue público.

## Sistemas

- **Combate y progresión:** infamia, deseo, rutas `NEUTRAL`, `OVERLORD` y `TEMPTRESS`.
- **Corrupción y traición:** voluntad, vínculos, robo de poder y evolución a `GOD_MODE`.
- **Clanes de sangre:** creación, miembros, pureza, infamia y usurpación.
- **IA de NPCs:** personalidades predadoras, seductoras y de infiltración.
- **Tiempo real:** canal WebSocket `/world` para eventos del mundo.
- **API HTTP:** `GET /status` y `POST /action`.
- **Persistencia:** esquema PostgreSQL en `sql/SinAndSeduction_Persistence.sql`.

## Requisitos

- JDK 17+
- Gradle 8.7+ (el workflow de GitHub Actions lo instala automáticamente)
- PostgreSQL 14+ para la persistencia

## Ejecutar

```bash
gradle --no-daemon :app:run
```

El servidor escucha en el puerto `8080`. Para construirlo:

```bash
gradle --no-daemon build
```

Para ejecutar la simulación local del mundo:

```bash
gradle --no-daemon :app:run --args='--simulation'
```

## Docker

```bash
docker build -t sin-and-seduction .
docker run --rm -p 8080:8080 sin-and-seduction
```

## API rápida

`GET /status` devuelve los jugadores activos.

`POST /action` acepta:

```json
{"attackerId":"UUID", "targetId":"UUID", "actionType":"ATTACK"}
```

Acciones disponibles: `ATTACK` y `SEDUCE`.

## CI

Cada push y pull request hacia `main` o `master` ejecuta compilación y pruebas mediante GitHub Actions.

## Licencia

Proyecto de ShacktarMalacky. Define una licencia antes de aceptar contribuciones externas.

## Observatorio 3D integrado

El sistema solar se sirve desde `app/src/main/resources/static/index.html` en la ruta raíz (`/`) del mismo servidor que expone la API. La interfaz consulta `/api/world` cada cinco segundos y muestra el estado vivo del motor. Requiere Internet para descargar Three.js desde CDN. La ruta `/status` se mantiene para clientes anteriores.

## Eclipse Nocturna · Campaña Conquista Solar

Eclipse Nocturna es el título visible de esta experiencia web. La interfaz utiliza una escena Three.js con cámara orbital, planetas seleccionables con texturas procedurales y atmósferas luminosas, corona solar animada, cinturón de asteroides, nubes sobre la Tierra, anillos de Saturno y Urano, estelas de propulsión, satélites de vigilancia para mundos aliados, torretas enemigas visibles tras el reconocimiento, secuencia de conquista con anillos de energía y fragmentos luminosos, y fondo nebular animado; incluye una nave cuya potencia se desarrolla mediante mejoras. Las órbitas mantienen una velocidad natural fija; el jugador puede ocultar o mostrar sus trazos. El mapa dibuja además rutas de expansión que indican enlaces abiertos, conquistados y bloqueados. La campaña incluye reconocimiento, infiltración, asalto, corrupción, resistencia planetaria, rutas desbloqueables, energía, integridad de casco, reparaciones, recargas de suministros, créditos, experiencia, mejoras de nave, contraataques, victoria, contratos secundarios con recompensas, órdenes tácticas rotativas con progreso y recompensas por ciclo, logros permanentes reclamables con recompensas, alertas periódicas de sector con decisiones temporizadas que cambian recursos y consecuencias al vencer, colonias construibles que generan recursos, experiencia e influencia, hangar orbital (armas, blindaje y reactor mejorables con efectos reales en combate) y guardado local compatible por navegador. La campaña es de un solo jugador y el progreso vive en localStorage; no es multijugador persistente. El estado `/api/world` del servidor se muestra cuando Ktor está disponible, pero no sincroniza el guardado de campaña.

Controles: seleccionar un planeta, reconocerlo, elegir operaciones y cerrar el ciclo para avanzar la campaña. Las órbitas mantienen una velocidad natural fija; puedes mostrar u ocultar sus trazos. El progreso de la campaña se guarda localmente en el navegador. Puedes descargar o restaurar una copia JSON desde los botones de la barra superior; importar reemplaza el guardado actual solo después de confirmarlo. Consulta [Copias de seguridad](docs/COPIAS-CAMPANA.md).

La versión web actual es una campaña individual que se ejecuta completamente en el navegador: la economía, defensas, ciclos y progreso se guardan en `localStorage`. No sincroniza acciones ni guardado con PostgreSQL y aún no constituye un MMORPG multijugador. Usa Three.js por CDN, por lo que requiere conexión para descargar esa librería.


### Civilizaciones autónomas
Cada mundo tiene población persistente, un líder y cuatro equipos NPC con especialidades distintas. Cada ciclo las civilizaciones producen créditos, comida, investigación e influencia; las aliadas contribuyen al tesoro compartido, mientras las rivales guardan recursos. Los consejos enemigos siguen reglas tácticas visibles: responden a fronteras reconocidas, refuerzan defensas con cargo a sus reservas y explican cada decisión en el panel del mundo. La campaña sigue guardada localmente en el navegador.


### Civilizaciones, NPC y producción
Cada mundo posee población persistente, un liderazgo propio y cuatro NPC con nombres y responsabilidades distintas (industria, ciencia, defensa y diplomacia). Las civilizaciones producen créditos, comida, investigación e influencia al cerrar cada ciclo; los mundos controlados entregan sus recursos a la campaña y acumulan recursos estratégicos compartidos. Los consejos rivales guardan sus reservas, eligen entre reforzar una frontera reconocida, priorizar suministros, investigar o consolidarse, y muestran el motivo de su decisión en el informe del planeta. Población, tesorerías, reservas y decisiones se guardan con la campaña local.

### Directivas civiles del comandante
En mundos aliados, el comandante puede asignar una directiva de Equilibrio, Economía, Ciencia, Defensa o Diplomacia. Cada orden cambia permanentemente la distribución de especialistas del planeta: 18 puntos porcentuales pasan al área elegida y los otros equipos reducen su personal proporcionalmente. La industria, la investigación, la influencia y la capacidad de refuerzo usan el nuevo reparto; la decisión y composición se muestran en el informe del mundo y quedan guardadas por planeta.
La directiva de Defensa también repara las defensas del planeta aliado cada ciclo; en mundos enemigos la seguridad dirige los refuerzos de frontera. El panel anticipa la protección por ciclo junto con los demás recursos.

### Laboratorio y árbol tecnológico
La investigación acumulada por las civilizaciones se puede invertir desde el panel del laboratorio en tres líneas permanentes, con tres niveles cada una: Rutas de abastecimiento añade créditos por mundo aliado; Doctrina de asalto aumenta el daño de sabotajes y asaltos; Reparación orbital reduce el daño al casco y amplía la reparación automática al cerrar ciclos. Cada nivel consume puntos científicos (45, 90 y 150); el saldo, los niveles y sus efectos se conservan en la campaña local.

### Recuperación de campaña y pruebas
Cuando no quedan créditos suficientes para recargar o reparar una flota inutilizada, el botón permite cerrar el ciclo para recuperar energía, algo de casco y producción civil. El daño mostrado en las operaciones incluye las tecnologías desbloqueadas. El CI valida sintaxis y ejecuta pruebas de comportamiento de campaña con Node.js, además de las pruebas de Kotlin.

