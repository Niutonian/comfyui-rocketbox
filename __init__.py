"""Rocketbox Studio custom nodes for ComfyUI."""

from .rocketbox_nodes import NODE_CLASS_MAPPINGS, NODE_DISPLAY_NAME_MAPPINGS
from .rocketbox_app_route import register_app_routes

APP_ROUTES = register_app_routes()

WEB_DIRECTORY = "./web"

__all__ = ["NODE_CLASS_MAPPINGS", "NODE_DISPLAY_NAME_MAPPINGS", "WEB_DIRECTORY"]
