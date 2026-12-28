# Arquitectura

```
 Panel (PC)  ─┐                         ┌─ SQLite + archivos (data/)
              ├─ Tailscale ─ Fastify ───┼─ cola persistente ─┬─ local: Chromium sin ventana (3D, edición, recorte)
 App Android ─┘   https    /api + SSE   │                    ├─ ia: Google, OpenAI, Grok, FLUX, Claude, Mistral
                                        └─ claves.env        └─ video: ffmpeg
```

| Carpeta | Contenido |
|---|---|
| `shared/` | Esquemas zod, catálogo, estilos, prompts y límites de contenido. Los usan servidor e interfaz |
| `server/` | API, cuentas, cola, proveedores, vídeo |
| `web/src/engine/` | Motor 3D y de revelado. El mismo código dibuja la vista previa y la foto final |
| `web/src/compute/` | Página que el servidor abre en Chromium para trabajar en segundo plano |
| `web/src/ui/` | Interfaz. `themes.css` tiene los cinco diseños |
| `android/` | App nativa en Kotlin alrededor del panel: compartir, avisos, descargas, bloqueo |

## Cómo se hace el modelo de una persona

Son 8 fotos hechas con IA (`shared/views.ts`): perfiles, tres cuartos, frente, espalda y cuerpo entero, con la misma luz y el mismo fondo.

1. El trabajo `perfil` de `tasks.ts` hace primero la vista de frente con las fotos reales.
2. Las demás salen en paralelo con esas fotos y la de frente como referencia, para que todas sean la misma persona.
3. Se guardan en `photos` con `person_id` y `angle`: por eso se pueden retocar, usar en vídeos y borrar como cualquier foto. Si hay una versión retocada, se usa esa.
4. En cada sesión, `viewsFor` elige las que más se parecen a la toma y se envían detrás de una foto real. Si se elige una foto de partida (`base`), esa va la primera.

El panel las enseña como imágenes normales. El motor 3D solo se descarga si eliges **Boceto 3D**.

## Cuando hay texto, manda el texto

Si una sesión con IA lleva texto, `buildPrompt` solo envía ese texto, el formato y los límites de contenido. Escenario, luz, cámara, pose, revelado, look y boceto se ignoran salvo los que se activen en `cfg.use`. Las reglas están en `textRules`, `uses` y `effective` (`shared/schema.ts`), y las comparten la vista previa y el servidor. Las sesiones anteriores a este cambio se migraron con todo activado, para que «más fotos» salga igual que antes.

## Prompts de fotos

`POST /inspirations/:id/prompt` pide a la IA de textos que describa una foto guardada (lugar, pose, ropa, luz, encuadre; nunca a la persona) y devuelve el prompt para revisarlo. Se guarda aparte, en `prompts`, con una copia pequeña de su foto.

## Retocar con imágenes de apoyo

`POST /photos/:id/prompt` admite `refs`, hasta 4 archivos del usuario. `foto.prompt` separa las que son de la misma persona (sus fotos y vistas) del resto, y `buildEditPrompt` lo dice en el texto: las primeras sirven para el parecido; de las demás solo se toma el detalle pedido, nunca la cara de quien salga.

## Ambientaciones

Un lugar sin nadie, en la tabla `backdrops`: creado por el trabajo `ambiente` (solo sale el texto; `buildPlacePrompt` en `shared/places.ts` exige siempre un lugar vacío) o importado. En una sesión se usa con `scene.set = 'foto'` y su archivo en `scene.image`. Con IA esa foto va la primera y es la que se edita (`placePrompt`): primero se integra a la persona y luego se aplica el texto. Luz y cámara no cuentan salvo que se activen en `cfg.use` (`placeRules`), porque un plano corto con fondo desenfocado hacía que del lugar solo quedara el cielo. Al borrarla, su archivo pasa a ser suelto, para que «más fotos» siga funcionando en las sesiones que la usan.

## Carpeta de las fotos

En Windows el lanzador pone `SAVE_FOLDER=1` y quien administra puede elegir una carpeta. `folder.ts` deja ahí una copia con nombre legible de cada foto y ambientación creada. `data/media` no se mueve nunca: es lo que garantiza que no se pierda nada. La ventana para elegirla la abre `BeAModel.exe --carpeta`.

## Cómo se hace el boceto 3D

1. MediaPipe Face Mesh localiza 468 puntos en cada foto (`compute/main.ts`).
2. `engine/face.ts` endereza cada cara, promedia la forma dando más peso a las fotos de frente y hornea una textura con lo mejor de cada una, rebajando la luz original.
3. `engine/head.ts` cierra el cráneo; `hair.ts` hace crecer mechones según el corte.
4. `engine/rig.ts` coloca el esqueleto y `body.ts` genera la ropa como campos de distancia alrededor de la pose. No hay cuerpo bajo la ropa.
5. `engine/stage.ts` acumula decenas de tomas con luz y objetivo ligeramente movidos: de ahí salen las sombras blandas y el desenfoque.

## Ampliar

- **Escenario, luz, pose, prenda o corte**: añade el nombre a la lista de `shared/schema.ts`, su texto en `catalog.ts` y su caso en `engine/`. Aparece solo en la interfaz.
- **Estilo de serie**: una entrada en `shared/presets.ts`.
- **Modelo de un proveedor que ya está**: desde el panel, con **Añadir modelo**. Para dejarlo de serie, una línea en `MODELS`, en `shared/catalog.ts`.
- **Proveedor nuevo**: su nombre en `PROVIDERS` y sus familias en `kindOf` (`shared/catalog.ts`), un archivo en `server/src/providers/`, su clave en `server/src/keys.ts` y su fila en `web/src/ui/screens/Models.tsx`. Si es opcional, también en `EXTRA_PROVIDERS`: sale en **Añadir otra IA**. Requisito para las que hacen fotos o vídeos: que su filtro de desnudos no se pueda desactivar desde la app.
- **Trabajo nuevo en segundo plano**: `define('nombre', { lane, run, fail })` en `server/src/tasks.ts`.
- **Diseño nuevo**: un bloque `[data-theme=…]` en `themes.css` y su nombre en `THEMES`.
- **Cambio en la base de datos**: un elemento más al final de `MIGRATIONS`, sin tocar los anteriores.

## Que no se pierda nada

Todo vive en `data/`: la base, `media/` y las claves. En Windows es `%LOCALAPPDATA%\BeAModel\data`, fuera de la carpeta del programa, así que actualizar o reinstalar no la toca. Antes de cambiar el esquema se guarda una copia de la base en `data/copias` (las tres últimas). Lo cubren `server/test/reinicio.test.ts` y `windows/prueba.mjs --despues`.

## Crecer

La cola tiene un límite por carril (`AI_PARALLEL` para la IA). El carril local va de uno en uno porque usa toda la CPU. Para repartir en varias máquinas bastaría sustituir `db.ts` por PostgreSQL y `storage.ts` por un almacén S3: el resto no toca disco ni SQL directamente salvo a través de ellos.
