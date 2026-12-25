# -*- coding: utf-8 -*-
"""离线生成英语朗读音频（Windows SAPI 直连 + LAME MP3），保证无网络可听。"""
import os, re, json, wave, tempfile, subprocess
import win32com.client
import lameenc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, "assets", "audio")
os.makedirs(AUDIO_DIR, exist_ok=True)


def fnv1a(s):
    h = 0x811c9dc5
    for ch in str(s or "").strip():
        h ^= ord(ch)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return ("%08x" % h)


def key_for_text(t):
    return "a_" + fnv1a(t)


def clean_text(t):
    return re.sub(r"\s+", " ", str(t or "").replace("\r", " ").replace("\n", " ")).strip()


def extract_english(q):
    """与 utils/audio.js textForQuestion 保持一致"""
    a = clean_text(q.get("a", ""))
    if a and re.fullmatch(r"[A-Za-z0-9\s.,?!'\-\":;/()]+", a):
        return a
    s = clean_text(q.get("s", ""))
    t = re.sub(r"[\u4e00-\u9fff：:「」（）()【】、。！？；“”‘’_—–]+", " ", s)
    t = re.sub(r"^[\s.,?!:;'\"-]+|[\s.,?!:;'\"-]+$", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    words = [w for w in t.split() if re.search(r"[A-Za-z]", w)]
    if len(words) >= 2:
        return t
    return ""


qs = json.loads(subprocess.check_output(
    ["node", "-e", "console.log(JSON.stringify(require('./utils/questions')))"],
    cwd=ROOT, text=True, encoding="utf-8"))
consts = json.loads(subprocess.check_output(
    ["node", "-e", "console.log(JSON.stringify(require('./utils/constants')))"],
    cwd=ROOT, text=True, encoding="utf-8"))

texts = set()
for q in qs:
    t = extract_english(q)
    if t and re.search(r"[A-Za-z]", t):
        texts.add(t)
    if q.get("m") == "word" and q.get("sub") == "听音选词":
        for o in q.get("o", []):
            if re.search(r"[A-Za-z]", o):
                texts.add(clean_text(o))
for level in consts["SPEECH_LINES"].values():
    for camp_lines in level.values():
        for line in camp_lines:
            texts.add(clean_text(line.replace("{n}", "3")))
for tpl in consts["SPEECH_TEMPLATES"]:
    texts.add(clean_text(tpl.replace("{n}", "3")))

texts = sorted(texts)
print("audio texts:", len(texts), flush=True)

voice = win32com.client.Dispatch("SAPI.SpVoice")
for v in voice.GetVoices():
    if "Zira" in v.GetDescription():
        voice.Voice = v
        break
voice.Rate = 2
voice.Volume = 92

def resample_pcm16(raw, src_rate, dst_rate):
    """线性插值降采样，减小离线音频包体积"""
    import array
    src = array.array("h")
    src.frombytes(raw)
    if src_rate == dst_rate or not src:
        return raw
    ratio = float(src_rate) / dst_rate
    out_len = int(len(src) / ratio)
    out = array.array("h", [0]) * out_len
    for i in range(out_len):
        pos = i * ratio
        j = int(pos)
        frac = pos - j
        a = src[j] if j < len(src) else 0
        b = src[j + 1] if j + 1 < len(src) else a
        out[i] = int(a + (b - a) * frac)
    return out.tobytes()


def encode_mp3(raw, rate):
    if rate > 11025:
        raw = resample_pcm16(raw, rate, 11025)
        rate = 11025
    enc = lameenc.Encoder()
    enc.set_bit_rate(8)
    enc.set_in_sample_rate(rate)
    enc.set_channels(1)
    enc.set_quality(5)
    return enc.encode(raw) + enc.flush()

mapping = {}
fail = 0
for i, text in enumerate(texts):
    key = key_for_text(text)
    out = os.path.join(AUDIO_DIR, key + ".mp3")
    if os.path.exists(out) and os.path.getsize(out) > 500:
        mapping[key] = key + ".mp3"
        continue
    try:
        tmp = tempfile.mktemp(suffix=".wav")
        fs = win32com.client.Dispatch("SAPI.SpFileStream")
        fs.Open(tmp, 3, False)
        voice.AudioOutputStream = fs
        voice.Speak(text, 0)
        fs.Close()
        with wave.open(tmp, "rb") as w:
            rate = w.getframerate()
            raw = w.readframes(w.getnframes())
        data = encode_mp3(raw, rate)
        with open(out, "wb") as f:
            f.write(data)
        mapping[key] = key + ".mp3"
        os.remove(tmp)
    except Exception as e:
        fail += 1
        print("fail:", text[:50], e, flush=True)

with open(os.path.join(ROOT, "utils", "audio-map.js"), "w", encoding="utf-8") as f:
    f.write("// 离线英语朗读音频索引（由 tools/build_audio.py 自动生成）\n")
    f.write("module.exports = " + json.dumps(mapping, ensure_ascii=False, indent=0) + ";\n")

print("generated:", len(mapping), "failed:", fail, flush=True)
