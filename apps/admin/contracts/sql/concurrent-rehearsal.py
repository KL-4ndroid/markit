"""Synthetic concurrency tests: only the disposable CI container, never a remote DB."""
import subprocess
import sys
import time

container = sys.argv[1]
if not container.startswith("admin-fixture-"):
    raise SystemExit("Expected disposable fixture container")
def cmd(name):
    return ["docker", "exec", "-i", "-e", "PGAPPNAME=" + name, container,
            "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose",
            "-U", "postgres", "-d", "admin_fixture_db"]
def observe(sql):
    p = subprocess.run(cmd("fixture-observer"), input=sql + "\n", text=True,
                       capture_output=True, timeout=10, check=True)
    return p.stdout.strip()
def until(predicate, label):
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(.1)
    raise AssertionError("Timed out: " + label)
def worker(name):
    return subprocess.Popen(cmd(name), stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
def send(p, sql):
    p.stdin.write(sql + "\n")
    p.stdin.flush()
def finish(p):
    p.stdin.close()
    p.stdin = None
    out, err = p.communicate(timeout=20)
    return p.returncode, out.strip(), err
actor = "00000000-0000-4000-8000-000000000001"
def action(key, digest):
    return ("SELECT admin_fixture.record_fixture_action("
            f"'{actor}','{key}',repeat('{digest}',64));")
def run_case(suffix, second_digest, first_end, expected):
    key = "00000000-0000-4000-8000-0000000000" + suffix
    first_name = "fixture-first-" + suffix
    second_name = "fixture-second-" + suffix
    first, second = None, None
    try:
        first = worker(first_name)
        send(first, "BEGIN; SET LOCAL ROLE fixture_action_worker;")
        send(first, action(key, "a"))
        until(lambda: observe(
            "SELECT count(*) FROM pg_stat_activity "
            f"WHERE application_name='{first_name}' AND state='idle in transaction' "
            "AND query LIKE 'SELECT admin_fixture.record_fixture_action(%';") == "1",
            "first transaction holds uncommitted receipt")
        second = worker(second_name)
        send(second, "BEGIN; SET LOCAL ROLE fixture_action_worker;")
        send(second, action(key, second_digest))
        until(lambda: observe(
            "SELECT count(*) FROM pg_stat_activity s JOIN pg_stat_activity f "
            "ON f.pid=ANY(pg_blocking_pids(s.pid)) "
            f"WHERE s.application_name='{second_name}' AND f.application_name='{first_name}' "
            "AND s.wait_event_type='Lock';") == "1", "second request actually blocked")
        send(first, first_end + ";")
        rc, out, err = finish(first)
        assert rc == 0 and out == "recorded", (rc, out, err)
        if expected != "conflict":
            send(second, "COMMIT;")
        rc, out, err = finish(second)
        if expected == "conflict":
            assert rc != 0 and "22023" in err and "fixture request conflict" in err, (rc,out,err)
        else:
            assert rc == 0 and out == expected, (rc,out,err)
        digest = second_digest if first_end == "ROLLBACK" else "a"
        counts = observe(
            "SELECT (SELECT count(*) FROM admin_fixture.action_receipts "
            f"WHERE request_key='{key}' AND payload_digest=repeat('{digest}',64)),"
            f"(SELECT count(*) FROM admin_fixture.fixture_effects WHERE request_key='{key}'),"
            f"(SELECT count(*) FROM admin_fixture.audit_events WHERE request_key='{key}');")
        assert counts == "1|1|1", counts
        print("PASS concurrent", suffix, expected, flush=True)
    finally:
        for p in (first,second):
            if p is not None and p.poll() is None:
                if p.stdin is not None:
                    p.stdin.close()
                    p.stdin = None
                p.kill()
                p.communicate(timeout=5)
run_case("31","a","COMMIT","replayed")
run_case("32","b","COMMIT","conflict")
run_case("33","b","ROLLBACK","recorded")
print("PASS all 3 observed lock-contention cases")
