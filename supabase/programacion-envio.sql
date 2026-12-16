-- =====================================================================
-- Partida Doble · Envío programado del Informe de IVA (pg_cron + pg_net)
-- Ejecutar una vez en Supabase (SQL Editor) después de crear el secreto
-- CLAVE_CRON en Edge Functions → Secrets con un valor largo y aleatorio.
-- La app guarda la programación en cada empresa (empresa.informeIva.envio);
-- todos los días a las 12:10 UTC (≈ 09:10 hora de Chile) el cron llama a la
-- función enviar-informe-iva con acción "programados", que envía el informe
-- solo a las empresas cuyo día configurado coincide con hoy.
-- =====================================================================

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.unschedule('enviar-informe-iva-diario')
 where exists (select 1 from cron.job where jobname = 'enviar-informe-iva-diario');

select cron.schedule(
  'enviar-informe-iva-diario',
  '10 12 * * *',
  $job$
  select net.http_post(
    url := 'https://byrgnqvglscadcwdiatg.supabase.co/functions/v1/enviar-informe-iva',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-clave-servidor', 'REEMPLAZAR_POR_CLAVE_CRON'),
    body := '{"accion":"programados"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$
);
