"""Local Windows x64 launcher. Install prerequisites only inside the repository."""

import os
import secrets
import shutil
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[2]
os.chdir(root)
local = root / ".local"
python = local / "venv/Scripts/python.exe"
server = root / "backend"
bin_dir = (
    Path(__file__).parent.resolve()
    / "node_modules/@embedded-postgres/windows-x64/native/bin"
)
cluster = local / "postgres"
secret = local / "db.private.txt"
rebuild = "--rebuild" in sys.argv


def run(*args, cwd=root):
    subprocess.run(args, cwd=cwd, check=True)


def main():
    npm = shutil.which("npm.cmd")
    if not npm:
        sys.exit("Install Node.js 24 and reopen the launcher.")
    if not python.exists():
        run(sys.executable, "-m", "venv", local / "venv")
    if rebuild or not (local / "venv/Lib/site-packages/uvicorn").exists():
        run(python, "-m", "pip", "install", "-r", "backend/requirements.txt")
    if not (bin_dir / "postgres.exe").exists():
        run(npm, "ci", "--ignore-scripts", "--no-audit", cwd=root / "tools/windows")
    if not (root / "frontend/node_modules").exists():
        run(npm, "ci", cwd=root / "frontend")
    if rebuild or not (root / "frontend/dist/index.html").exists():
        run(npm, "run", "build", cwd=root / "frontend")
    if not (cluster / "PG_VERSION").exists():
        if not secret.exists():
            secret.write_text(secrets.token_hex(32), encoding="ascii")
        run(
            bin_dir / "initdb.exe",
            "-D",
            cluster,
            "-U",
            "devstride",
            "-A",
            "scram-sha-256",
            f"--pwfile={secret}",
            "--locale=C",
            "-E",
            "UTF8",
        )
    key = secret.read_text(encoding="ascii").strip()
    origin = "http://127.0.0.1:8080"
    os.environ.update(
        DATABASE_URL=f"postgresql+psycopg://devstride:{key}@127.0.0.1:55438/postgres",
        APP_ORIGIN=origin,
        COOKIE_SECURE="false",
        WEB_DIST=str(root / "frontend/dist"),
        PYTHONPATH=str(server),
    )
    control = [bin_dir / "pg_ctl.exe", "-D", cluster]
    own_cluster = (
        subprocess.run([*control, "status"], stdout=subprocess.DEVNULL).returncode != 0
    )
    if own_cluster:
        run(
            *control,
            "start",
            "-l",
            local / "pg.log",
            "-o",
            "-p 55438 -h 127.0.0.1 -N 60 -B 4096",
            "-w",
        )
    worker = None
    try:
        run(python, "-m", "alembic", "upgrade", "head", cwd=server)
        worker = subprocess.Popen([python, "-m", "app.worker"], cwd=server)
        print("Open", origin, "after startup. Press Ctrl+C here to stop.", flush=True)
        run(
            python,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            "8080",
            "--no-access-log",
            cwd=server,
        )
    except KeyboardInterrupt:
        pass
    finally:
        if worker and worker.poll() is None:
            worker.terminate()
            worker.wait()
        if own_cluster:
            run(*control, "stop", "-m", "fast", "-w")


if __name__ == "__main__":
    main()
