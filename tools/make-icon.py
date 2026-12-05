"""Generate the Loom app icon (PNG + multi-size ICO) without external assets."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
PUBLIC = ROOT / "public"
BUILD.mkdir(exist_ok=True)
PUBLIC.mkdir(exist_ok=True)

S = 2048  # supersampled working canvas
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

# ---- rounded-square background with a warm-to-cool vertical gradient ----
yy, xx = np.mgrid[0:S, 0:S]
t = yy / (S - 1)
top = np.array([27, 22, 15], dtype=np.float64)
bottom = np.array([8, 10, 16], dtype=np.float64)
bg = top[None, None, :] * (1 - t[..., None]) + bottom[None, None, :] * t[..., None]

# warm light from upper-left, violet counter-light lower-right
cx, cy = 0.28 * S, 0.18 * S
warm = np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * (0.48 * S) ** 2)))
bg += warm[..., None] * np.array([91, 62, 30], dtype=np.float64) * 0.42
cx2, cy2 = 0.86 * S, 0.9 * S
violet = np.exp(-(((xx - cx2) ** 2 + (yy - cy2) ** 2) / (2 * (0.55 * S) ** 2)))
bg += violet[..., None] * np.array([40, 32, 72], dtype=np.float64) * 0.3

bg_img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle((72, 72, S - 72, S - 72), radius=360, fill=255)
img.paste(bg_img, (0, 0), mask)

d = ImageDraw.Draw(img)

# border
d.rounded_rectangle((76, 76, S - 76, S - 76), radius=356, outline=(76, 59, 38, 190), width=5)
d.rounded_rectangle((92, 92, S - 92, S - 92), radius=342, outline=(255, 255, 255, 14), width=2)

cx = cy = S // 2
amber = (228, 183, 126, 255)
amber_soft = (217, 168, 108, 170)
amber_dim = (217, 168, 108, 70)
violet = (155, 138, 251, 150)

# ---- glow behind the mark ----
glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse((cx - 580, cy - 580, cx + 580, cy + 580), fill=(217, 168, 108, 34))
gd.ellipse((cx - 360, cy - 360, cx + 360, cy + 360), fill=(217, 168, 108, 48))
glow = glow.filter(ImageFilter.GaussianBlur(120))
img.alpha_composite(glow)
d = ImageDraw.Draw(img)

# ---- diamond loom frame ----
r = 560
points = [(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)]
d.polygon(points, outline=amber, width=12)
r2 = 470
points2 = [(cx, cy - r2), (cx + r2, cy), (cx, cy + r2), (cx - r2, cy)]
d.polygon(points2, outline=(217, 168, 108, 72), width=4)
r3 = 318
points3 = [(cx, cy - r3), (cx + r3, cy), (cx, cy + r3), (cx - r3, cy)]
d.polygon(points3, outline=(217, 168, 108, 55), width=3)

# ---- warp / weft threads ----
for i in range(-6, 7):
    offset = i * 58
    alpha = 58 if i % 2 == 0 else 34
    d.line((cx + offset, cy - 500, cx + offset, cy + 500), fill=(217, 168, 108, alpha), width=2)
for i in range(-5, 6):
    offset = i * 66
    alpha = 46 if i % 2 == 0 else 26
    d.line((cx - 500, cy + offset, cx + 500, cy + offset), fill=(155, 138, 251, alpha), width=2)

# diagonal framing threads hint at a weaving cross
d.line((cx - 330, cy - 330, cx + 330, cy + 330), fill=(217, 168, 108, 35), width=2)
d.line((cx - 330, cy + 330, cx + 330, cy - 330), fill=(217, 168, 108, 35), width=2)

# ---- central woven diamond/spindle ----
inner = 150
d.polygon(
    [(cx, cy - inner), (cx + inner, cy), (cx, cy + inner), (cx - inner, cy)],
    fill=(19, 16, 12, 220),
    outline=(236, 197, 142, 255),
    width=7,
)
d.polygon(
    [(cx, cy - 78), (cx + 78, cy), (cx, cy + 78), (cx - 78, cy)],
    fill=(217, 168, 108, 245),
)
d.polygon(
    [(cx, cy - 40), (cx + 40, cy), (cx, cy + 40), (cx - 40, cy)],
    fill=(27, 20, 11, 255),
)

# small accent nodes at diamond tips
for px, py in [(cx, cy - r), (cx + r, cy), (cx, cy + r), (cx - r, cy)]:
    d.ellipse((px - 11, py - 11, px + 11, py + 11), fill=(236, 197, 142, 255))
    d.ellipse((px - 26, py - 26, px + 26, py + 26), outline=(217, 168, 108, 80), width=2)

# subtle violet thread crossing the lower half
d.arc((cx - 470, cy - 470, cx + 470, cy + 470), 44, 136, fill=(155, 138, 251, 80), width=4)

# crop safe margins and downsample
final = img.resize((512, 512), Image.LANCZOS)
final.save(BUILD / "icon.png", optimize=True)
final.resize((256, 256), Image.LANCZOS).save(PUBLIC / "icon.png", optimize=True)

# multi-resolution ICO
final.save(
    BUILD / "icon.ico",
    format="ICO",
    sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
)
print("wrote", BUILD / "icon.png", BUILD / "icon.ico", PUBLIC / "icon.png")
