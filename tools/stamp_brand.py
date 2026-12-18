"""Stamp the ZrobPostep credit onto the rock logo and banner."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
MARK = ROOT / "assets" / "logo-zrobpostep.png"
SOURCE = ROOT / "assets" / "source"
JOBS = (
    ("logo-rock.jpg", 0.085),
    ("banner-rock.jpg", 0.09),
)


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for name in (
        Path(r"C:\Windows\Fonts\segoeui.ttf"),
        Path(r"C:\Windows\Fonts\arial.ttf"),
        Path(r"C:\Windows\Fonts\calibri.ttf"),
    ):
        if name.exists():
            return ImageFont.truetype(str(name), size)
    return ImageFont.load_default()


def stamp(path: Path, scale: float, mark: Image.Image) -> None:
    base = Image.open(path).convert("RGBA")
    width, height = base.size
    mark_h = max(36, int(height * scale))
    mark_w = int(mark.width * (mark_h / mark.height))
    icon = mark.resize((mark_w, mark_h), Image.Resampling.LANCZOS)

    label = "provided by ZróbPostęp"
    font = load_font(max(16, int(mark_h * 0.42)))
    probe = ImageDraw.Draw(base)
    bbox = probe.textbbox((0, 0), label, font=font)
    text_w, text_h = bbox[2] - bbox[0], bbox[3] - bbox[1]

    pad = max(10, int(mark_h * 0.22))
    gap = max(8, int(mark_h * 0.18))
    plate_w = pad + text_w + gap + mark_w + pad
    plate_h = pad + max(mark_h, text_h) + pad
    margin = max(16, int(min(width, height) * 0.035))
    x = width - plate_w - margin
    y = height - plate_h - margin

    plate = Image.new("RGBA", (plate_w, plate_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(plate)
    draw.rounded_rectangle(
        (0, 0, plate_w - 1, plate_h - 1),
        radius=max(10, plate_h // 5),
        fill=(8, 8, 10, 200),
    )
    text_y = (plate_h - text_h) // 2 - bbox[1]
    draw.text((pad, text_y), label, font=font, fill=(243, 230, 212, 255))
    plate.alpha_composite(icon, (pad + text_w + gap, (plate_h - mark_h) // 2))
    base.alpha_composite(plate, (x, y))
    base.convert("RGB").save(path, quality=92, optimize=True)
    print(f"stamped {path.name} {width}x{height}")


def main() -> None:
    mark = Image.open(MARK).convert("RGBA")
    for name, scale in JOBS:
        source = SOURCE / name
        dest = ROOT / "assets" / "brand" / name
        dest.write_bytes(source.read_bytes())
        stamp(dest, scale, mark)


if __name__ == "__main__":
    main()
