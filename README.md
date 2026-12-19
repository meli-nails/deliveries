# Delibery — plataforma de gestión de delivery

Nueva base del producto SaaS para restaurantes. El repositorio se reconstruye desde cero en la rama **main**; el historial Git anterior permanece disponible para recuperar los archivos eliminados.

## Estado actual

Esta primera entrega es un prototipo frontend navegable y adaptable a móvil. Incluye vistas iniciales para:
- Resumen operativo y pedidos.
- Repartidores.
- Mapa operativo de referencia.
- Clientes.
- Historial, caja y estadísticas.

Los datos visibles son demostrativos y se mantienen solo en memoria del navegador. No hay todavía autenticación, persistencia, GPS real, mapas/rutas reales, WhatsApp automático ni aislamiento multiempresa.

## Decisiones técnicas

- No se reutiliza la base de datos Supabase que estaba conectada a Meli Nails. Ese proyecto contiene datos y tablas de reservas de otro producto.
- La siguiente etapa debe crear/configurar un proyecto Supabase dedicado a Delibery.
- Modelo multiempresa desde el inicio: empresas, sucursales, miembros/roles, clientes, pedidos, repartidores, asignaciones, eventos de entrega y liquidaciones.
- Row Level Security (RLS) debe aislar cada empresa en PostgreSQL; ocultar elementos en el frontend no es autorización.
- El mapa debe ser configurable y propio de la plataforma, con proveedor cartográfico/geocodificador/ruteador definido antes de producción.

## Cómo probar

Abrir `index.html` en un navegador. No requiere instalación para revisar el prototipo.

## Próximos hitos

1. Definir y crear el proyecto Supabase independiente.
2. Diseñar esquema multi-tenant, políticas RLS, roles y auditoría.
3. Implementar autenticación y onboarding de restaurantes.
4. Conectar pedidos, clientes y repartidores a datos reales.
5. Integrar cartografía, direcciones, navegación y seguimiento GPS.
6. Añadir notificaciones, liquidaciones, historial y reportes.
7. Pruebas de seguridad, flujos y despliegue.
