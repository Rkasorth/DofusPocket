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
classes={}
for start in range(0,500,50):
    page=fetch(f'{start}.json',f'https://api.dofusdb.fr/spell-variants?$limit=50&$skip={start}')
    for variant in json.loads(page.read_bytes())['data']:
        for spell in variant['spells']:
            classes.setdefault(spell['iconId'],set()).add(variant['breedId'])
rows={}
with tarfile.open(pack) as tar:
    for f in tar:
        m=re.search(r'/sort_(\d+)-96.png$',f.name)
        if not m: continue
        icon=int(m[1])
        src=Image.open(io.BytesIO(tar.extractfile(f).read())).convert('RGBA')
        im=Image.new('RGB',src.size,(55,49,76))
        im.paste(src,mask=src.getchannel('A'))
        pixels=im.resize((6,6),Image.Resampling.BOX).tobytes()
        packed=bytes((a&240)|(b>>4) for a,b in zip(pixels[::2],pixels[1::2]))
        breeds=classes.get(icon,set())
        rows[icon]=f'{icon} {next(iter(breeds)) if len(breeds)==1 else 0} '+base64.b64encode(packed).decode()
assert len(rows)>3000
(root/'app/spells.idx').write_bytes(''.join(rows[k]+'\n' for k in sorted(rows)).encode('ascii'))
print(len(rows),'spell signatures')
