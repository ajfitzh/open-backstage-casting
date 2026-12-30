#!/usr/bin/env python3
"""Generate QA show-history posters. Artwork only: gradients, masks, titles. No people."""

from __future__ import annotations

import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(__file__), "..", "public", "qa", "show-history")

POSTERS = [
    ("paper-lantern.png", "The Paper Lantern", "Fall 2014", (88, 28, 48), (232, 168, 74)),
    ("paper-lantern-stage.png", "Paper Lantern", "Stage wash", (48, 22, 36), (196, 92, 64)),
    ("harbor-lights.png", "Harbor Lights", "Spring 2017", (12, 42, 78), (86, 168, 196)),
    ("harbor-lights-stage.png", "Harbor Lights", "Empty pier", (8, 28, 52), (64, 132, 168)),
    ("clockwork-garden.png", "The Clockwork Garden", "Fall 2019", (28, 64, 42), (168, 196, 92)),
    ("clockwork-garden-stage.png", "Clockwork Garden", "Garden gears", (18, 42, 32), (120, 156, 78)),
    ("midwinter-carols.png", "Midwinter Carols", "Winter 2021", (22, 32, 72), (186, 206, 232)),
    ("midwinter-carols-stage.png", "Midwinter Carols", "Winter backdrop", (14, 22, 48), (148, 176, 214)),
    ("painted-door.png", "The Painted Door", "Spring 2023", (92, 36, 28), (232, 164, 88)),
    ("painted-door-stage.png", "Painted Door", "Doorway set", (64, 28, 24), (196, 112, 72)),
    ("starlight-revue.png", "Starlight Revue", "Fall 2024", (28, 18, 64), (232, 196, 92)),
    ("starlight-revue-stage.png", "Starlight Revue", "Star drop", (16, 12, 42), (196, 164, 78)),
]


def font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def lerp(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))  # type: ignore[return-value]


def draw_mask(draw: ImageDraw.ImageDraw, cx: int, cy: int, scale: float, fill: tuple[int, int, int]) -> None:
    w, h = int(70 * scale), int(88 * scale)
    box = [cx - w, cy - h, cx + w, cy + h]
    draw.ellipse(box, fill=fill)
    eye = int(12 * scale)
    draw.ellipse([cx - int(28 * scale) - eye, cy - int(18 * scale) - eye, cx - int(28 * scale) + eye, cy - int(18 * scale) + eye], fill=(20, 16, 18))
    draw.ellipse([cx + int(28 * scale) - eye, cy - int(18 * scale) - eye, cx + int(28 * scale) + eye, cy - int(18 * scale) + eye], fill=(20, 16, 18))
    draw.arc(
        [cx - int(32 * scale), cy + int(4 * scale), cx + int(32 * scale), cy + int(42 * scale)],
        start=20,
        end=160,
        fill=(20, 16, 18),
        width=max(3, int(5 * scale)),
    )


def make_poster(path: str, title: str, subtitle: str, top: tuple[int, int, int], bottom: tuple[int, int, int], stage: bool) -> None:
    width, height = (1200, 800) if stage else (800, 1200)
    image = Image.new("RGB", (width, height), top)
    pixels = image.load()
    for y in range(height):
        color = lerp(top, bottom, y / max(1, height - 1))
        for x in range(width):
            pixels[x, y] = color
    draw = ImageDraw.Draw(image)
    if stage:
        draw.rectangle([80, 80, width - 80, height - 80], outline=(255, 244, 220), width=8)
        draw.polygon([(80, height - 80), (width // 2, 180), (width - 80, height - 80)], outline=(255, 244, 220))
        draw_mask(draw, width // 2 - 140, height // 2, 1.3, (255, 236, 196))
        draw_mask(draw, width // 2 + 140, height // 2, 1.3, (255, 220, 170))
    else:
        draw.rounded_rectangle([36, 36, width - 36, height - 36], radius=28, outline=(255, 244, 220), width=6)
        draw_mask(draw, width // 2 - 110, 430, 1.5, (255, 236, 196))
        draw_mask(draw, width // 2 + 110, 430, 1.5, (255, 220, 170))
        draw.rectangle([120, 980, width - 120, 988], fill=(255, 244, 220))

    title_font = font(54 if not stage else 48)
    sub_font = font(32 if not stage else 28)
    title_box = draw.textbbox((0, 0), title, font=title_font)
    title_w = title_box[2] - title_box[0]
    title_y = 140 if not stage else 120
    draw.text(((width - title_w) / 2, title_y), title, font=title_font, fill=(255, 248, 236))
    sub_box = draw.textbbox((0, 0), subtitle, font=sub_font)
    sub_w = sub_box[2] - sub_box[0]
    draw.text(((width - sub_w) / 2, title_y + 78), subtitle, font=sub_font, fill=(255, 236, 210))
    image.save(path, format="PNG", optimize=True)


def main() -> None:
    os.makedirs(ROOT, exist_ok=True)
    for file_name, title, subtitle, top, bottom in POSTERS:
        make_poster(
            os.path.join(ROOT, file_name),
            title,
            subtitle,
            top,
            bottom,
            stage=file_name.endswith("-stage.png"),
        )
    print(f"Wrote {len(POSTERS)} QA show-history posters to {ROOT}")


if __name__ == "__main__":
    main()
