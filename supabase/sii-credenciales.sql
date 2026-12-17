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
  actualizado_por uuid,
  -- Credencial opcional solo para el PDF de documentos del SII (p. ej. RUT del
  -- representante legal cuando la principal es el RUT de la empresa).
  pdf_rut_usuario text,
  pdf_clave_cif   text,
  pdf_actualizado timestamptz,
  pdf_actualizado_por uuid
);
-- Bases ya creadas: agrega las columnas de la credencial PDF sin tocar la principal.
alter table public.sii_credenciales add column if not exists pdf_rut_usuario text;
alter table public.sii_credenciales add column if not exists pdf_clave_cif text;
alter table public.sii_credenciales add column if not exists pdf_actualizado timestamptz;
alter table public.sii_credenciales add column if not exists pdf_actualizado_por uuid;

alter table public.sii_credenciales enable row level security;
revoke all on public.sii_credenciales from anon, authenticated;
