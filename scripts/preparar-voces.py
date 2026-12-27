#!/usr/bin/env python3
"""Convierte las grabaciones de voz de las historias en public/audio/historias/<id>.m4a.

    python3 scripts/preparar-voces.py ../lumbr.es-grabaciones            # todas las que haya
    python3 scripts/preparar-voces.py ../lumbr.es-grabaciones cuenca     # solo esa

Cada grabación se llama como el título de su historia o como el id del lugar (las tildes y mayúsculas dan igual).
Recorta el silencio de los extremos, iguala el volumen sin comprimir la voz y la pasa a mono. Necesita ffmpeg.
"""
import json, os, re, subprocess, sys, unicodedata
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio', 'historias')
NIVEL = 'loudnorm=I=-22:TP=-2:LRA=11'
EXTREMO = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence={}'
BASE = 'aformat=channel_layouts=mono,highpass=f=60,' + EXTREMO.format(.4) + ',areverse,' + EXTREMO.format(.8) + ',areverse'

def clave(t):
    t = unicodedata.normalize('NFD', t.lower())
    return ' '.join(re.findall(r'[a-z0-9]+', ''.join(c for c in t if unicodedata.category(c) != 'Mn')))

def ffmpeg(*a):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-y', *a], capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr)
    return r.stderr

def convertir(i, src):
    log = ffmpeg('-i', src, '-af', f'{BASE},{NIVEL}:print_format=json', '-f', 'null', '-')
    m = json.loads(log[log.rindex('{'):log.rindex('}') + 1])
    medido = ':'.join(f'measured_{k}={m["input_" + v]}' for k, v in dict(I='i', TP='tp', LRA='lra', thresh='thresh').items())
    ffmpeg('-i', src, '-af', f'{BASE},{NIVEL}:{medido}:offset={m["target_offset"]}:linear=true', '-map_metadata', '-1',
           '-ar', '44100', '-ac', '1', '-c:a', 'aac', '-b:a', '80k', '-movflags', '+faststart', os.path.join(OUT, i + '.m4a'))
    return i

def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    stories = json.load(open(os.path.join(ROOT, 'stories.json'), encoding='utf8'))
    voces = {clave(os.path.splitext(f)[0]): os.path.join(sys.argv[1], f) for f in os.listdir(sys.argv[1]) if not f.startswith('.')}
    jobs = []
    for i in sys.argv[2:] or stories:
        src = voces.get(clave(stories[i][0])) or voces.get(clave(i))
        if src: jobs.append((i, src))
        else: print('sin grabación:', i)
    os.makedirs(OUT, exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        for i in pool.map(lambda j: convertir(*j), jobs): print(i)

main()
