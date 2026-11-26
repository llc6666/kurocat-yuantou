"""Draw the original cartoon demo and synthesize its four sounds. No input media."""
import argparse
import json
import math
from pathlib import Path
import random
import struct
import wave

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'src/assets/yuantou'
W, H = 448, 768
ORANGE, DARK, LIGHT, OUTLINE = '#dc934c', '#b96934', '#f8d7a2', '#693b2b'


def eyes(draw, closed=0.0, dx=0, dy=0):
    for x in (96, 188):
        ry = max(2, 21*(1-closed))
        draw.ellipse((x-24,102-ry,x+24,102+ry), '#ffe3a1', OUTLINE, 4)
        if closed < .72:
            px, py = x+dx, 102+dy*(1-closed)
            draw.ellipse((px-11,py-min(13,ry-1),px+11,py+min(13,ry-1)), '#352628')
            draw.ellipse((px-5,py-8*(1-closed),px+1,py-2*(1-closed)), '#fff5e5')


def body(cel=0, closed=0, dx=0, dy=0):
    kick = math.sin(math.pi*max(0,min(1,(cel-8)/89)))**1.4
    shift = -18*kick
    im = Image.new('RGBA',(W,H))
    d = ImageDraw.Draw(im)
    d.ellipse((70,218,418,698), ORANGE, OUTLINE, 7)
    d.ellipse((51,214,267,540), ORANGE, OUTLINE, 6)
    d.ellipse((68,274,205,460), LIGHT)
    d.arc((222,450,386,664),182,308, DARK, 12)
    for i in range(3):
        x,y = 272+i*35, 302+i*37
        d.arc((x-39,y-35,x+54,y+62),285,351,DARK,10)
    d.polygon([(34+shift,85),(35+shift,26+28*kick),(103+shift,50),(92+shift,90)],ORANGE,OUTLINE,5)
    d.polygon([(189+shift,60),(246+shift,32+27*kick),(249+shift,113),(207+shift,101)],ORANGE,OUTLINE,5)
    d.ellipse((29+shift,40,260+shift,244+12*kick),ORANGE,OUTLINE,6)
    d.ellipse((63+shift,128,220+shift,223+11*kick),LIGHT)
    for x in (120,143,166):
        d.line((x+shift,58,x-5+shift,79),DARK,7)
    if not shift:
        eyes(d,closed,dx,dy)
    else:
        layer = Image.new('RGBA',(W,H))
        eyes(ImageDraw.Draw(layer),.33*kick,dx,dy)
        im.alpha_composite(layer,(round(shift),0))
    x=142+shift
    d.polygon([(x-16,145),(x+16,145),(x,158)],'#9e5149')
    if kick < .04:
        d.arc((x-23,147,x,172),6,130,OUTLINE,4)
        d.arc((x,147,x+23,172),45,170,OUTLINE,4)
    else:
        d.ellipse((x-19-14*kick,161,x+19+14*kick,164+64*kick),'#532b36',OUTLINE,4)
        if kick>.42:
            d.polygon([(x-20,167),(x-10,167),(x-14,181)],'#fff4db')
            d.polygon([(x+10,167),(x+20,167),(x+15,181)],'#fff4db')
    return im


def leg(art):
    x,y,w,h = art['box']
    rx,ry = art['root']
    tx,ty = art['tip']
    im = Image.new('RGBA',(W,H)); d = ImageDraw.Draw(im)
    d.line((rx,ry+20,(rx+tx)//2+8,(ry+ty)//2,tx,ty-8),OUTLINE,72)
    d.line((rx,ry+20,(rx+tx)//2+8,(ry+ty)//2,tx,ty-8),ORANGE,58)
    d.ellipse((tx-33,ty-26,tx+33,ty+22),LIGHT,OUTLINE,5)
    for a in (-12,3,17):
        d.arc((tx+a-5,ty+4,tx+a+5,ty+16),172,327,DARK,2)
    return im.crop((x,y,x+w,y+h))


def demo(out):
    rig = json.loads((out/'rig.json').read_text(encoding='utf-8'))
    atlas = json.loads((out/'hiss-lunge.json').read_text(encoding='utf-8'))
    neutral = body()
    neutral.save(out/'rig-body.webp',lossless=True)
    for name in ('left','right'):
        box = rig[name]['box']
        image = leg(rig[name]); image.save(out/f'rig-{name}.webp',lossless=True)
        neutral.alpha_composite(image,tuple(box[:2]))
    neutral.save(out/'idle.png',optimize=True)
    body(closed=1).save(out/'blink.png',optimize=True)
    x,y,w,h = rig['eyes']['box']
    eye_sheet = Image.new('RGBA',(7*w,4*h)); d = ImageDraw.Draw
    for row in range(4):
        for col in range(7 if row==0 else 5):
            pose = body(closed=col/6 if row==0 else 0,dx=0 if row==0 else (col-2)*4,dy=0 if row==0 else (row-2)*3)
            eye_sheet.alpha_composite(pose.crop((x,y,x+w,y+h)),(col*w,row*h))
    eye_sheet.save(out/'rig-eyes.webp',lossless=True)
    tail = Image.new('RGB',(252,68),ORANGE)
    tone = d(tail)
    for row in range(68):
        tone.line((0,row,252,row), (205+round(29*math.sin(row/68*math.pi)),135+round(24*math.sin(row/68*math.pi)),72))
    for x in range(22,252,33):
        tone.line((x,0,x+8,68),DARK,6)
    tail.save(out/'rig-tail.webp',lossless=True)
    n = atlas['pageSize']; cols = atlas['columns']; g = atlas['gutter']
    tw,th = atlas['tileWidth'], atlas['tileHeight']
    for page, start in enumerate(range(0,atlas['count'],n)):
        count = min(n,atlas['count']-start)
        sheet = Image.new('RGBA',(cols*(tw+2*g), ((count+cols-1)//cols)*(th+2*g)))
        for i in range(count):
            pic = body(start+i).crop((atlas['x'],0,atlas['x']+atlas['w'],atlas['split']))
            tile = pic.resize((tw,th),Image.Resampling.LANCZOS)
            sheet.alpha_composite(tile, (i%cols*(tw+2*g)+g, i//cols*(th+2*g)+g))
        sheet.save(out/f'hiss-lunge-{page}.webp',lossless=True,method=4)

    rng = random.Random(2026)
    clips = [{'file':f'hiss-{i+1:02}.wav','cueMs':u,'durationMs':v} for i,(u,v) in enumerate(((185,1075),(168,1170),(205,960),(146,1080)))]
    rate = 22050
    for item in clips:
        sample = bytearray()
        low = 0
        count = int(item['durationMs']*rate/1000)
        for i in range(count):
            t = i/count
            env = min(1,t*38) * (1-t)**1.65
            raw = rng.uniform(-1,1)
            low += .17*(raw-low)
            sample += struct.pack('<h', int(4500*(raw-low)*env))
        with wave.open(str(out/item['file']),'wb') as fp:
            fp.setparams((1,2,rate,0,'NONE','not compressed'))
            fp.writeframes(sample)
    (out/'hiss-audio.json').write_text(json.dumps(clips,indent=2)+'\n',encoding='utf-8')
    alpha = neutral.getchannel('A').resize((64,96),Image.Resampling.BOX)
    values = [sum(1 << x for x in range(64) if alpha.getpixel((x,y))>=68) for y in range(96)]
    rows = '\n'.join('    '+ ' '.join(f'0x{b:016x},' for b in values[i:i+4]) for i in range(0,96,4))
    (ROOT/'src-tauri/src/yuantou_alpha.rs').write_text('// Generated by scripts/build_yuantou_demo_assets.py.\n'
          'pub(crate) const ALPHA_ROWS: [u64; 96] = [\n'+rows+'\n];\n',encoding='utf-8')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--replace', action='store_true', help='Explicitly allow overwriting character assets')
    args = p.parse_args()
    if (ASSETS/'idle.png').exists() and not args.replace:
        p.error('Existing assets found; rerun with --replace only if you intend to regenerate the demo.')
    demo(ASSETS)
