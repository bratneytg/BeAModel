# Seguridad

Para orientar tus auditorías: qué se protege, dónde está y qué queda fuera.

| Ataque | Defensa | Código |
|---|---|---|
| Quedarse con un servidor recién instalado | Código de un solo uso para la primera cuenta | `auth.ts` |
| Fuerza bruta | Espera creciente por IP y por cuenta, scrypt, mismo tiempo exista o no el usuario | `auth.ts` |
| Robo de sesión | Cookie `__Host-`, HttpOnly, Secure y SameSite=Strict; en la base solo va su hash; se cierran por dispositivo | `auth.ts` |
| CSRF | SameSite=Strict, cabecera `x-bam` obligatoria, comprobación de Origin y Sec-Fetch-Site, sin CORS | `app.ts` |
| XSS | React sin HTML crudo, CSP sin scripts en línea, archivos servidos con `sandbox` y `nosniff` | `app.ts`, `routes/library.ts` |
| Acceso a lo de otro usuario (IDOR) | Toda consulta filtra por `user_id`; identificadores aleatorios de 96 bits | `routes/` |
| Inyección SQL | Consultas siempre parametrizadas | `db.ts` |
| Inyección de órdenes | `spawn` sin shell y con rutas generadas por el servidor | `video.ts` |
| Archivos trampa y metadatos | Toda imagen y audio se descodifica y se vuelve a codificar; límite de píxeles y de tamaño | `storage.ts`, `video.ts` |
| Salir de la carpeta | Los archivos se buscan por identificador, nunca por ruta del cliente | `storage.ts` |
| Escribir en cualquier carpeta | La carpeta de fotos solo existe en la app de Windows, que escucha en el propio PC; solo la cambia quien administra; ruta completa de un disco local, sin red ni carpetas de la app; los nombres se limpian y solo se escriben imágenes recodificadas | `folder.ts` |
| SSRF en enlaces | Solo https al 443, IP comprobada y fijada, redirecciones revisadas, bloqueo de redes privadas y de Tailscale | `links.ts` |
| Fuga de claves | Solo en `claves.env` (600); la API dice si existen, nunca su valor; no llegan a Chromium ni a ffmpeg | `config.ts`, `compute.ts` |
| Cambio de claves con una sesión robada | Solo quien administra y repitiendo su contraseña, con freno a la fuerza bruta; formato estricto para que no cuele otra variable ni otra cabecera; se comprueban solo contra las direcciones oficiales; queda en Actividad | `keys.ts`, `routes/keys.ts` |
| Abuso del panel de usuarios | Solo quien administra; cambiar una contraseña, dar la administración o borrar exige repetir la propia; nadie puede quitársela a sí mismo; se ven cantidades, no el contenido | `routes/auth.ts` |
| Modelos añadidos | Solo de proveedores fijos, de familias conocidas y presentes en la lista de la propia clave; no se escribe ningún nombre ni dirección | `catalog.ts`, `routes/keys.ts` |
| Contenedor | Sin root, solo lectura, sin capacidades, `no-new-privileges`, límites de memoria y procesos | `docker-compose.yml` |
| Android | Solo https, sin copias de seguridad, puente limitado al origen, sin acceso a archivos, compartir solo acepta `content://` de otras apps | `android/` |

`server/test/api.test.ts` prueba la mayoría contra el servidor real.

## Lo que no cubre

- Los archivos de `data/` no van cifrados en disco. Quien tenga acceso al servidor los puede leer: cifra el disco si te preocupa. `deploy/copia.sh` sí cifra las copias.
- Chromium corre con `--no-sandbox` porque el contenedor no tiene los permisos que pide su aislamiento. Solo abre una página propia, en una dirección interna y sin salida a internet, y recibe imágenes ya recodificadas.
- El filtro de textos es una lista de palabras y se puede esquivar. El límite firme es el filtro del proveedor externo y que el motor local no modela cuerpos desnudos.
- Quitar una clave no pide contraseña, solo una sesión de administración: molesta, pero no filtra nada.
- La moderación de Grok actúa en toda petición y no se puede apagar desde la API, pero xAI tuvo que endurecerla en enero de 2026 por retoques sexualizados de personas reales. La app añade su propio filtro de textos y la orden de que la persona salga vestida. Si prefieres no depender de ella, no pongas su clave.
- La API de FLUX deja graduar su moderación (0 es lo más estricto; de serie, 2). La app la envía siempre en 1, fija en `providers/bfl.ts`, y no hay ajuste para cambiarla.
- Las fotos de un enlace de inspiración se guardan en tu servidor hasta que borres la inspiración. Solo salen a una IA si pides un prompt de una de ellas.
- Las copias de la carpeta elegida son archivos normales: borrar una persona o una foto en la app no las borra de ahí.
- No hay segundo factor. La primera barrera es Tailscale.
- Lo enviado a cada IA queda sujeto a sus condiciones. Cada envío se anota en Ajustes, Privacidad, Actividad.
