# -*- coding: utf-8 -*-
"""生成小程序所需的扁平化图标、村庄场景与角色头像（纯本地，无外部素材）。"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICON_DIR = os.path.join(ROOT, 'assets', 'icons')
IMG_DIR = os.path.join(ROOT, 'assets', 'img')
AVATAR_DIR = os.path.join(ROOT, 'assets', 'avatars')
for d in (ICON_DIR, IMG_DIR, AVATAR_DIR):
    os.makedirs(d, exist_ok=True)

FONT_PATH = 'C:/Windows/Fonts/arialbd.ttf'
def font(size):
    try:
        return ImageFont.truetype(FONT_PATH, size)
    except Exception:
        return ImageFont.load_default()

ACTIVE = (63, 135, 101, 255)
INACTIVE = (138, 163, 154, 255)

def draw_tab_icon(kind, color):
    im = Image.new('RGBA', (81, 81), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = color
    if kind == 'game':
        d.polygon([(40, 13), (69, 38), (61, 38), (61, 66), (19, 66), (19, 38), (11, 38)], fill=c)
        d.rectangle([34, 48, 46, 66], fill=(255, 255, 255, 255))
        d.ellipse([50, 17, 65, 32], fill=(240, 181, 106, 255))
    elif kind == 'review':
        d.rounded_rectangle([13, 18, 40, 63], radius=5, fill=c)
        d.rounded_rectangle([41, 18, 68, 63], radius=5, fill=c)
        for y in (27, 36, 45, 54):
            d.line([(19, y), (34, y)], fill=(255, 255, 255, 255), width=3)
            d.line([(47, y), (62, y)], fill=(255, 255, 255, 255), width=3)
    elif kind == 'wrong':
        d.rounded_rectangle([18, 12, 63, 69], radius=7, fill=c)
        d.rounded_rectangle([26, 6, 55, 18], radius=4, fill=(240, 181, 106, 255))
        d.line([(29, 34), (52, 57)], fill=(255, 255, 255, 255), width=5)
        d.line([(52, 34), (29, 57)], fill=(255, 255, 255, 255), width=5)
    elif kind == 'rewards':
        d.rounded_rectangle([15, 35, 66, 66], radius=6, fill=c)
        d.rectangle([11, 27, 70, 38], fill=c)
        d.rectangle([36, 27, 45, 66], fill=(240, 181, 106, 255))
        d.arc([25, 11, 39, 30], 180, 360, fill=c, width=5)
        d.arc([42, 11, 56, 30], 180, 360, fill=c, width=5)
    elif kind == 'mine':
        d.ellipse([24, 14, 57, 47], fill=c)
        d.pieslice([13, 43, 68, 92], 180, 360, fill=c)
    im.save(os.path.join(ICON_DIR, 'tab-%s.png' % kind))

for kind in ('game', 'review', 'wrong', 'rewards', 'mine'):
    draw_tab_icon(kind, INACTIVE)
    draw_tab_icon(kind, ACTIVE)

SCENES = {
    'day':     dict(sky=(230, 244, 243), hill=(196, 228, 202), roof=(91, 164, 127), wall=(255, 252, 244), sun=(250, 213, 133), night=False),
    'morning': dict(sky=(224, 238, 246), hill=(190, 218, 215), roof=(108, 165, 167), wall=(252, 252, 248), sun=(247, 222, 170), night=False),
    'sunset':  dict(sky=(252, 232, 214), hill=(222, 205, 178), roof=(214, 145, 112), wall=(255, 248, 238), sun=(240, 164, 114), night=False),
    'starry':  dict(sky=(34, 55, 84),     hill=(41, 70, 95),    roof=(84, 128, 143), wall=(58, 86, 112), sun=(244, 232, 190), night=True),
    'night':   dict(sky=(31, 53, 82),     hill=(38, 66, 92),    roof=(74, 118, 136), wall=(52, 78, 108), sun=(246, 235, 194), night=True),
}

def draw_scene(name, p):
    w, h = 750, 340
    im = Image.new('RGB', (w, h), p['sky'])
    d = ImageDraw.Draw(im)
    if p['night']:
        d.ellipse([585, 38, 655, 108], fill=p['sun'])
        d.ellipse([607, 30, 676, 100], fill=p['sky'])
        for x, y, r in [(70, 40, 2), (150, 75, 3), (240, 35, 2), (330, 65, 2), (420, 30, 3),
                        (500, 80, 2), (700, 50, 2), (110, 110, 2), (370, 105, 2), (555, 120, 2)]:
            d.ellipse([x-r, y-r, x+r, y+r], fill=(246, 240, 214))
    else:
        d.ellipse([620, 32, 692, 104], fill=p['sun'])
        for x, y in [(110, 55), (190, 38), (285, 62)]:
            d.ellipse([x, y, x+80, y+24], fill=(255, 255, 255))
            d.ellipse([x+20, y-14, x+92, y+14], fill=(255, 255, 255))

    d.pieslice([-120, 190, 430, 470], 180, 360, fill=p['hill'])
    d.pieslice([330, 205, 880, 480], 180, 360, fill=p['hill'])
    d.rectangle([0, 288, w, h], fill=(166, 205, 169) if not p['night'] else (32, 56, 78))
    d.rounded_rectangle([290, 288, 460, 340], radius=12, fill=(230, 220, 195) if not p['night'] else (54, 78, 100))

    def house(x, y, scale=1.0):
        hw, hh = int(128 * scale), int(96 * scale)
        d.rectangle([x, y, x+hw, y+hh], fill=p['wall'])
        d.polygon([(x-14*scale, y), (x+hw/2, y-52*scale), (x+hw+14*scale, y)], fill=p['roof'])
        win = (249, 214, 137) if p['night'] else (196, 224, 234)
        d.rectangle([x+18*scale, y+24*scale, x+44*scale, y+50*scale], fill=win)
        d.rectangle([x+hw-44*scale, y+24*scale, x+hw-18*scale, y+50*scale], fill=win)
        d.rectangle([x+hw/2-14*scale, y+hh-40*scale, x+hw/2+14*scale, y+hh], fill=(140, 178, 150) if not p['night'] else (74, 104, 124))

    house(66, 198, 0.95)
    house(300, 178, 1.15)
    house(552, 206, 0.9)

    def tree(x, y, s=1.0):
        d.rectangle([x-6*s, y, x+6*s, y+42*s], fill=(138, 115, 92) if not p['night'] else (45, 66, 86))
        d.ellipse([x-30*s, y-48*s, x+30*s, y+12*s], fill=(116, 178, 136) if not p['night'] else (48, 90, 96))

    tree(225, 250, 0.9)
    tree(495, 258, 0.8)
    tree(700, 256, 0.85)
    im.save(os.path.join(IMG_DIR, 'village-%s.png' % name))

for scene_name, pal in SCENES.items():
    draw_scene(scene_name, pal)

ROLE_AVATARS = {
    'villager': ((111, 168, 220), 'V'),
    'guard': ((91, 164, 127), 'G'),
    'prophet': ((155, 138, 217), 'P'),
    'witch': ((232, 131, 107), 'W'),
    'hunter': ((217, 154, 78), 'H'),
    'wolf': ((122, 138, 160), 'L')
}
for role, (col, letter) in ROLE_AVATARS.items():
    im = Image.new('RGBA', (112, 112), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.ellipse([4, 4, 108, 108], fill=col + (255,), outline=(255, 255, 255, 255), width=4)
    f = font(52)
    bbox = d.textbbox((0, 0), letter, font=f)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((112 - tw) / 2 - bbox[0], (112 - th) / 2 - bbox[1] - 2), letter, fill=(255, 255, 255, 255), font=f)
    im.save(os.path.join(AVATAR_DIR, 'role-%s.png' % role))

print('assets generated')
