"""Rocketbox Studio ComfyUI custom node.
Provides interactive 3D Rocketbox avatar sculpting, posing, and geometry guide rendering for ComfyUI.
Supports all 115 Rocketbox avatars.
"""

from __future__ import annotations

import base64
from copy import deepcopy
from io import BytesIO
import json
from pathlib import Path
from typing import Any, Dict, Tuple

try:
    import numpy as np
except ImportError:
    np = None

try:
    from PIL import Image, ImageDraw, ImageFilter, ImageChops, ImageOps
except ImportError:
    Image = None
    ImageDraw = None
    ImageFilter = None


def _image_tensor(image: Any):
    try:
        import torch
        data = np.asarray(image.convert("RGB"), dtype=np.float32) / 255.0
        return torch.from_numpy(data).unsqueeze(0)
    except Exception:
        if np is not None and image is not None:
            data = np.asarray(image.convert("RGB"), dtype=np.float32) / 255.0
            return np.expand_dims(data, axis=0)
        return image


def _mask_tensor(image: Any):
    try:
        import torch
        data = np.asarray(image.convert("L"), dtype=np.float32) / 255.0
        return torch.from_numpy(data).unsqueeze(0)
    except Exception:
        if np is not None and image is not None:
            data = np.asarray(image.convert("L"), dtype=np.float32) / 255.0
            return np.expand_dims(data, axis=0)
        return image


def _pil_image(tensor: Any):
    if Image is None:
        return tensor
    if hasattr(tensor, "detach"):
        data = tensor[0].detach().cpu().numpy()
    elif isinstance(tensor, (list, tuple)) or (np is not None and isinstance(tensor, np.ndarray)):
        data = tensor[0]
    else:
        return tensor
    if np is not None:
        return Image.fromarray(np.clip(data[..., :3] * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGB")
    return tensor


DEFAULT_ROCKETBOX_STATE: Dict[str, Any] = {
    "schema": "rocketbox.v1",
    "avatarId": "Female_Adult_01",
    "lod": "mid",
    "gender": "female",
    "age": "adult",
    "morphs": {},
    "proportions": {
        "height": 1.0,
        "build": 1.0,
        "shoulders": 1.0,
        "chestWidth": 1.0,
        "chestDepth": 1.0,
        "waistWidth": 1.0,
        "hipsWidth": 1.0,
        "armThickness": 1.0,
        "armLength": 1.0,
        "legThickness": 1.0,
        "legLength": 1.0,
        "neckScale": 1.0,
        "headScale": 1.0,
    },
    "appearance": {
        "mode": "clay",
        "clayColor": "#c87a55",
        "clayRoughness": 0.8,
        "skinTint": "#ffffff",
        "roughness": 1.0,
    },
    "lighting": {
        "preset": "studio",
        "rotation": 0,
        "shadows": True,
    },
    "framing": {
        "mode": "face",
        "angle": "front",
    },
}


def build_character_prompt(state: Dict[str, Any], edit_intent: str = "") -> str:
    """Builds a rich descriptive prompt from the Rocketbox avatar state."""
    avatar_id = state.get("avatarId", "Female_Adult_01")
    parts = avatar_id.replace("_", " ").split()
    gender = "woman" if "Female" in parts else "man" if "Male" in parts else "person"
    if "Child" in parts:
        gender = "girl" if gender == "woman" else "boy"

    profession = None
    if len(parts) > 2 and parts[0] not in ("Female", "Male"):
        profession = parts[0].lower()

    framing = state.get("framing", {}).get("mode", "face")
    composition = {
        "crop": "photograph matching the exact visible crop, scale and position of the supplied guide",
        "body": "full-body photograph from head to toe, entire figure including feet and footwear in frame",
        "bust": "upper-body photograph showing the head, shoulders, neckline and upper torso",
        "face": "close-up facial photograph preserving the original face crop",
    }
    desc_parts = [composition.get(framing, composition["face"]), f"of a {gender}",
                  "preserve the exact camera angle, pose, body proportions, clothing and expression of the guide"]
    if profession:
        desc_parts.append(f"in {profession} uniform")

    # Emotion from sliders that are visibly raised, not merely touched
    morphs = state.get("morphs", {})

    def raised(*prefixes):
        return any(key.startswith(prefixes) and value >= 0.25 for key, value in morphs.items())

    if raised("AK_44_MouthSmile", "AK_45_MouthSmile"):
        desc_parts.append("with a warm happy smile")
    elif raised("AK_30_MouthFrown", "AK_31_MouthFrown"):
        desc_parts.append("with a sad melancholic expression")
    elif raised("AK_01_BrowDown", "AK_02_BrowDown"):
        desc_parts.append("with an intense serious expression")
    elif raised("AK_21_EyeWide", "AK_22_EyeWide"):
        desc_parts.append("with a surprised look")

    desc_parts.append("realistic human skin, natural hair and fabric textures, photographic lighting")
    light_preset = state.get("lighting", {}).get("preset", "studio")
    desc_parts.append(f"{light_preset} lighting, 8k uhd, cinematic lighting, sharp focus")

    if edit_intent.strip():
        desc_parts.append(edit_intent.strip())

    return ", ".join(desc_parts)


def generate_guide_and_mask(
    state: Dict[str, Any],
    size: int = 512,
    edit_region: str = "auto",
) -> Tuple[Any, Any]:
    """Use the actual WebGL silhouette, preserving older opaque snapshots."""
    if Image is None:
        raise RuntimeError("Rocketbox Studio requires Pillow")
    data = state.get("snapshot", "")
    if not data or not data.startswith("data:image/"):
        raise ValueError("Open Rocketbox Studio and press Apply to render your avatar first.")
    image = Image.open(BytesIO(base64.b64decode(data.split(",", 1)[1]))).convert("RGBA")
    scale = size / max(image.size)
    image = image.resize(tuple(max(1, round(d * scale)) for d in image.size), Image.Resampling.LANCZOS)
    offset = ((size - image.width) // 2, (size - image.height) // 2)
    guide = Image.new("RGB", (size, size), (20, 24, 32))
    guide.paste(image, offset, image.getchannel("A"))
    mask = Image.new("L", (size, size))
    alpha = image.getchannel("A")
    if alpha.getextrema()[0] == 255:
        rgb = image.convert("RGB")
        difference = ImageChops.difference(rgb, Image.new("RGB", image.size, rgb.getpixel((0, 0))))
        alpha = difference.convert("L").point(lambda x: 255 if x > 8 else 0)
    mask.paste(alpha, offset)
    # Approximate regions relative to the projected head, including zoom and pan.
    regions = {"face": (-0.85, -1, 0.85, 1), "eyes": (-0.8, -0.32, 0.8, 0.12),
               "mouth": (-0.52, 0.2, 0.52, 0.72), "hair": (-1.25, -1.6, 1.25, -0.35),
               "body": (-1.2, -1.5, 1.2, 1)}
    if edit_region in regions:
        x, y, radius = state.get("face", (0.5, 0.42, 0.26))
        left, top, right, bottom = regions[edit_region]
        region = Image.new("L", guide.size, 0)
        ImageDraw.Draw(region).ellipse(((x + left * radius) * size, (y + top * radius) * size,
                                        (x + right * radius) * size, (y + bottom * radius) * size), fill=255)
        if edit_region == "body":
            region = ImageChops.invert(region)
        mask = ImageChops.darker(mask, region)
    if ImageFilter is not None:
        return guide, mask.filter(ImageFilter.GaussianBlur(2))
    return guide, mask


class RocketboxStudio:
    """Rocketbox Studio ComfyUI custom node:
    Provides interactive 3D Rocketbox avatar sculpting, posing, and geometry guide rendering for ComfyUI.
    Supports all 115 Rocketbox avatars.
    """

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "state_json": ("STRING", {"default": "", "multiline": True}),
                "edit_intent": ("STRING", {"default": "", "multiline": True}),
                "edit_region": (["auto", "all", "face", "eyes", "mouth", "hair", "body"],),
                "view": (["front", "three_quarter", "profile", "back", "custom"], {"tooltip": "Information only. Apply fills this in. Change the angle in Open Studio."}),
                "size": ("INT", {"default": 512, "min": 128, "max": 2048, "step": 32}),
            },
            "optional": {
                "base_state": ("ROCKETBOX_STATE",),
                "source_image": ("IMAGE",),
                "source_alignment": (["auto", "manual"], {"default": "auto", "tooltip": "auto keeps the guide centered. manual moves it with the source_ values below."}),
                "source_center_x": ("FLOAT", {"default": 0.5, "min": 0.0, "max": 1.0, "step": 0.01}),
                "source_center_y": ("FLOAT", {"default": 0.5, "min": 0.0, "max": 1.0, "step": 0.01}),
                "source_scale": ("FLOAT", {"default": 1.0, "min": 0.05, "max": 4.0, "step": 0.01}),
                "source_rotation": ("FLOAT", {"default": 0.0, "min": -90.0, "max": 90.0, "step": 1.0}),
            },
        }

    RETURN_TYPES = (
        "ROCKETBOX_STATE",
        "ROCKETBOX_EDIT_PACKET",
        "IMAGE",
        "MASK",
        "IMAGE",
        "STRING",
        "STRING",
        "STRING",
        "IMAGE",
    )
    RETURN_NAMES = (
        "draft_state",
        "edit_packet",
        "geometry_guide",
        "edit_mask",
        "source_reference",
        "edit_prompt",
        "negative_prompt",
        "state_json",
        "alignment_preview",
    )
    FUNCTION = "run"
    CATEGORY = "Rocketbox"

    def run(
        self,
        state_json: str = "",
        edit_intent: str = "",
        edit_region: str = "auto",
        view: str = "front",
        size: int = 512,
        base_state: Any = None,
        source_image: Any = None,
        source_alignment: str = "auto",
        source_center_x: float = 0.5,
        source_center_y: float = 0.5,
        source_scale: float = 1.0,
        source_rotation: float = 0.0,
    ):
        # 1. Parse draft state
        if state_json.strip():
            try:
                draft = json.loads(state_json)
            except Exception:
                draft = deepcopy(DEFAULT_ROCKETBOX_STATE)
        elif base_state is not None and isinstance(base_state, dict):
            draft = deepcopy(base_state)
        else:
            draft = deepcopy(DEFAULT_ROCKETBOX_STATE)

        # 2. Render guide and mask
        size = max(128, min(2048, int(size)))
        guide_img, mask_img = generate_guide_and_mask(draft, size=size, edit_region=edit_region)

        if source_alignment == "manual":
            side = max(1, round(size * source_scale))
            pos = (round(size * source_center_x - side / 2), round(size * source_center_y - side / 2))
            def place(image, fill):
                canvas = Image.new(image.mode, (size, size), fill)
                transformed = image.resize((side, side), Image.Resampling.LANCZOS)
                transformed = transformed.rotate(source_rotation, Image.Resampling.BICUBIC, fillcolor=fill)
                canvas.paste(transformed, pos)
                return canvas
            guide_img = place(guide_img, (20, 24, 32))
            mask_img = place(mask_img, 0)

        # 3. Handle source image if connected
        has_source = source_image is not None
        if has_source and guide_img is not None and Image is not None:
            source_pil = _pil_image(source_image)
            if source_pil.size != (size, size):
                source_pil = ImageOps.pad(source_pil, (size, size), Image.Resampling.LANCZOS, color=(20, 24, 32))
            preview_img = Image.blend(source_pil, guide_img, 0.45)
        else:
            preview_img = guide_img

        guide_tensor = _image_tensor(guide_img)
        mask_tensor = _mask_tensor(mask_img)
        preview_tensor = _image_tensor(preview_img)
        source_ref_tensor = source_image if has_source else guide_tensor

        # 4. Formulate prompts and packet
        prompt = build_character_prompt(draft, edit_intent)
        negative_prompt = "deformed, distorted, disfigured, bad anatomy, bad eyes, extra limbs, low quality, noisy, blurry"

        canonical_state_str = json.dumps(draft, indent=2)
        edit_packet = {
            "schema": "rocketbox.v1",
            "avatarId": draft.get("avatarId"),
            "prompt": prompt,
            "negative_prompt": negative_prompt,
            "region": edit_region,
            "view": view,
            "has_source": has_source,
        }

        return (
            draft,
            edit_packet,
            guide_tensor,
            mask_tensor,
            source_ref_tensor,
            prompt,
            negative_prompt,
            canonical_state_str,
            preview_tensor,
        )


NODE_CLASS_MAPPINGS = {
    "RocketboxStudio": RocketboxStudio,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "RocketboxStudio": "Rocketbox Studio",
}
