# ADR 001: Arquitectura de Roles y Gestión de Tickets en Supabase

- **Estado:** Aceptado
- **Contexto:** Infinity Systems necesita separar la vista pública de captación de clientes de los paneles operativos de técnicos y administradores sin mantener un servidor backend separado.
- **Decisión:** Utilizar Next.js junto con Supabase Auth y políticas Row Level Security (RLS) basadas en una tabla `profiles` con columna `role` (`admin`, `technician`).
- **Consecuencias:**
  - Los técnicos solo pueden leer y actualizar tickets donde `assigned_to = auth.uid()`.
  - Los administradores tienen permisos totales de lectura y asignación.
  - La creación de tickets públicos se realiza mediante inserción controlada sin exponer datos internos de otros clientes.