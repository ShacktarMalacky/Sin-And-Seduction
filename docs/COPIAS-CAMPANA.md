# Copias de seguridad de Eclipse Nocturna

La campaña se guarda automáticamente en el almacenamiento local del navegador. Para trasladarla o respaldarla, usa los botones de descarga y restauración junto al guardado manual.

## Descargar una copia

1. Pulsa **⬇ Exportar campaña** en la barra superior.
2. Guarda el archivo JSON descargado en un lugar seguro.
3. El archivo contiene el estado completo de la campaña: recursos, mundos, flotas, civilizaciones, progreso y registros.

## Restaurar una copia

1. Pulsa **⬆ Importar campaña** y selecciona un archivo JSON exportado por Eclipse Nocturna.
2. El archivo debe usar el formato de copia compatible, tener menos de 2 MB y pasar las comprobaciones básicas del estado y los mundos.
3. Confirma la restauración. Se reemplazará el progreso guardado en este navegador; crea primero una copia de seguridad si quieres conservarlo.

Un archivo rechazado no reemplaza el guardado. La importación no sincroniza la partida con otros dispositivos ni con el servidor Ktor. El JSON no está cifrado: quien tenga el archivo puede leer y modificar el progreso; no lo compartas si quieres mantenerlo privado. El juego normaliza el estado al cargarlo, pero los archivos de terceros no están firmados y no deben considerarse confiables.

La copia incluye valores ficticios de la campaña; no contiene datos de servicios externos. La opción **Reiniciar campaña** borra el progreso local, no los archivos de copia que hayas descargado.
