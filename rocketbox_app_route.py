"""Serve the local Rocketbox Studio application and 3D assets on ComfyUI's origin."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import uuid

try:
    from . import rocketbox_assets as store
except ImportError:  # run directly by the tests
    import rocketbox_assets as store

PREFIX = "/rocketbox/app"
DIST = Path(__file__).resolve().parent / "dist"
SETUP = Path(__file__).resolve().parent / "setup.html"


def asset_path(name: str, app_dir: Path = DIST) -> Path | None:
    if name != Path(name).name or "/" in name or "\\" in name or name.startswith("."):
        return None
    for folder in (Path(app_dir) / "assets", store.ASSETS):
        path = folder / name
        if path.is_file() and path.resolve().parent == folder.resolve():
            return path
    return None


def add_app_routes(routes, app_dir: Path = DIST):
    from aiohttp import web

    app_dir = Path(app_dir)
    session_id = uuid.uuid4().hex
    gallery = []

    async def gallery_list(request):
        return web.json_response(
            {"session_id": session_id, "entries": gallery},
            headers={"Cache-Control": "no-store"},
        )

    async def gallery_add(request):
        try:
            data = await request.json()
            if not isinstance(data, dict):
                raise ValueError("Invalid gallery entry")

            entry = {
                "id": uuid.uuid4().hex,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "image": data.get("image"),
                "guide": data.get("guide"),
                "state": data.get("state"),
                "settings": data.get("settings", {}),
            }
            gallery.insert(0, entry)
            return web.json_response(
                {"session_id": session_id, "entry": entry},
                status=201,
                headers={"Cache-Control": "no-store"},
            )
        except Exception as error:
            return web.json_response({"error": str(error)}, status=400)

    async def redirect(request):
        raise web.HTTPFound(PREFIX + "/")

    async def index(request):
        path = app_dir / "index.html"
        if not path.is_file():
            return web.Response(
                status=404,
                text="The dist folder is missing. Reinstall comfyui-rocketbox, or run 'npm install && npm run build' in it.",
            )
        if not all(store.ready(level) for level in store.CORE):
            path = SETUP
        return web.FileResponse(path, headers={"Cache-Control": "no-store"})

    async def asset(request):
        path = asset_path(request.match_info["name"], app_dir)
        if path is None:
            return web.Response(status=404, text="Asset not found")
        return web.FileResponse(path, headers={"Cache-Control": "public, max-age=31536000, immutable"})

    async def setup_status(request):
        return web.json_response(store.status(), headers={"Cache-Control": "no-store"})

    async def setup_start(request):
        try:
            levels = (await request.json())["levels"]
            if not isinstance(levels, list) or not all(level in store.ARCHIVES for level in levels):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return web.json_response({"error": "Unknown download"}, status=400)
        store.start(levels)
        return web.json_response(store.status())

    # Attach routes
    routes.get(PREFIX)(redirect)
    routes.get(PREFIX + "/")(index)
    routes.get(PREFIX + "/assets/{name}")(asset)
    routes.get(PREFIX + "/setup")(setup_status)
    routes.post(PREFIX + "/setup")(setup_start)
    routes.get(PREFIX + "/gallery")(gallery_list)
    routes.post(PREFIX + "/gallery")(gallery_add)


def register_app_routes():
    try:
        from server import PromptServer
    except ImportError:
        return False
    server = getattr(PromptServer, "instance", None)
    if server is None:
        return False
    add_app_routes(server.routes)
    return True
