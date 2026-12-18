-- =====================================================================
-- Partida Doble · Resumen diario de la cartera (pg_cron + pg_net)
-- Ejecutar una vez en Supabase (SQL Editor) después de desplegar la función
-- resumen-cartera y de tener el job del Informe de IVA (que ya trae CLAVE_CRON).
-- Todos los días a las 11:00 UTC (≈ 08:00 hora de Chile) el cron llama a
-- resumen-cartera con acción "programados", que envía un solo correo al
-- destinatario guardado en config/resumen-cartera si hay algo pendiente.
-- La clave se copia del job 'enviar-informe-iva-diario' existente.
-- =====================================================================

do $$
declare k text; cmd text;
begin
  select command into cmd from cron.job where jobname = 'enviar-informe-iva-diario' limit 1;
  if cmd is null then
    raise exception 'No existe el job enviar-informe-iva-diario; primero programa el Informe de IVA (programacion-envio.sql).';
  end if;
  k := (regexp_match(cmd, '''x-clave-servidor''\s*,\s*''([^'']+)'''))[1];
  if k is null then
    raise exception 'No se encontró la clave x-clave-servidor en el job del Informe de IVA.';
  end if;
  if exists (select 1 from cron.job where jobname = 'resumen-cartera-diario') then
    perform cron.unschedule('resumen-cartera-diario');
  end if;
  perform cron.schedule(
    'resumen-cartera-diario',
    '0 11 * * *',
    format($job$
  select net.http_post(
    url := 'https://byrgnqvglscadcwdiatg.supabase.co/functions/v1/resumen-cartera',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-clave-servidor', %L),
    body := '{"accion":"programados"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$, k)
  );
end $$;

select jobname, schedule, active from cron.job where jobname in ('enviar-informe-iva-diario','resumen-cartera-diario');
