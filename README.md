# Delibery — sistema de gestión de delivery

Aplicación web para restaurantes, con panel de operaciones y experiencia móvil para repartidores. El código se trabaja sobre la rama **main**.

## Proyecto Supabase
- Proyecto: `Delibery`
- Project ref: `obekufkflzexkijwxwgx`
- Región: `sa-east-1` (São Paulo)
- La URL y la clave publishable están en `supabase-config.js`. La clave publishable puede estar en el cliente; nunca guardar una `service_role` o secret key en este repositorio.

## Funcionalidad implementada
- Registro e inicio de sesión con Supabase Auth.
- Alta del espacio de trabajo del restaurante y sucursal principal.
- Separación de datos multiempresa mediante RLS y roles.
- Alta y gestión de productos con precio, disponibilidad e imagen URL.
- Alta y gestión de clientes, con teléfono y direcciones asociadas a pedidos.
- Creación de pedidos transaccional desde RPC: valida productos en base de datos y guarda nombre, imagen y precio histórico del producto.
- Flujo de preparación, pedido listo, asignación, retiro, recorrido y entrega.
- Gestión de repartidores, invitación de acceso vinculada a una cuenta y app móvil del repartidor.
- Acciones telefónicas y enlaces de WhatsApp.
- GPS en vivo mientras la app del repartidor está abierta y el navegador mantiene el permiso de ubicación.
- Mapa Leaflet con cartografía OpenStreetMap y marcadores para direcciones con coordenadas y última ubicación GPS.
- Historial, exportación CSV, movimientos de caja y estadísticas calculadas desde los pedidos reales.
- Actualización en tiempo real de pedidos, asignaciones y posiciones GPS mediante Supabase Realtime.

## Abrir y configurar
1. Publicar los archivos de la raíz del repositorio en un hosting HTTPS (GitHub Pages sirve para pruebas).
2. En Supabase Auth, configurar las URLs de redirección del dominio publicado.
3. Crear una cuenta desde la pantalla inicial. Si Supabase requiere confirmación de correo, confirmar el mensaje y luego iniciar sesión.
4. Completar el nombre del restaurante y el nombre del propietario.
5. Cargar el menú y los repartidores. En cada repartidor, generar un enlace de acceso y compartirlo para que cree su cuenta.
6. Abrir la app en el teléfono del repartidor, aceptar la invitación y habilitar ubicación GPS.

## Mapa, GPS y WhatsApp: límites reales
- El mapa usa Leaflet y mosaicos de OpenStreetMap; no depende de Google Maps. Para operación comercial con volumen se debe configurar un proveedor de mosaicos/ruteo con SLA y revisar sus condiciones de uso. Esta versión muestra destinos y posiciones; aún no calcula rutas optimizadas giro a giro.
- El GPS web actualiza la ubicación mientras la aplicación permanece abierta/en primer plano. Los navegadores móviles pueden suspender el seguimiento en segundo plano; para rastreo continuo se necesita una app nativa o una implementación de geolocalización background validada.
- Llamada y WhatsApp abren los enlaces del teléfono. El aviso de llegada prepara un mensaje para que el repartidor lo envíe; no es un envío automático. Para automatización real se debe integrar WhatsApp Business Platform/Cloud API y sus plantillas aprobadas.
- La geolocalización del cliente requiere coordenadas cargadas/confirmadas; no se inventan coordenadas a partir del texto de una dirección.

## Base de datos y migraciones
- Esquema base: `supabase/migrations/202612190001_delibery_core.sql`
- Ajuste RLS para asignaciones: `supabase/migrations/202612190002_assignment_read_policy.sql`
- Las migraciones ya fueron ejecutadas en el proyecto Supabase indicado. No volver a aplicarlas sobre esa misma base si se detecta que ya están registradas.
- Todas las tablas operativas en `public` tienen RLS habilitado. Las funciones de autorización se guardan en el esquema no expuesto `private`.

## Verificación y estado
Esta entrega cubre el núcleo de operaciones para un restaurante y su app de reparto. No incluye todavía onboarding/invitaciones para empleados distintos de repartidores, sucursales múltiples con selector, carga de imágenes en Storage, checkout público, optimización comercial de rutas, integración oficial automática de WhatsApp, pagos/suscripciones ni pruebas de carga/penetración. Antes de usarla como servicio comercial en producción, completar pruebas con cuentas separadas de dos restaurantes, revisión de políticas, backups, monitoreo y un proveedor de mapas/rutas para producción.
