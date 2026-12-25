# -*- coding: utf-8 -*-
"""从用户提供的参考图裁切并精修 Q 版角色头像、昼夜村庄场景与 Tab 图标。"""
import os, math
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = r"C:\Users\lenovo\Downloads\英语闯关游戏规划（狼人杀趣味结合）.png"
AV = os.path.join(ROOT, "assets", "avatars")
IMG = os.path.join(ROOT, "assets", "img")
ICO = os.path.join(ROOT, "assets", "icons")
for d in (AV, IMG, ICO):
    os.makedirs(d, exist_ok=True)

src = Image.open(REF).convert("RGB")
CREAM = (245, 241, 232)


def rounded_avatar(crop, out, size=512, tint=None, shield=False, potion=False, hair_purple=False):
    im = crop.convert("RGB")
    if hair_purple:
        # 将头发区域的棕色柔和转为浅紫（仅对头部区域中 R>G>B 的暖棕像素生效）
        w, h = im.size
        px = im.load()
        for y in range(0, int(h * 0.58)):
            for x in range(0, w):
                r, g, b = px[x, y]
                if r > g + 12 and g > b + 6 and r > 110 and r < 225 and b > 55:
                    nr = int(min(255, r * 0.82 + 34))
                    ng = int(min(255, g * 0.72 + 22))
                    nb = int(min(255, b * 0.92 + 58))
                    px[x, y] = (nr, ng, nb)
    if tint:
        overlay = Image.new("RGB", im.size, tint)
        im = Image.blend(im, overlay, 0.16)
    if shield:
        w, h = im.size
        d = ImageDraw.Draw(im, "RGBA")
        cx, cy, r = int(w * 0.28), int(h * 0.78), int(w * 0.22)
        # 柔和阴影
        d.ellipse((cx - r + 5, cy - r + 7, cx + r + 5, cy + r + 7), fill=(70, 80, 70, 45))
        # 盾牌主体
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(154, 196, 178, 255), outline=(232, 198, 132, 255), width=7)
        d.ellipse((cx - r + 18, cy - r + 18, cx + r - 18, cy + r - 18), outline=(255, 248, 232, 220), width=4)
        # 叶纹装饰
        d.polygon([(cx, cy - r // 2), (cx + r // 3, cy), (cx, cy + r // 2), (cx - r // 3, cy)],
                  fill=(238, 222, 178, 230), outline=(190, 160, 100, 200))
        d.ellipse((cx - 10, cy - 10, cx + 10, cy + 10), fill=(141, 179, 158, 255))
    if potion:
        w, h = im.size
        d = ImageDraw.Draw(im, "RGBA")
        bx, by, bw, bh = int(w * 0.74), int(h * 0.70), int(w * 0.16), int(h * 0.19)
        d.rounded_rectangle((bx - bw // 2, by - bh // 2, bx + bw // 2, by + bh // 2), radius=14,
                            fill=(236, 244, 246, 215), outline=(198, 210, 214, 235), width=3)
        d.rounded_rectangle((bx - bw // 2 + 5, by - 4, bx + bw // 2 - 5, by + bh // 2 - 5), radius=9,
                            fill=(238, 158, 178, 225))
        d.rectangle((bx - 9, by - bh // 2 - 14, bx + 9, by - bh // 2 + 2), fill=(214, 182, 132, 255))
        d.ellipse((bx - bw // 4, by - bh // 4, bx - bw // 4 + 8, by - bh // 4 + 8), fill=(255, 255, 255, 230))

    # 等比居中放入暖米底正方形画布 + 圆角柔和边框
    canvas = Image.new("RGB", (size, size), CREAM)
    scale = min(size / im.width, size / im.height) * 0.98
    nw, nh = int(im.width * scale), int(im.height * scale)
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas.paste(im, ((size - nw) // 2, (size - nh) // 2))
    # 轻微暖色柔光统一色调
    glow = Image.new("RGB", (size, size), (255, 246, 226))
    canvas = Image.blend(canvas, glow, 0.04)
    canvas = canvas.quantize(colors=160, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    canvas.save(out, optimize=True)


# 角色头像（全身卡面）
rounded_avatar(src.crop((255, 395, 760, 1260)), os.path.join(AV, "role-prophet.png"))
rounded_avatar(src.crop((920, 325, 1360, 1285)), os.path.join(AV, "role-hunter.png"))
rounded_avatar(src.crop((60, 1005, 275, 1340)), os.path.join(AV, "role-wolf.png"))
rounded_avatar(src.crop((1335, 940, 1585, 1280)), os.path.join(AV, "role-witch.png"),
               hair_purple=True, potion=True)
rounded_avatar(src.crop((960, 340, 1350, 1280)), os.path.join(AV, "role-guard.png"),
               tint=(154, 198, 178), shield=True)
rounded_avatar(src.crop((1395, 515, 1598, 825)), os.path.join(AV, "role-villager.png"))
rounded_avatar(src.crop((1335, 940, 1585, 1280)), os.path.join(AV, "role-villager2.png"),
               tint=(238, 196, 150))

# 座位用小头像（面部特写，圆形头像框更清晰）
FACE_BOXES = {
    "prophet": (280, 410, 740, 870),
    "hunter": (930, 320, 1370, 760),
    "wolf": (70, 1010, 275, 1215),
    "witch": (1350, 960, 1575, 1185),
    "guard": (955, 330, 1355, 730),
    "villager": (1398, 530, 1598, 730),
    "villager2": (1350, 960, 1575, 1185),
}
for role, box in FACE_BOXES.items():
    rounded_avatar(src.crop(box), os.path.join(AV, "face-%s.png" % role), size=256,
                   hair_purple=(role == "witch"), tint=(238, 196, 150) if role == "villager2" else None)

# 村庄场景：裁去参考图中的 UI 徽章与底部标签，保留纯童话村落
scene = src.crop((0, 175, 1600, 1235)).resize((960, 636), Image.Resampling.LANCZOS)
scene.save(os.path.join(IMG, "village-day.jpg"), quality=82, optimize=True)


def grade(im, r_mul, g_mul, b_mul, wash=None, wash_alpha=0.0, brightness=1.0, stars=False):
    out = im.copy()
    r, g, b = out.split()
    r = r.point(lambda v: min(255, int(v * r_mul * brightness)))
    g = g.point(lambda v: min(255, int(v * g_mul * brightness)))
    b = b.point(lambda v: min(255, int(v * b_mul * brightness)))
    out = Image.merge("RGB", (r, g, b))
    if wash:
        out = Image.blend(out, Image.new("RGB", out.size, wash), wash_alpha)
    if stars:
        d = ImageDraw.Draw(out, "RGBA")
        import random
        random.seed(7)
        for _ in range(46):
            x = random.randint(20, out.width - 20)
            y = random.randint(20, int(out.height * 0.55))
            rad = random.choice([1, 2, 2, 3])
            d.ellipse((x - rad, y - rad, x + rad, y + rad), fill=(255, 244, 198, random.randint(110, 200)))
        # 柔和月亮暖光
        moon = Image.new("RGBA", out.size, (0, 0, 0, 0))
        md = ImageDraw.Draw(moon, "RGBA")
        md.ellipse((int(out.width * 0.72), int(out.height * 0.02), int(out.width * 0.95), int(out.height * 0.25)),
                   fill=(255, 224, 150, 42))
        moon = moon.filter(ImageFilter.GaussianBlur(28))
        out = Image.alpha_composite(out.convert("RGBA"), moon).convert("RGB")
    return out


# 夜晚：柔和深蓝灰，暗而不黑，圆月暖黄，静谧护眼
grade(scene, 0.56, 0.63, 0.88, wash=(44, 58, 84), wash_alpha=0.24, brightness=0.94, stars=True) \
    .save(os.path.join(IMG, "village-night.jpg"), quality=82, optimize=True)
# 奖励场景：晨雾 / 晚霞 / 星夜
grade(scene, 0.94, 1.00, 1.00, wash=(214, 232, 232), wash_alpha=0.22) \
    .save(os.path.join(IMG, "village-morning.jpg"), quality=80, optimize=True)
grade(scene, 1.04, 0.90, 0.78, wash=(246, 198, 158), wash_alpha=0.20) \
    .save(os.path.join(IMG, "village-sunset.jpg"), quality=80, optimize=True)
grade(scene, 0.62, 0.68, 0.92, wash=(58, 66, 108), wash_alpha=0.30, stars=True) \
    .save(os.path.join(IMG, "village-starry.jpg"), quality=80, optimize=True)

# Tab 图标（4x 超采样，圆润低饱和）
def tab_icon(kind, active, out):
    S = 324
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im, "RGBA")
    main = (196, 148, 74, 255) if active else (154, 150, 138, 255)
    soft = (248, 226, 176, 255) if active else (222, 216, 204, 255)
    if kind == "game":  # 小屋 + 月牙
        d.rounded_rectangle((64, 150, 260, 252), radius=18, fill=soft, outline=main, width=12)
        d.polygon([(48, 158), (162, 74), (276, 158)], fill=main)
        d.rounded_rectangle((138, 190, 186, 252), radius=10, fill=main)
        d.ellipse((214, 56, 274, 116), fill=main)
        d.ellipse((230, 50, 286, 106), fill=(0, 0, 0, 0))
    elif kind == "review":  # 打开的书
        d.rounded_rectangle((56, 82, 160, 244), radius=16, fill=soft, outline=main, width=12)
        d.rounded_rectangle((164, 82, 268, 244), radius=16, fill=soft, outline=main, width=12)
        d.line((162, 92, 162, 236), fill=main, width=12)
        for y in (124, 160, 196):
            d.line((84, y, 138, y), fill=main, width=8)
            d.line((186, y, 240, y), fill=main, width=8)
    elif kind == "wrong":  # 错题本 + 对勾
        d.rounded_rectangle((78, 58, 246, 262), radius=22, fill=soft, outline=main, width=12)
        d.rounded_rectangle((130, 42, 194, 78), radius=10, fill=main)
        d.line((110, 158, 146, 194), fill=main, width=14)
        d.line((146, 194, 214, 122), fill=main, width=14)
    elif kind == "rewards":  # 星星徽章
        pts = []
        for i in range(10):
            ang = math.pi * 2 * i / 10 - math.pi / 2
            rad = 100 if i % 2 == 0 else 46
            pts.append((162 + rad * math.cos(ang), 162 + rad * math.sin(ang)))
        d.polygon(pts, fill=soft, outline=main)
        d.ellipse((132, 132, 192, 192), fill=main)
    else:  # mine 头像
        d.ellipse((86, 66, 238, 218), fill=soft, outline=main, width=12)
        d.rounded_rectangle((62, 216, 262, 274), radius=28, fill=soft, outline=main, width=12)
        d.ellipse((126, 118, 150, 142), fill=main)
        d.ellipse((174, 118, 198, 142), fill=main)
        d.arc((136, 136, 188, 184), 10, 170, fill=main, width=10)
    im = im.resize((81, 81), Image.Resampling.LANCZOS)
    im.save(out, optimize=True)


for kind in ("game", "review", "wrong", "rewards", "mine"):
    tab_icon(kind, False, os.path.join(ICO, "tab-%s.png" % kind))
    tab_icon(kind, True, os.path.join(ICO, "tab-%s-active.png" % kind))

# 删除旧占位资源
for name in ("village-day.png", "village-night.png", "village-morning.png", "village-sunset.png", "village-starry.png"):
    p = os.path.join(IMG, name)
    if os.path.exists(p):
        os.remove(p)

print("art assets ready")
