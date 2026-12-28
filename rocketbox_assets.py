"""Download the Rocketbox models, thumbnails and animations from the pinned upstream release.

Command line: python rocketbox_assets.py [level ...] [--from FOLDER_WITH_ZIPS]
"""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import shutil
import threading
from urllib.request import Request, urlopen
from zipfile import ZipFile

ASSETS = Path(__file__).resolve().parent / "assets"
URL = "https://github.com/ch-bas/rocketbox-threejs/releases/download/v0.1.3/rocketbox-threejs-{}.zip"
# level: (sha256, bytes)
ARCHIVES = {
    "thumbs": ("6f49311b7d7f6a270cc1273da32272a84150b85a7786157eab150028190164c5", 438912),
    "animations": ("5d55aadd98c6e9eec288f8513334283c7e5680623bb18357aaa2f377cafebf0f", 1833921),
    "full": ("6a808fec2fdbd1e76c47b6711544c2b03aa721b5b9ea98d99cfa4f8bad275228", 123351564),
    "high": ("707812936135e0b70036a58667c3fcd8da65e4ea9da24c7485f96f7537b7adea", 347374010),
    "mid": ("6b212909b4dc295462f95c3d6dd925f50e13116224373fec84e5a43d35b8ada7", 107382880),
    "low": ("27b5174f8caa4ece7cb84792c77cc24dd15e1c7715557d3e42f34274102c8948", 39796480),
}
CORE = ("thumbs", "animations", "full")  # what the studio needs to open

_locks = {level: threading.Lock() for level in ARCHIVES}
_progress: dict[str, int] = {}
_errors: dict[str, str] = {}
_active: set[str] = set()
_state_lock = threading.Lock()


def ready(level: str) -> bool:
    return (ASSETS / f".{level}.ok").is_file()


def status() -> dict:
    return {
        level: {
            "ready": ready(level),
            "active": level in _active,
            "done": _progress.get(level, 0),
            "total": size,
            "error": _errors.get(level),
        }
        for level, (_, size) in ARCHIVES.items()
    }


def install(level: str, source: Path | None = None) -> None:
    """Fetch, verify and unpack one archive. Does nothing if it is already installed."""
    expected, _ = ARCHIVES[level]
    with _locks[level]:
        if ready(level):
            return
        ASSETS.mkdir(exist_ok=True)
        part = ASSETS / f".{level}.part"
        try:
            digest = hashlib.sha256()
            _progress[level] = 0
            if source:
                stream = open(Path(source) / f"{level}.zip", "rb")
            else:
                stream = urlopen(Request(URL.format(level), headers={"User-Agent": "comfyui-rocketbox"}), timeout=60)
            with stream, part.open("wb") as out:
                while chunk := stream.read(1 << 20):
                    out.write(chunk)
                    digest.update(chunk)
                    _progress[level] += len(chunk)
            if digest.hexdigest() != expected:
                raise ValueError(f"Checksum mismatch for the {level} archive. Try again.")
            with ZipFile(part) as pack:
                for item in pack.infolist():
                    name = Path(item.filename).name  # flat folder, so no path can escape it
                    if name.endswith((".glb", ".webp")):
                        with pack.open(item) as src, (ASSETS / name).open("wb") as dst:
                            shutil.copyfileobj(src, dst)
            (ASSETS / f".{level}.ok").write_text(expected)
        finally:
            part.unlink(missing_ok=True)


def start(levels) -> None:
    """Install archives in the background. Follow them with status()."""

    def work(level):
        try:
            install(level)
        except Exception as error:
            _errors[level] = str(error) or type(error).__name__
            print(f"[Rocketbox] {level} download failed: {error}")
        finally:
            with _state_lock:
                _active.discard(level)

    for level in levels:
        with _state_lock:
            if level not in ARCHIVES or level in _active or ready(level):
                continue
            _active.add(level)
            _errors.pop(level, None)
            _progress[level] = 0
        threading.Thread(target=work, args=(level,), daemon=True).start()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("levels", nargs="*", metavar="level", help=f"{', '.join(ARCHIVES)} (default: {' '.join(CORE)})")
    parser.add_argument("--from", dest="source", type=Path, help="folder that already holds <level>.zip files")
    args = parser.parse_args()
    if unknown := set(args.levels) - set(ARCHIVES):
        parser.error(f"unknown level: {', '.join(sorted(unknown))}")
    for name in args.levels or CORE:
        print(f"{name}: {ARCHIVES[name][1] / 1e6:.0f} MB", flush=True)
        install(name, args.source)
    print("Ready")
