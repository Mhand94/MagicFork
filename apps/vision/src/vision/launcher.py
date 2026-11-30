"""Lance plusieurs caméras en parallèle (un processus par caméra).

Usage : uv run python -m vision.launcher config/cameras.demo.json

Le fichier liste, pour chaque caméra, les arguments de `python -m vision`.
Les journaux sont préfixés par le nom de la caméra ; Ctrl+C arrête tout proprement.
Les cœurs du processeur sont répartis équitablement entre les caméras.
"""

from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import threading
from pathlib import Path

from pydantic import BaseModel, Field


class CameraProcess(BaseModel):
    name: str = Field(min_length=1)
    args: list[str]


class LauncherConfig(BaseModel):
    cameras: list[CameraProcess] = Field(min_length=1)


def _forward(name: str, stream: object) -> None:
    for line in iter(stream.readline, ""):  # type: ignore[attr-defined]
        sys.stdout.write(f"[{name}] {line}")
        sys.stdout.flush()


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1:
        print("Usage : python -m vision.launcher <fichier.json>", file=sys.stderr)
        return 2
    config = LauncherConfig.model_validate(json.loads(Path(args[0]).read_text(encoding="utf-8")))

    # La moitié des cœurs pour l’IA, le reste pour le tableau de bord, la base et le navigateur.
    threads_per_camera = str(max(1, (os.cpu_count() or 2) // (2 * len(config.cameras))))
    env = {
        **os.environ,
        "PYTHONIOENCODING": "utf-8",
        "OMP_NUM_THREADS": threads_per_camera,
        "MKL_NUM_THREADS": threads_per_camera,
    }

    processes: list[tuple[str, subprocess.Popen[str]]] = []
    for camera in config.cameras:
        process = subprocess.Popen(
            [sys.executable, "-m", "vision", *camera.args],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
        threading.Thread(target=_forward, args=(camera.name, process.stdout), daemon=True).start()
        processes.append((camera.name, process))
        print(f"▶ {camera.name} démarrée (processus {process.pid}, {threads_per_camera} cœur(s))", flush=True)

    def stop_all(*_: object) -> None:
        for _, process in processes:
            if process.poll() is None:
                process.terminate()

    signal.signal(signal.SIGINT, stop_all)
    signal.signal(signal.SIGTERM, stop_all)

    exit_code = 0
    try:
        for name, process in processes:
            code = process.wait()
            if code not in (0, None) and exit_code == 0:
                exit_code = code
                print(f"■ {name} s'est arrêtée (code {code}) : arrêt des autres caméras", flush=True)
                stop_all()
    except KeyboardInterrupt:
        stop_all()
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
