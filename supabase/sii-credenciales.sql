-- =====================================================================
-- Partida Doble · Credenciales del SII para el Informe de IVA
-- Ejecutar una vez en Supabase (SQL Editor) sobre el proyecto.
-- La tabla guarda la Clave Tributaria CIFRADA (AES-GCM lo hace la función
-- sii-rcv con el secreto SII_CLAVE_CIFRADO). No tiene políticas RLS:
-- ningún usuario autenticado puede leerla ni escribirla directamente; solo
-- la función sii-rcv con su clave de servicio accede a ella.
-- =====================================================================

create table if not exists public.sii_credenciales (
  empresa_id      text primary key,
  rut_usuario     text not null,
  clave_cif       text not null,
  actualizado     timestamptz not null default now(),
  actualizado_por uuid
);

alter table public.sii_credenciales enable row level security;
revoke all on public.sii_credenciales from anon, authenticated;
