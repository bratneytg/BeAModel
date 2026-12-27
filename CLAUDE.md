# BeAModel

Modelos de personas hechos con IA y sesiones de fotos. Todo el texto visible, los comentarios y los commits van en español. Lee `docs/ARQUITECTURA.md` antes de cambios grandes.

- Comprueba con `npm run typecheck && npm run build && npm test`. La prueba completa usa Chromium de verdad y tarda varios minutos sin GPU.
- Los límites no se relajan: ningún modelo local que genere fotos realistas de personas, solo proveedores con filtro que no se pueda apagar y direcciones fijas, `moderation: auto`, y el avatar siempre vestido.
- El repositorio es público: nada de claves, fotos de personas reales ni direcciones del servidor.
- Toda entrada de la API pasa por zod y toda consulta filtra por `user_id`.
- `web/src/engine/` se usa en la vista previa y en el servidor: un cambio ahí afecta a los dos.
- Android solo se compila en GitHub Actions.
