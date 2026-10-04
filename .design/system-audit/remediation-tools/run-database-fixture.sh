set -eu
initdb -D /scratch/db --auth=trust --no-locale >/scratch/init.log
pg_ctl -D /scratch/db -l /scratch/postgres.log -o '-k /scratch -h 127.0.0.1 -p 5432 -c shared_buffers=16MB -c max_connections=8' -w start >/dev/null
trap 'pg_ctl -D /scratch/db -m immediate -w stop >/dev/null 2>&1 || true' EXIT
psql -h /scratch -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f /source/fixture.sql
psql -h /scratch -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f /source/repair.sql
psql -h /scratch -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f /source/assertions.sql
PGAPPNAME=fixture_lock psql -h /scratch -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f /source/concurrent-lock.sql >/scratch/concurrent-lock.log &
lock_pid=$!
ready=0
attempt=0
while test "$attempt" -lt 50; do
  attempt=$((attempt + 1))
  if test "$(psql -h /scratch -U postgres -d postgres -Atqc "SELECT count(*) FROM pg_stat_activity WHERE application_name='fixture_lock' AND wait_event='PgSleep'")" = 1; then ready=1; break; fi
  sleep 0.02
done
test "$ready" = 1
psql -h /scratch -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f /source/concurrent-write.sql
wait "$lock_pid"
psql -h /scratch -U postgres -d postgres -Atqc "SELECT label||': '||ok FROM public.test_results WHERE label LIKE 'concurrent%'"
