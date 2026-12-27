# Arquitectura

```
 Panel (PC)  ─┐                         ┌─ SQLite + archivos (data/)
              ├─ Tailscale ─ Fastify ───┼─ cola persistente ─┬─ local: Chromium sin ventana (3D, edición, recorte)
 App Android ─┘   https    /api + SSE   │                    ├─ ia: Google, OpenAI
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

## Cómo se hace el avatar

1. MediaPipe Face Mesh localiza 468 puntos en cada foto (`compute/main.ts`).
2. `engine/face.ts` endereza cada cara, promedia la forma dando más peso a las fotos de frente y hornea una textura con lo mejor de cada una, rebajando la luz original.
3. `engine/head.ts` cierra el cráneo; `hair.ts` hace crecer mechones según el corte.
4. `engine/rig.ts` coloca el esqueleto y `body.ts` genera la ropa como campos de distancia alrededor de la pose. No hay cuerpo bajo la ropa.
5. `engine/stage.ts` acumula decenas de tomas con luz y objetivo ligeramente movidos: de ahí salen las sombras blandas y el desenfoque.

## Ampliar

- **Escenario, luz, pose, prenda o corte**: añade el nombre a la lista de `shared/schema.ts`, su texto en `catalog.ts` y su caso en `engine/`. Aparece solo en la interfaz.
- **Estilo de serie**: una entrada en `shared/presets.ts`.
- **Modelo de un proveedor que ya está**: una línea en `MODELS`, en `shared/catalog.ts`.
- **Proveedor nuevo**: un archivo en `server/src/providers/`, su clave en `server/src/keys.ts` y su fila en `web/src/ui/screens/Models.tsx`. Requisito: que su filtro de desnudos no se pueda desactivar.
- **Trabajo nuevo en segundo plano**: `define('nombre', { lane, run, fail })` en `server/src/tasks.ts`.
- **Diseño nuevo**: un bloque `[data-theme=…]` en `themes.css` y su nombre en `THEMES`.
- **Cambio en la base de datos**: un elemento más al final de `MIGRATIONS`, sin tocar los anteriores.

## Crecer

La cola tiene un límite por carril (`AI_PARALLEL` para la IA). El carril local va de uno en uno porque usa toda la CPU. Para repartir en varias máquinas bastaría sustituir `db.ts` por PostgreSQL y `storage.ts` por un almacén S3: el resto no toca disco ni SQL directamente salvo a través de ellos.
