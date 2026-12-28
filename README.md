# BeAModel

Sube unas fotos de una persona y la IA hace su modelo: la misma cara vista desde todos los lados. Con él haces sesiones de fotos y vídeos en cualquier escenario. Un servidor propio, un panel para el PC y una app Android, sincronizados por Tailscale.

![El modelo de una persona en el panel](docs/capturas/sesion.jpg)

![Los cinco diseños](docs/capturas/disenos.jpg)

## Instalar en el servidor

Con Docker y Tailscale ya instalados:

```bash
git clone https://github.com/bratneytg/BeAModel.git && cd BeAModel
deploy/instalar.sh
```

Al terminar enseña la **dirección** (`https://tu-servidor.tu-red.ts.net:8446`) y el **código** para crear tu cuenta. Solo es accesible desde tu red de Tailscale: no uses Funnel con esta app, guarda caras.

| Orden | Para qué |
|---|---|
| `deploy/actualizar.sh` | Traer la última versión. Con `--auto`, cada 10 minutos |
| `deploy/copia.sh` | Copia de seguridad cifrada de todo |
| `docker compose logs -f` | Ver qué está pasando |

Si los puertos están ocupados: `BAM_PORT=8771 BAM_TS_PORT=8447 deploy/instalar.sh`.

## App Android

El APK está en [Releases](https://github.com/bratneytg/BeAModel/releases). Al abrirla, escribe la misma dirección. Necesita la app de Tailscale activa en el móvil.

- Comparte fotos o enlaces desde Instagram, Pinterest o la galería con **Usar como inspiración**.
- Avisa cuando termina un trabajo, aunque esté cerrada.
- Bloqueo con huella y capturas de pantalla desactivadas, en Ajustes, Privacidad.

Ejecuta `deploy/crear-firma.sh` una vez y guarda sus dos secretos en GitHub. Sin firma propia cada APK se firma distinto y hay que desinstalar la app para actualizarla.

## Sesiones y prompts

- Si escribes en **Texto**, la foto sigue solo eso. Los demás ajustes se ignoran, salvo los que actives en **Usar también**.
- **Foto real** añade a tu texto un acabado de foto de móvil: piel sin retocar, luz del sitio y un lugar vivido. Solo escribes la escena.
- Bajo la vista previa eliges de qué foto del modelo parte la sesión. En **Auto** la elige la app según la toma.
- En **Estilos, Ambientaciones** creas lugares vacíos con IA o importas fotos. Se eligen en **Sesión, Escenario**: esa foto es la base, se integra a la persona en ella y después se aplica tu texto. Con **Editar** las cambias con palabras.
- Al sacar un prompt de una foto eliges **La foto entera** o **Solo la ambientación**.
- Al editar una foto **Con palabras** puedes añadir hasta 4 imágenes de apoyo: una prenda, un objeto, o fotos del propio modelo para corregir el parecido.
- En Windows, **Ajustes, Guardado** elige la carpeta del PC donde se deja una copia de cada foto, por persona y sesión.
- En **Estilos, Inspiración**, **Prompt de una foto** convierte una imagen en un texto que puedes retocar, guardar y volver a usar.

## Usuarios

En **Ajustes, Usuarios**, quien administra añade cuentas, cambia contraseñas olvidadas, cierra sesiones, bloquea, da la administración o borra. Cada persona tiene su propio espacio y el panel no enseña sus fotos.

## Claves de IA

Son opcionales. Ponlas en el panel, en **Ajustes, Modelos de IA**: ahí mismo se comprueban, se permite el envío y se elige el modelo de fotos, de vídeo y de textos. Solo puede cambiarlas quien administra, con su contraseña, y no se vuelven a mostrar.

También puedes escribirlas a mano en `data/claves.env`; se cargan solas, sin reiniciar.

| Variable | Qué activa |
|---|---|
| `GOOGLE_API_KEY` | Fotos realistas, editar con palabras, vídeo con IA, leer estilos, enriquecer textos |
| `OPENAI_API_KEY` | Fotos realistas, editar con palabras, leer estilos, enriquecer textos |
| `XAI_API_KEY` | Grok: lo mismo que Google |
| `BFL_API_KEY` | FLUX: fotos realistas, editar con palabras |
| `ANTHROPIC_API_KEY` | Claude: prompts de fotos, leer estilos, enriquecer textos |
| `MISTRAL_API_KEY` | Mistral: lo mismo que Claude |
| `INSTAGRAM_TOKEN`, `INSTAGRAM_USER_ID` | Leer el estilo de perfiles profesionales de Instagram |

En cada IA eliges su modelo de fotos, de vídeo y de textos. **Añadir modelo** enseña los nuevos que ofrece tu clave, así que no hace falta actualizar la app cuando sale uno. FLUX, Claude y Mistral están en **Añadir otra IA**. Otra empresa distinta sí es código: antes hay que comprobar que su filtro no se puede apagar.

## Boceto 3D o IA externa

| | Boceto 3D | IA externa |
|---|---|---|
| Dónde se procesa | En tu servidor | La IA que elijas |
| Qué se envía fuera | Nada | Hasta 4 imágenes de la persona (fotos y vistas de su modelo) y, si quieres, el boceto |
| Aspecto | Muñeco 3D sencillo | Fotografía realista |
| Necesita clave | No | Sí |

No hay un modelo local que genere fotos realistas de personas, y es a propósito: sin un filtro que no se pueda apagar, serviría para crear desnudos o falsificaciones de gente real. Por lo mismo, los proveedores y sus direcciones están fijados en el código.

## Límites

- Solo personas adultas y con su permiso. Sin desnudos ni contenido sexual.
- Del estilo de otras personas se leen color, luz y encuadre. Su cara no se usa. Las fotos analizadas se quedan guardadas en tu servidor hasta que las borres.
- Los perfiles de Instagram solo se leen con la API oficial. Los tableros de Pinterest usan su RSS público, que a veces falla: compartir las fotos con la app funciona siempre.
- De un enlace se busca la foto entera, no el recorte para compartir. Las publicaciones de Instagram solo dan una vista previa recortada: para un prompt fiel, sube la foto.

## Desarrollo

```bash
npm install && npm run build
npm start                    # http://127.0.0.1:8770
npm run dev:web              # interfaz con recarga en caliente
npm run typecheck && npm test
```

Hacen falta Node 22.13 o superior, Chromium (o Chrome) y ffmpeg. Para probar sin https: `INSECURE_COOKIES=1`.

[Arquitectura](docs/ARQUITECTURA.md) · [Seguridad](docs/SEGURIDAD.md) · [Licencias de terceros](docs/LICENCIAS.md)
