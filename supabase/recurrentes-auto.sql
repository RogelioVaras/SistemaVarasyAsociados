-- =====================================================================
-- Partida Doble · Propuestas de asientos recurrentes y depreciación (pg_cron + pg_net)
-- Ejecutar una vez en Supabase (SQL Editor). La clave se copia del job
-- 'enviar-informe-iva-diario' existente. Cada mañana se arman propuestas en
-- empresas/{id}/recurrentes/{AAAA-MM} que la app muestra "por confirmar".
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
  if exists (select 1 from cron.job where jobname = 'recurrentes-auto-diario') then
    perform cron.unschedule('recurrentes-auto-diario');
  end if;
  perform cron.schedule(
    'recurrentes-auto-diario',
    '0 9 * * *',
    format($job$
  select net.http_post(
    url := 'https://byrgnqvglscadcwdiatg.supabase.co/functions/v1/recurrentes-auto',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-clave-servidor', %L),
    body := '{"accion":"programados"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$, k)
  );
end $$;

select jobname, schedule, active from cron.job where jobname in ('enviar-informe-iva-diario','resumen-cartera-diario','sii-auto-diario','liquidaciones-programadas-diario','recurrentes-auto-diario');
