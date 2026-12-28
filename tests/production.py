"""Run the browser tests against the built app and real routes, with stand-ins for ComfyUI's own endpoints.

Needs: npm install, npm run build, python rocketbox_assets.py full thumbs animations high
Set CHROMIUM_PATH to use an installed Chrome instead of Playwright's browser.
"""
import asyncio
import json
import os
from pathlib import Path
import sys

from aiohttp import ClientSession, web
from aiohttp.test_utils import TestServer

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "out"
sys.path.insert(0, str(ROOT))
from rocketbox_app_route import add_app_routes
from rocketbox_nodes import build_character_prompt, generate_guide_and_mask


def comfy_stand_ins(routes):
    @routes.get("/ws")
    async def ws(request):
        socket = web.WebSocketResponse()
        await socket.prepare(request)
        async for _ in socket:
            pass
        return socket

    @routes.get("/view")
    async def view(request):
        return web.FileResponse(OUT / "check.jpg")

    @routes.get("/object_info/{name}")
    async def info(request):
        return web.json_response({})


async def browser(name, url):
    child = await asyncio.create_subprocess_exec(
        "node", f"tests/{name}.mjs", cwd=ROOT, env=dict(os.environ, STUDIO_URL=url)
    )
    if await child.wait():
        raise RuntimeError(f"{name} test failed")
    print(name, "passed", flush=True)


async def main():
    OUT.mkdir(exist_ok=True)
    routes = web.RouteTableDef()
    add_app_routes(routes)
    comfy_stand_ins(routes)
    app = web.Application()
    app.add_routes(routes)
    async with TestServer(app) as server:
        url = str(server.make_url("/rocketbox/app/"))
        await browser("smoke", url)
        state = json.loads((OUT / "node.json").read_text())
        ref = lambda name: {"filename": name, "subfolder": "", "type": "output"}
        settings = {"engine": "Quality", "seed": 1, "prompt": "x", "customPrompt": "", "customOnly": False}
        slim = {k: v for k, v in state.items() if k != "snapshot"}
        async with ClientSession() as http:
            for image, extra in (("a.png", {}), ("a2.png", {"upscaled": True, "original": ref("a.png")})):
                entry = {"image": ref(image), "guide": ref("g.png"), "state": slim, "settings": {**settings, **extra}}
                async with http.post(url + "gallery", json=entry) as res:
                    assert res.status == 201
            async with http.get(url + "assets/.full.ok") as res:
                assert res.status == 404
            async with http.post(url + "setup", json={"levels": ["../x"]}) as res:
                assert res.status == 400
        for name in ("framing", "tablet", "viewer"):
            await browser(name, url)
    for region in ("auto", "face", "eyes", "mouth", "hair", "body"):
        guide, mask = generate_guide_and_mask(state, 512, region)
        assert guide.size == mask.size == (512, 512)
        assert mask.getextrema() == (0, 255), region
    smile = lambda value: build_character_prompt({**state, "morphs": {"AK_44_MouthSmileLeft": value}})
    assert "smile" in smile(0.7) and "smile" not in smile(0)
    print("Production capture, masks and prompts passed")


if __name__ == "__main__":
    asyncio.run(main())
