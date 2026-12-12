"""Generate extension icons without external assets."""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "assets" / "icons"
SIZE = 1024


def font(size: int) -> ImageFont.FreeTypeFont:
    candidates = [
        r"C:\Windows\Fonts\arialbd.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf",
        r"C:\Windows\Fonts\DejaVuSans-Bold.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded dark tile with a subtle vertical gradient.
    tile = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    td = ImageDraw.Draw(tile)
    for y in range(SIZE):
        t = y / SIZE
        r = int(10 + 10 * t)
        g = int(14 + 12 * t)
        b = int(20 + 16 * t)
        td.line([(0, y), (SIZE, y)], fill=(r, g, b, 255))
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, SIZE, SIZE], radius=220, fill=255)
    img.alpha_composite(Image.composite(tile, Image.new("RGBA", (SIZE, SIZE)), mask))
    draw = ImageDraw.Draw(img)

    # Shield.
    shield = [(512, 120), (820, 260), (820, 540), (512, 900), (204, 540), (204, 260)]
    draw.polygon(shield, fill=(255, 92, 53, 255))
    inner = [(512, 190), (754, 302), (754, 520), (512, 810), (270, 520), (270, 302)]
    draw.polygon(inner, fill=(15, 20, 28, 255))

    # AI monogram.
    f = font(250)
    text = "AI"
    box = draw.textbbox((0, 0), text, font=f)
    tw, th = box[2] - box[0], box[3] - box[1]
    draw.text((512 - tw / 2, 310 - th / 2), text, font=f, fill=(255, 255, 255, 240))

    # Blocking slash with an orange rim.
    draw.line([(280, 760), (744, 260)], fill=(255, 92, 53, 255), width=86)
    draw.line([(280, 760), (744, 260)], fill=(15, 20, 28, 255), width=56)

    # Small green status dot.
    draw.ellipse([(650, 690), (790, 830)], fill=(34, 197, 94, 255))
    draw.ellipse([(680, 720), (760, 800)], fill=(15, 20, 28, 255))

    for size in (16, 32, 48, 128):
        resized = img.resize((size, size), Image.LANCZOS)
        path = OUT / f"icon{size}.png"
        resized.save(path, optimize=True)
        print(path, path.stat().st_size)

    # A larger asset for docs/landing.
    img.resize((512, 512), Image.LANCZOS).save(OUT / "logo512.png", optimize=True)
    print(OUT / "logo512.png")


if __name__ == "__main__":
    main()
