"""Generate small matching signatures, without shipping the spell artwork."""
import base64, hashlib, io, json, re, subprocess, tarfile
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
cache = root / '.cache/spells'
cache.mkdir(parents=True,exist_ok=True)

def fetch(name,url):
    path=cache/name
    if not path.exists():
        subprocess.run(['curl','-fsSL','--retry','2',url,'-o',str(path)],check=True)
    return path

pack=fetch('imgs.tgz','https://github.com/dofusdude/dofus3-main/releases/download/3.8.4.9/spell_images_96.tar.gz')
assert hashlib.sha256(pack.read_bytes()).hexdigest()=='3b758d03fba0b4e961921e02caa34b0dd670ca30d52d3e0d933f7ec16606fce3'
# Existing class-local style numbers are immutable, even if upstream
# changes ordering or removes a variant. Append new IDs only.
index=root/'app/spells.idx'
slots={}
for line in index.read_text().splitlines() if index.exists() else []:
    fields=line.split()
    if len(fields)==4:
        breed,style,icon=map(int,fields[:3])
        slots[breed,icon]=style
classes={}
for start in range(0,500,50):
    page=fetch(f'{start}.json',f'https://api.dofusdb.fr/spell-variants?$limit=50&$skip={start}')
    for variant in json.loads(page.read_bytes())['data']:
        for spell in variant['spells']:
            classes.setdefault(spell['iconId'],set()).add(variant['breedId'])
for breed in sorted(set().union(*classes.values())):
    next_id=max((v for (b,_),v in slots.items() if b==breed),default=0)+1
    for icon in sorted(classes):
        if breed in classes[icon] and (breed,icon) not in slots:
            slots[breed,icon]=next_id
            next_id+=1
registered={icon for breed,icon in slots}
rows={}
with tarfile.open(pack) as tar:
    for f in tar:
        m=re.search(r'/sort_(\d+)-96.png$',f.name)
        if not m: continue
        icon=int(m[1])
        if icon not in registered: continue
        src=Image.open(io.BytesIO(tar.extractfile(f).read())).convert('RGBA')
        im=Image.new('RGB',src.size,(55,49,76))
        im.paste(src,mask=src.getchannel('A'))
        pixels=im.resize((8,8),Image.Resampling.BOX).tobytes()
        rows[icon]=base64.b64encode(pixels).decode()
assert len(rows)>=900 and all(icon in rows for breed,icon in slots)
lines=[f'{breed} {style} {icon} {rows[icon]}\n'
       for (breed,icon),style in sorted(slots.items(),key=lambda x:(x[0][0],x[1]))]
index.write_bytes(''.join(lines).encode('ascii'))
print(len(lines),'class-specific styles')
