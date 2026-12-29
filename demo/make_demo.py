"""Makes the invented record collection shown in the README: made-up artists,
covers drawn here, and music worked out from sums. Nothing in it is anybody's.

    python3 demo/make_demo.py <empty folder>             the whole collection
    python3 demo/make_demo.py <empty folder> --samples   the few short records the page carries, in demo/samples

Needs numpy, Pillow and ffmpeg.
"""
import io, math, random, subprocess, sys, wave
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

RATE, PX = 22050, 700
SERIF = '/System/Library/Fonts/Supplemental/Georgia.ttf'
SANS = '/System/Library/Fonts/Supplemental/Futura.ttc'

# artist, album, year, drawing, paper, inks, tracks
ALBUMS = [
    ('Alder & Finch', 'Small Hours', 2014, 'moon', '#14213d', ['#f4e3b2', '#33507a'], ['Last Bus', 'Kettle On', 'Small Hours', 'Porch Light', 'Half Past']),
    ('Brass Lantern', 'Harbour Songs', 1971, 'waves', '#e9d8a6', ['#0a6c74', '#ca6702', '#9b2226'], ['Slack Water', 'The Pilot', 'Rope and Tar', 'Harbour Song']),
    ('Coriander Jones', 'Yes, Chef', 1978, 'rings', '#f2a541', ['#d1495b', '#fff1d0', '#33312e'], ['Mise en Place', 'Yes, Chef', 'Low Flame', 'Service', 'Lock Up']),
    ('Delta Umbrella', 'Forecast', 1999, 'bars', '#dfe7ea', ['#335c67', '#e09f3e', '#9e2a2b'], ['Scattered', 'Bright Spells', 'Outlook', 'Isobars']),
    ('The Evening Post', 'Second Edition', 1966, 'type', '#efe6d5', ['#1d1a16', '#b3261e'], ['Stop Press', 'Letters', 'Small Ads', 'Crossword', 'Late Final']),
    ('Fennel', 'Greenhouse', 2021, 'leaves', '#1f3b2d', ['#7fb069', '#d6e3b5', '#4f8a5b'], ['Seedlings', 'Glass', 'Condensation', 'Overwinter']),
    ('Glass Meridian', 'North of Noon', 1983, 'sun', '#2b1a3f', ['#ff8c61', '#ffd07b', '#c5426b'], ['Longitude', 'North of Noon', 'Glass Meridian', 'Dateline']),
    ('Hollis Vane', 'Cartography', 2008, 'contours', '#f1ead8', ['#8a5a44', '#5f7f73'], ['Legend', 'Contour', 'Trig Point', 'Unfolded', 'Folded Wrong']),
    ('Ida Marlowe', 'Letters Unsent', 1959, 'blocks', '#c8553d', ['#f3dfc1', '#2d3047', '#e0a458'], ['Dear You', 'Second Draft', 'Blotting Paper', 'Yours']),
    ('Juniper Static', 'Test Card', 1995, 'grid', '#111315', ['#e4572e', '#29a19c', '#f3a712', '#a8c686'], ['Closedown', 'Test Card', 'Tracking', 'Snow']),
    ('Kestrel Park', 'Matinee', 2017, 'rays', '#e7c8a0', ['#b5442e', '#f6e7cb', '#2f4858'], ['Row F', 'Interval', 'Matinee', 'House Lights']),
    ('Lowtide Radio', 'Shipping News', 1988, 'dots', '#0b3c49', ['#e8f1f2', '#f0a202'], ['Dogger', 'Fisher', 'German Bight', 'Lundy', 'Fair Isle']),
    ('Marigold Quartet', 'Opus Zero', 1962, 'arcs', '#e8b023', ['#26231f', '#f6ecd2', '#a63d2f'], ['Allegro, Sort Of', 'Largo', 'Rondo']),
    ('Nine Mile Orchard', 'Windfall', 2003, 'fruit', '#e6e2c8', ['#a4243b', '#587b3a', '#d8973c'], ['Bramley', 'Ladder', 'Windfall', 'Press']),
    ('Orrery', 'Clockwork', 1974, 'orbits', '#1a1e2c', ['#d9b26f', '#efe4cc', '#8c4a3c'], ['Mercury', 'Perihelion', 'Clockwork', 'Drift']),
    ('Quiet Carriage', 'Mind the Gap', 2024, 'lines', '#ece7dc', ['#c8102e', '#003688', '#00782a', '#f2a900'], ['Mind the Gap']),
]


def rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def cover(kind, paper, inks, artist, album, seed):
    rnd, S = random.Random(seed), PX * 2
    im = Image.new('RGB', (S, S), rgb(paper))
    d = ImageDraw.Draw(im)
    ink = [rgb(i) for i in inks]
    c = S / 2
    def ring(x, y, r, col, w=0): d.ellipse([x - r, y - r, x + r, y + r], outline=col if w else None, fill=None if w else col, width=w)
    if kind == 'moon':
        ring(S * .62, S * .4, S * .2, ink[0]); ring(S * .7, S * .35, S * .18, rgb(paper))
        for i in range(5): d.polygon([(0, S), (0, S * (.7 + i * .05))] + [(x, S * (.72 + i * .055) + math.sin(x / S * 7 + i * 2) * S * .03) for x in range(0, S + 20, 20)] + [(S, S)], fill=tuple(int(a * (1 - i * .17)) for a in ink[1]))
    elif kind == 'waves':
        for i in range(9):
            y = S * (.3 + i * .08)
            d.polygon([(x, y + math.sin(x / S * 12 + i * 1.3) * S * .025) for x in range(0, S + 20, 20)] + [(S, S), (0, S)], fill=ink[i % 3])
    elif kind == 'rings':
        for i in range(12, 0, -1): ring(S * .5, S * .6, S * .029 * i, ink[i % 3])
    elif kind == 'bars':
        for i in range(14):
            h = rnd.uniform(.15, .62) * S
            d.rectangle([S * (.08 + i * .06), S * .9 - h, S * (.08 + i * .06) + S * .04, S * .9], fill=ink[rnd.randrange(3)])
    elif kind == 'type':
        f = ImageFont.truetype(SERIF, int(S * .62))
        d.text((c, S * .6), '2', font=f, fill=ink[1], anchor='mm')
        for i in range(24): d.rectangle([S * .08, S * (.28 + i * .027), S * (.08 + rnd.uniform(.16, .24)), S * (.288 + i * .027)], fill=ink[0]); d.rectangle([S * .7, S * (.28 + i * .027), S * (.7 + rnd.uniform(.14, .22)), S * (.288 + i * .027)], fill=ink[0])
    elif kind == 'leaves':
        for _ in range(46):
            x, y, a, l = rnd.random() * S, S * rnd.uniform(.48, 1.05), rnd.uniform(-1, 1) - math.pi / 2, S * rnd.uniform(.12, .26)
            pts = [(x + math.cos(a) * l * t + math.cos(a + math.pi / 2) * s * math.sin(math.pi * t) * l * .2, y + math.sin(a) * l * t + math.sin(a + math.pi / 2) * s * math.sin(math.pi * t) * l * .2) for s, ts in ((1, range(0, 11)), (-1, range(10, -1, -1))) for t in [q / 10 for q in ts]]
            d.polygon(pts, fill=rnd.choice(ink))
    elif kind == 'sun':
        ring(c, S * .55, S * .3, ink[0])
        for i in range(7): d.rectangle([0, S * (.56 + i * .045), S, S * (.56 + i * .045) + S * (.006 + i * .005)], fill=rgb(paper))
        for i in range(6): d.line([(0, S * (.88 + i * i * .006)), (S, S * (.88 + i * i * .006))], fill=ink[1 + i % 2], width=6)
    elif kind == 'contours':
        for i in range(22):
            pts = [(S * .55 + math.cos(t / 30 * math.pi) * S * .032 * i * (1 + .25 * math.sin(t / 10 * math.pi + i * .12)), S * .6 + math.sin(t / 30 * math.pi) * S * .027 * i * (1 + .2 * math.cos(t / 15 * math.pi))) for t in range(61)]
            d.line(pts, fill=ink[1 if i % 5 == 0 else 0], width=9 if i % 5 == 0 else 4, joint='curve')
    elif kind == 'blocks':
        for x, y, w, h, k in ((.1, .28, .38, .62, 0), (.52, .28, .38, .28, 1), (.52, .6, .17, .3, 2), (.73, .6, .17, .3, 0)): d.rectangle([S * x, S * y, S * (x + w), S * (y + h)], fill=ink[k])
    elif kind == 'grid':
        for i in range(6):
            for j in range(5): d.rectangle([S * (.08 + i * .143), S * (.26 + j * .13), S * (.08 + i * .143) + S * .125, S * (.26 + j * .13) + S * .112], fill=ink[(i * 3 + j * 5 + i * j) % 4])
    elif kind == 'rays':
        for i in range(24):
            if i % 2: d.pieslice([-S, -S * .4, S * 2, S * 2.6], i * 15, i * 15 + 15, fill=ink[0])
        ring(c, S * 1.1 / 2 * 2 * .5 + S * .05, S * .19, ink[1]); ring(c, S * .6, S * .13, ink[2])
    elif kind == 'dots':
        for i in range(13):
            for j in range(10):
                r = S * .026 * (.25 + .75 * abs(math.sin(i * .5 + j * .35)))
                ring(S * (.1 + i * .0667), S * (.3 + j * .0667), r, ink[1] if (i, j) == (8, 4) else ink[0])
    elif kind == 'arcs':
        for i in range(4):
            for j in range(3):
                x, y, w = S * (.08 + i * .21), S * (.28 + j * .21), S * .21
                a = rnd.randrange(4) * 90
                d.rectangle([x, y, x + w, y + w], fill=ink[(i + j) % 2])
                cx, cy = x + (w if a in (90, 180) else 0), y + (w if a in (180, 270) else 0)
                d.pieslice([cx - w, cy - w, cx + w, cy + w], a, a + 90, fill=ink[2] if (i + j) % 3 == 0 else ink[(i + j + 1) % 2])
    elif kind == 'fruit':
        for x, y, r, k in ((.36, .6, .2, 0), (.66, .66, .17, 2), (.56, .42, .12, 0)):
            ring(S * x, S * y, S * r, ink[k]); d.line([(S * x, S * (y - r * .9)), (S * (x + .02), S * (y - r * 1.3))], fill=(60, 40, 28), width=14)
            d.ellipse([S * (x + .02), S * (y - r * 1.38), S * (x + .12), S * (y - r * 1.1)], fill=ink[1])
    elif kind == 'orbits':
        for i, r in enumerate((.1, .17, .25, .34)):
            d.ellipse([c - S * r, S * .58 - S * r * .9, c + S * r, S * .58 + S * r * .9], outline=ink[1], width=4)
            a = rnd.uniform(0, 6.28); ring(c + math.cos(a) * S * r, S * .58 + math.sin(a) * S * r * .9, S * (.014 + i * .006), ink[i % 3])
        ring(c, S * .58, S * .05, ink[0])
    elif kind == 'lines':
        for i, y in enumerate((.36, .5, .64, .78)):
            bend = S * (.3 + i * .12)
            d.line([(0, S * y), (bend, S * y), (bend + S * .1, S * (y + .1)), (S, S * (y + .1))], fill=ink[i], width=int(S * .035), joint='curve')
            ring(bend - S * .1, S * y, S * .03, (32, 28, 24)); ring(bend - S * .1, S * y, S * .018, (255, 255, 255))
    im = im.resize((PX, PX), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    light = sum(rgb(paper)) / 3 < 130 or kind == 'blocks'
    col = (244, 235, 216) if light else (32, 28, 24)
    d.text((PX * .08, PX * .06), album, font=ImageFont.truetype(SERIF if seed % 2 else SANS, int(PX * .082)), fill=col)
    d.text((PX * .083, PX * .165), artist.upper(), font=ImageFont.truetype(SANS, int(PX * .034)), fill=col)
    a = np.asarray(im).astype(float) + np.random.default_rng(seed).normal(0, 4, (PX, PX, 1))
    out = io.BytesIO()
    Image.fromarray(a.clip(0, 255).astype('uint8')).save(out, 'JPEG', quality=88)
    return out.getvalue()


def tune(seconds, seed):
    """A slow arpeggio over four chords: enough to hear that the right thing plays."""
    rnd = random.Random(seed)
    n = int(seconds * RATE); out = np.zeros(n + RATE * 2)
    root, beat = rnd.choice([110, 123.5, 130.8, 98]), rnd.uniform(.26, .42)
    chords = rnd.sample([(0, 3, 7, 10), (5, 8, 12, 15), (7, 10, 14, 17), (-4, 0, 3, 7), (-2, 2, 5, 10)], 4)
    for i in range(int(seconds / beat)):
        ch = chords[(i // 16) % 4]
        for step, amp, length in [(ch[i % 4] + 12, .22, 1.2)] + ([(ch[0] - 12, .3, 2)] if i % 8 == 0 else []):
            f = root * 2 ** (step / 12); t = np.arange(int(length * RATE)) / RATE
            note = (np.sin(2 * np.pi * f * t) + .35 * np.sin(4 * np.pi * f * t)) * np.exp(-t * 3 / length) * amp * np.minimum(1, t * 200)
            at = int(i * beat * RATE); out[at:at + len(note)] += note[:len(out) - at]
    return (out[:n].clip(-1, 1) * 32000).astype('<i2').tobytes()


SAMPLES = (0, 2, 6, 7, 12)


def record(root, k, short):
    artist, album, year, kind, paper, inks, tracks = ALBUMS[k]
    folder = root / artist / album; folder.mkdir(parents=True)
    art, wav = folder / 'cover.jpg', folder / 'tune.wav'
    art.write_bytes(cover(kind, paper, inks, artist, album, k))
    for i, title in enumerate(tracks[:3] if short else tracks):
        length = random.Random(k * 50 + i).randint(*((28, 42) if short else (95, 290)))
        with wave.open(str(wav), 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(tune(length, k * 50 + i))
        tags = {'title': title, 'artist': artist, 'album_artist': artist, 'album': album, 'date': year, 'track': f'{i + 1}/{3 if short else len(tracks)}'}
        m4a = k % 5 == 4
        # a sample carries its picture once, on the first track, to keep the page small
        picture = ['-i', art, '-map', '0', '-map', '1', '-c:v', 'copy', '-disposition:v', 'attached_pic'] if not (short and i) else []
        subprocess.run(['ffmpeg', '-v', 'error', '-i', wav, *picture,
                        '-c:a', 'aac' if m4a else 'libmp3lame', '-b:a', '32k' if short else '40k', *([] if m4a else ['-id3v2_version', '3'])]
                       + [x for key, v in tags.items() for x in ('-metadata', f'{key}={v}')]
                       + [folder / f'{i + 1:02d} {title}.{"m4a" if m4a else "mp3"}'], check=True)
    wav.unlink(); art.unlink()


if __name__ == '__main__':
    root = Path(sys.argv[1])
    root.mkdir(parents=True, exist_ok=True)
    if any(root.iterdir()): sys.exit('that folder is not empty')
    short = '--samples' in sys.argv
    with Pool(3) as pool: pool.starmap(record, [(root, k, short) for k in (SAMPLES if short else range(len(ALBUMS)))])
