"""Capture only stable, expected views of the disposable synthetic app."""
from pathlib import Path
import os
import re
import subprocess
import time


device = os.environ["SIMULATOR_UDID"]
temp = Path(os.environ["RUNNER_TEMP"])
app_id = "dev.fixture.markit"
images = temp / "simulator-screens"


def simctl(*args, timeout=90):
    return subprocess.check_output(
        ["xcrun", "simctl", *args], text=True, timeout=timeout
    ).strip()


images.mkdir()
simctl("bootstatus", device, "-b", timeout=240)
simctl("install", device, str(temp / "FullApp/Build/Products/Debug-iphonesimulator/App.app"))
simctl("launch", device, app_id)
data = Path(simctl("get_app_container", device, app_id, "data"))
directory = data / "Documents"
report = directory / "screen-state"
for index, label in enumerate(["login", "today", "markets", "products", "analytics"]):
    end = time.monotonic() + 90
    previous = None
    while time.monotonic() < end:
        time.sleep(0.4)
        if not report.exists():
            continue
        value = report.read_text(encoding="utf-8")
        if not re.fullmatch(r"[0-4]:[a-z_]{1,32}", value):
            raise SystemExit("Invalid simulator response")
        if not value.startswith(f"{index}:"):
            continue
        if previous != value:
            print(label, value, flush=True)
            previous = value
        if ":error_" in value:
            raise SystemExit("Fixture or page failed")
        if value != f"{index}:ready":
            continue
        target = images / f"{index + 1:02}-{label}.png"
        simctl("io", device, "screenshot", "--type=png", str(target))
        if target.stat().st_size < 10000 or report.read_text(encoding="utf-8") != value:
            raise SystemExit("Unstable simulator capture")
        (directory / f"ack-{index}").touch(exist_ok=False)
        break
    else:
        raise SystemExit(f"{label} timed out")
simctl("terminate", device, app_id)
print("PASS 5 simulator views using synthetic data")
