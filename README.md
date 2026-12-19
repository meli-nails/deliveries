# Delibery — plataforma de operaciones para restaurantes

Web app de gestión de pedidos y reparto, con un panel para el restaurante y una experiencia móvil para repartidores. Todo el código del repositorio se mantiene en la rama **main**.

## Proyecto Supabase conectado

- Nombre: `Delibery`
- Project ref: `obekufkflzexkijwxwgx`
- Región: `sa-east-1` (São Paulo)
- URL: `https://obekufkflzexkijwxwgx.supabase.co`
- La URL y la clave publishable están en `supabase-config.js`. La clave publishable es pública por diseño. **Nunca** guardar una `service_role` ni una secret key en el frontend o el repositorio.

El proyecto de Supabase anterior de Meli Nails no se utiliza ni se modifica.

## Funciones implementadas

- Registro, inicio de sesión, recuperación de contraseña y configuración inicial del restaurante mediante Supabase Auth.
- Creación de empresa y sucursal principal.
- Modelo SaaS multiempresa con roles: propietario, administrador, gerente, operador, despachador, caja y repartidor.
- RLS activa en las 15 tablas del esquema público; acceso aislado por membresía de la empresa.
- Alta/edición de productos, precio, categoría, disponibilidad e imagen mediante URL.
- Alta/edición de repartidores, teléfono obligatorio, estado y vehículo.
- Invitación de un repartidor mediante enlace de un solo uso, con expiración de 72 horas y aceptación desde su cuenta.
- Creación transaccional de pedidos: valida productos/precios en la base, conserva nombre, precio e imagen del producto en cada ítem, actualiza el cliente y guarda la dirección.
- Dirección completa, barrio, referencias y coordenadas. El panel permite marcar la ubicación sobre el mapa, mover el pin o usar el GPS del dispositivo.
- Estados del pedido: recibido, preparando, listo, asignado, retirado, en camino, entregado, fallido y cancelado.
- Asignación y reasignación de repartidores con control de disponibilidad y registro de eventos.
- App móvil del repartidor con aceptar, retirar, iniciar recorrido, marcar entrega/falla, registrar llegada y abrir llamada/WhatsApp.
- Normalización de teléfonos argentinos para enlaces WhatsApp (prefijo internacional 54/9).
- Seguimiento GPS en primer plano mientras la app del repartidor está abierta y el dispositivo mantiene permiso/ubicación.
- Mapa operativo Leaflet + OpenStreetMap dentro de Delibery, sin abrir Google Maps; muestra pedidos geolocalizados y la última ubicación GPS.
- Historial, exportación CSV, caja/movimientos y estadísticas desde datos reales.
- Supabase Realtime para pedidos, asignaciones y puntos GPS.

## Puesta en marcha

1. Publicar los archivos de la raíz del repositorio en un hosting HTTPS.
2. En Supabase Auth, establecer la URL del sitio publicado y agregar esa URL como redirect permitida. Para pruebas locales, agregar también el origen local utilizado.
3. Abrir la web, crear una cuenta, confirmar el correo cuando Supabase lo solicite e iniciar sesión.
4. Completar el restaurante, cargar productos y agregar repartidores.
5. En la ficha de cada repartidor, generar y compartir el enlace de acceso. El repartidor abre el enlace en su teléfono, crea la cuenta y acepta la invitación.
6. El repartidor permite ubicación GPS desde el navegador. Para el seguimiento, debe mantener la app activa.

## Mapa, GPS y mensajería: límites técnicos

- La cartografía está integrada en el panel con Leaflet y mosaicos de OpenStreetMap; no depende de Google Maps. El mapa dibuja destinos y posiciones GPS. **Aún no incluye cálculo de rutas optimizadas ni navegación giro a giro**; para producción hay que elegir y configurar un servicio de ruteo propio o contratado y validar sus condiciones/SLA.
- El mapa de carga de pedidos permite marcar una coordenada exacta o tomar la ubicación del propio dispositivo. No se geocodifica automáticamente una dirección escrita ni se inventan coordenadas.
- El GPS web reporta ubicación mientras el navegador mantiene la página activa. Android/iOS pueden suspender la geolocalización en segundo plano; para rastreo continuo se necesita una app nativa o un componente de background location probado.
- Los botones de llamada/WhatsApp abren las aplicaciones del dispositivo. «Avisar que llegué» registra el evento en el historial y abre WhatsApp con un texto preparado, pero el repartidor debe tocar Enviar. La automatización requiere WhatsApp Business Platform/Cloud API, credenciales y plantillas aprobadas.
- La imagen de producto se configura por URL. Todavía no está habilitada la subida directa a Supabase Storage.

## Base de datos y migraciones

Las migraciones ya se aplicaron al proyecto conectado. Los archivos versionados en `supabase/migrations/` reproducen la secuencia:
- `20261219161039_delibery_core_schema.sql`
- `20261219161107_restrict_driver_assignment_reads.sql`
- `20261219161719_tighten_driver_data_access_and_assignment.sql`
- `20261219161853_tenant_integrity_and_least_privilege.sql`
- `20261219161918_rls_policy_cleanup_and_fk_indexes.sql`
- `20261219162044_protect_plan_changes_and_driver_invites.sql`
- `20261219162224_protect_plan_changes_and_driver_invites_repeat.sql`

La migración `20261219162224_protect_plan_changes_and_driver_invites_repeat.sql` repite de forma idempotente una protección anterior por el historial de despliegue. La migración `20261219175211_unify_delibery_complete_service.sql` elimina la columna de planes y su trigger asociado. No ejecutar migraciones antiguas nuevamente contra la base actual sin verificar primero su historial.

## Estado de esta entrega y tareas de producción pendientes

La base operativa, el panel y el flujo móvil inicial están implementados, pero **esto aún no equivale a un SaaS listo para vender sin pruebas adicionales**. Queda pendiente:

- Pruebas end-to-end con cuentas reales y dos empresas aisladas; no se crearon usuarios de prueba en el proyecto.
- Administración visual de varias sucursales y alta de empleados/roles distintos del repartidor.
- Subida de imágenes a Storage.
- Checkout público para pedidos hechos por los clientes desde una web.
- Motor de ruteo, rutas múltiples y navegación giro a giro dentro de la app.
- GPS en segundo plano probado en Android/iOS.
- Notificaciones automáticas y WhatsApp oficial.
- Suscripciones, cobros y enforcement de límites por plan.
- Backups, monitoreo, retención de coordenadas GPS, pruebas de carga y revisión de seguridad externa.
- Configurar dominio/hosting y redirect URLs de Auth.

## Revisión de seguridad

Los RPC públicos que ejecutan operaciones privilegiadas usan `SECURITY DEFINER` intencionalmente para mantener transacciones atómicas, pero verifican usuario autenticado, pertenencia y rol antes de modificar datos. Las funciones de autorización y los validadores de integridad están en el esquema no expuesto `private`. Los avisos genéricos de Supabase sobre esos RPC deben revisarse junto con sus controles internos, no ignorarse sin análisis.
