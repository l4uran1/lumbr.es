#!/usr/bin/env python3
"""Subtítulos de una historia para su Short: cuándo empieza y acaba cada frase de la narración.

    python3 scripts/tiempos-historia.py <lugar> <salida.json> [máximo de caracteres por frase, 40]

Whisper (faster-whisper, en el propio ordenador) escucha public/audio/historias/<lugar>.m4a y da el momento de cada palabra.
El texto de los subtítulos es el de stories.json, no el de Whisper: solo se usan sus tiempos. Las palabras que Whisper
escribe de otra forma (números dichos en letra, nombres propios) se reparten el hueco entre sus vecinas.
Lo usa scripts/grabar-historia.mjs. Necesita: pip install faster-whisper (la primera vez descarga el modelo, ~460 MB).
La transcripción se guarda junto a la salida (.palabras.json) y no se repite si ya existe.
"""
import json, os, re, sys, unicodedata, difflib

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def palabras(audio, cache):
    if os.path.exists(cache):
        return json.load(open(cache, encoding='utf8'))
    from faster_whisper import WhisperModel
    modelo = WhisperModel('small', device='cpu', compute_type='int8')
    segs, _ = modelo.transcribe(audio, language='es', word_timestamps=True, vad_filter=False, beam_size=5)
    ww = [{'w': w.word.strip(), 's': round(w.start, 3), 'e': round(w.end, 3)} for s in segs for w in s.words]
    json.dump(ww, open(cache, 'w', encoding='utf8'), ensure_ascii=False)
    return ww


def norm(w):
    w = ''.join(c for c in unicodedata.normalize('NFD', w.lower()) if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9ñ]', '', w)


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    lugar, salida = sys.argv[1], sys.argv[2]
    MAX = int(sys.argv[3]) if len(sys.argv) > 3 else 40
    title, text = json.load(open(os.path.join(ROOT, 'stories.json'), encoding='utf8'))[lugar]
    ww = palabras(os.path.join(ROOT, 'public', 'audio', 'historias', lugar + '.m4a'), re.sub(r'\.json$', '', salida) + '.palabras.json')

    # La narración empieza por el título: se alinea título + texto con lo que ha oído Whisper.
    toks = title.split() + text.split()
    a, b = [norm(t) for t in toks], [norm(w['w']) for w in ww]
    t = [None] * len(toks)
    for blk in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for k in range(blk.size):
            t[blk.a + k] = (ww[blk.b + k]['s'], ww[blk.b + k]['e'])
    i = 0
    while i < len(toks):
        if t[i] is None:
            j = i
            while j < len(toks) and t[j] is None:
                j += 1
            s0 = t[i - 1][1] if i else 0
            s1 = t[j][0] if j < len(toks) else s0 + .4 * (j - i)
            for k in range(i, j):
                t[k] = (s0 + (s1 - s0) * (k - i) / (j - i), s0 + (s1 - s0) * (k - i + 1) / (j - i))
            i = j
        else:
            i += 1
    nt = len(title.split())

    # Frases: cada oración se parte por sus comas; lo que pase de MAX caracteres se reparte en trozos de largo parecido, y un
    # trozo muy corto se junta con el siguiente si caben. Así no quedan palabras sueltas en pantalla.
    largo = lambda ks: len(' '.join(toks[j] for j in ks))

    def partir(ks):
        if largo(ks) <= MAX:
            return [ks]
        n, total, out, cur = -(-largo(ks) // MAX), largo(ks), [], []
        for k in ks:
            cur.append(k)
            if len(out) < n - 1 and largo(cur) >= total * (len(out) + 1) / n - largo(sum(out, [])) - 4:
                out.append(cur)
                cur = []
        if cur:
            out.append(cur)
        return out

    oraciones, cur = [], []
    for k in range(nt, len(toks)):
        cur.append(k)
        if toks[k].endswith(('.', '?', '!')):
            oraciones.append(cur)
            cur = []
    if cur:
        oraciones.append(cur)
    frases = []
    for o in oraciones:
        clausulas, c = [], []
        for k in o:
            c.append(k)
            if toks[k].endswith((',', ';', ':')):
                clausulas.append(c)
                c = []
        if c:
            clausulas.append(c)
        grupos = []
        for c in clausulas:
            if grupos and (largo(grupos[-1]) < 14 or largo(c) < 14) and largo(grupos[-1] + c) <= MAX:
                grupos[-1] = grupos[-1] + c
            else:
                grupos.append(c)
        for g in grupos:
            for p in partir(g):
                frases.append({'s': t[p[0]][0], 'e': t[p[-1]][1], 'txt': ' '.join(toks[k] for k in p)})
    # Cada frase se queda en pantalla hasta que empieza la siguiente (si el silencio es corto) o 0,6 s tras su última palabra.
    for x, y in zip(frases, frases[1:]):
        x['e'] = y['s'] if y['s'] - x['e'] < 1.2 else x['e'] + .6
    frases[-1]['e'] += 1.0
    coincide = sum(blk.size for blk in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks())
    json.dump({'titulo': title, 'frases': [{**f, 's': round(f['s'], 2), 'e': round(f['e'], 2)} for f in frases]},
              open(salida, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    print(f'{lugar}: {len(frases)} frases; el texto coincide con lo oído en un {100 * coincide // len(toks)} %')


if __name__ == '__main__':
    main()
