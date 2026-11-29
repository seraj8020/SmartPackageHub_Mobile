"""Compose housing + hubroom into auth-housing-hero.jpg (soft horizontal blend)."""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ASSETS = Path(r"C:\Users\DELL\.cursor\projects\d-Sph\assets")
MOBILE_ASSETS = Path(__file__).resolve().parents[1] / "assets"
UI_AUTH = Path(__file__).resolve().parents[2] / "SmartPackageHub_UI" / "public" / "auth"

BUILDINGS = ASSETS / "auth-buildings-only.jpg"
HUBROOM = ASSETS / "auth-hubroom-only.jpg"
OUTS = [
    MOBILE_ASSETS / "auth-housing-hero.jpg",
    UI_AUTH / "auth-housing-hero.jpg",
    ASSETS / "auth-housing-hero.jpg",
]

W, H = 1600, 900


def fit_cover(im: Image.Image, tw: int, th: int, focus_x: float = 0.5) -> Image.Image:
    scale = max(tw / im.width, th / im.height)
    nw, nh = max(1, int(im.width * scale)), max(1, int(im.height * scale))
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    focus_x = min(1.0, max(0.0, focus_x))
    left = int(focus_x * (nw - tw))
    left = min(max(0, left), max(0, nw - tw))
    top = (nh - th) // 2
    return im.crop((left, top, left + tw, top + th))


def main() -> None:
    # Hub-dominant: society as a thin left accent (~18%), hub fills ~80%+.
    mask = Image.new("L", (W, H), 0)
    draw = ImageDraw.Draw(mask)
    fade_start = int(W * 0.10)
    fade_end = int(W * 0.26)
    for x in range(W):
        if x <= fade_start:
            alpha = 0
        elif x >= fade_end:
            alpha = 255
        else:
            alpha = int(255 * (x - fade_start) / (fade_end - fade_start))
        draw.line([(x, 0), (x, H - 1)], fill=alpha)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=20))

    # Bias hub crop toward the worker / aisle (slightly right of center)
    hub = fit_cover(Image.open(HUBROOM).convert("RGB"), W, H, focus_x=0.58)
    buildings = fit_cover(Image.open(BUILDINGS).convert("RGB"), W, H, focus_x=0.35)

    merged = Image.composite(hub, buildings, mask)

    for path in OUTS:
        path.parent.mkdir(parents=True, exist_ok=True)
        merged.save(path, "JPEG", quality=92, optimize=True)
        print(f"wrote {path} ({path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
