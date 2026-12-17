-- AVAREN Oura: increase opt-in background sync to hourly.
-- Only change the cadence of the existing authenticated, bounded worker.
-- The 50-minute per-account minimum interval prevents redundant calls.
select cron.alter_job(
  job_id => (select jobid from cron.job where jobname='avaren-oura-background-sync'),
  schedule => '0 * * * *'
);
