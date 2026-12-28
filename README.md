# ComfyUI Rocketbox

![Choosing a character in Rocketbox Studio, then comparing 3D guides with the generated photos](docs/demo.gif)

**Custom prompts work too.** Every photo below uses the same prompt: `green goblin, scaly skin, snake eyes, grey tech uniform`

![Typing a custom prompt, then comparing 3D characters with the goblin photos it produced](docs/custom-prompt.gif)

Pose, sculpt and light 115 [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatars inside ComfyUI, then send the result to any image workflow as a guide, a mask and a prompt.

- **Characters:** 115 adults, children and professions, each with its own outfit
- **Face:** identity sliders, 52 ARKit shapes, 15 visemes and one-click expressions
- **Body and pose:** proportions, pose presets, 25 animation clips and manual joints
- **Look:** skin, clay, wireframe or normals, with lighting presets and backgrounds
- **Photos:** generate from the studio itself, then compare the guide with the result

## Install

```bash
cd ComfyUI/custom_nodes
git clone https://github.com/Niutonian/comfyui-rocketbox
```

Restart ComfyUI and reload the page. There are no extra Python packages and nothing to build.

The first time you open the studio it asks to download the characters (about 126 MB). High, Mid and Low models download only if you choose them: 347, 107 and 40 MB. Files come from the [rocketbox-threejs v0.1.3 release](https://github.com/ch-bas/rocketbox-threejs/releases/tag/v0.1.3), are checked against fixed checksums, and are kept in `assets/`.

To download from a terminal instead, use ComfyUI's Python:

```bash
python rocketbox_assets.py                      # what the studio needs
python rocketbox_assets.py high mid low         # the other detail levels
```

## Use the node

1. Add **Rocketbox Studio** (category `Rocketbox`).
2. Click **Open Studio**, set up the character and camera, then click **Apply**.
3. Connect the outputs and run. Click Apply again whenever you change the character.

| Output | What it is |
| --- | --- |
| `geometry_guide` | The rendered avatar, square, at `size` |
| `edit_mask` | Soft mask of the character, or of `edit_region` |
| `source_reference` | Your `source_image`, or the guide if none is connected |
| `edit_prompt`, `negative_prompt` | Prompts built from the character and your `edit_intent` |
| `alignment_preview` | The guide laid over your source image |
| `draft_state`, `state_json`, `edit_packet` | The character's settings, for reuse |

The face, eyes, mouth and hair regions are approximate. `view` only reports the angle chosen in the studio. `source_alignment` does not detect faces: `auto` keeps the guide centered and `manual` uses the `source_` values.

## Use the app

**Open Rocketbox App** on the node, or `/rocketbox/app/` on your ComfyUI address, opens the studio full screen. **Create photo** runs Fast, Quality, Creative or Flux, using the models listed below. Creative makes the Quality photo first, then lets Krea 2 apply the changes you describe. Photos are saved to `ComfyUI/output/Rocketbox`. The session gallery is cleared when ComfyUI restarts.

## Workflows and models

The studio and `rocketbox_basic_workflow.json` need no AI models. The rest need the files below. File names must match, or be reselected in the loaders. If ComfyUI reports missing nodes, update ComfyUI and then try **Install Missing Custom Nodes** in ComfyUI Manager.

| Workflow | Main model | Other files | Where to look |
| --- | --- | --- | --- |
| `Rocketbox_01_Fast` | `fibo2_edit_turbo_int8_convrot` | `qwen3vl_4b_bf16`, `flux2-vae` | [Comfy-Org/Fibo-2.0](https://huggingface.co/Comfy-Org/Fibo-2.0) |
| `Rocketbox_02_Quality` | `minimax_h3_image_pruned_int8_convrot` | `qwen3vl_32b_minimax_h3_nvfp4_awq`, `minimax_h3_image_vae_fp16` | [ComfyUI guide](https://docs.comfy.org/tutorials/image/minimax/minimax-h3-image), [Comfy-Org/MiniMax-H3](https://huggingface.co/Comfy-Org/MiniMax-H3) |
| `Rocketbox_04_Flux` | `flux3_image_klein_base_int8_convrot` | `qwen3vl_4b_int8_convrot`, `flux2-vae` | [Model page](https://comfy.org/hub/models/local/flux3-image-klein-base-int8-convrot/) (accept the license first) |
| `Rocketbox_05_Upscale` | `kandinsky_imagesr_2.0` | `flux1-vae` | Nodes: [ComfyUI-KSR-Unofficial](https://github.com/the-aSak/ComfyUI-KSR-Unofficial) |
| `Rocketbox_06_Photo_and_Upscale` | The Fast and Upscale models | Same as 01 and 05 | Same as 01 and 05 |
| `Rocketbox_07_MiniMax_then_Krea2` | The Quality model, then `krea2_turbo_fp8_scaled` | Same as 02, plus `krea2_identity_edit_v2_r64` (LoRA), `qwen3vl_4b_fp8_scaled`, `qwen_image_vae` | Same as 02. Nodes: [comfyui-krea2edit](https://github.com/lbouaraba/comfyui-krea2edit) |

Start with `Rocketbox_06_Photo_and_Upscale`: one run makes the photo, upscales it 2× and shows it beside the 3D guide.
`Rocketbox_07_MiniMax_then_Krea2` makes the photo with MiniMax H3, then lets Krea 2 change the outfit or scene while keeping the same person.

`Rocketbox_02_Quality` also uses the `LayerUtility: PurgeVRAM V2` node. The app's Quality mode does not.

## Development

Needs Node 22.18 or newer.

```bash
npm install
npm run assets       # models for the dev server
npm run dev          # http://localhost:5174
npm run build        # writes dist/, which is committed
npm test
npm run test:browser # needs the high models too, and Python with aiohttp and Pillow
```

## Credits

Avatars and animations are from the Microsoft Rocketbox library (MIT, © 2020 Microsoft). The converted models, the loader in `src/lib` and the avatar catalog come from [rocketbox-threejs](https://github.com/ch-bas/rocketbox-threejs) by bassem chagra (MIT). See [CREDITS.md](CREDITS.md), [LICENSE](LICENSE) and [LICENSE-ROCKETBOX.md](LICENSE-ROCKETBOX.md). This project is not affiliated with Microsoft.
