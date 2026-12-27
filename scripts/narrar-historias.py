#!/usr/bin/env python3
"""Genera la narración de cada historia (stories.json) en public/audio/historias/<id>.m4a.

Usa Piper, un sintetizador de voz libre que funciona en el propio ordenador, y ffmpeg:
    pip install piper-tts
    curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx
    curl -LO https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/sharvard/medium/es_ES-sharvard-medium.onnx.json
    python scripts/narrar-historias.py es_ES-sharvard-medium.onnx            # todas
    python scripts/narrar-historias.py es_ES-sharvard-medium.onnx cuenca     # solo esa

Las historias publicadas llevan voz humana (scripts/preparar-voces.py): sin ids, este script las sustituye todas.
"""
import json, os, subprocess, sys, tempfile, wave
from concurrent.futures import ThreadPoolExecutor
from piper_tts import PiperVoice, SynthesisConfig

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'audio', 'historias')

def main():
    if len(sys.argv) < 2: sys.exit(__doc__)
    voice = PiperVoice.load(sys.argv[1]); rate = voice.config.sample_rate
    conf = SynthesisConfig(speaker_id=0, length_scale=1.15)  # 0: voz masculina; algo más lenta que la normal
    stories = json.load(open(os.path.join(ROOT, 'stories.json'), encoding='utf8'))
    ids = sys.argv[2:] or list(stories)
    os.makedirs(OUT, exist_ok=True)
    pause = lambda s: b'\0\0' * int(rate * s)
    say = lambda t, gap: b''.join(c.audio_int16_bytes + pause(gap) for c in voice.synthesize(t, conf))
    with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(3) as pool:
        def encode(i):
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{tmp}/{i}.wav', '-af', 'loudnorm=I=-20:TP=-2:LRA=9',
                            '-ar', '24000', '-ac', '1', '-c:a', 'aac', '-b:a', '56k', '-movflags', '+faststart', os.path.join(OUT, i + '.m4a')], check=True)
        jobs = []
        for i in ids:
            title, text = stories[i]
            pcm = pause(.4) + say(title + '.', 1.2) + b''.join(say(p, .42) + pause(.6) for p in text.split('\n\n'))
            with wave.open(f'{tmp}/{i}.wav', 'wb') as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(pcm)
            jobs.append(pool.submit(encode, i)); print(i, round(len(pcm) / 2 / rate), 's')
        for j in jobs: j.result()

main()
