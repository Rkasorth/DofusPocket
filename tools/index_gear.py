"""Build compact visual descriptors. No original artwork is bundled."""
from pathlib import Path
import io, hashlib, tarfile, json, subprocess
import numpy as np
from PIL import Image

BASE=Path(__file__).resolve().parents[1]
CACHE=BASE/'.cache'/'v2'
CACHE.mkdir(parents=True, exist_ok=True)
APP=BASE/'app'

def load(url,file):
    dest=CACHE/file
    if not dest.exists():
        subprocess.run(['curl','--retry','2','-fsSL',url,'-o',str(dest)],check=True)
    return dest

GROUPS={'Chapeau':'hat','Cape':'cape','Bottes':'feet','Amulette':'amulet','Ceinture':'belt',
    'Anneau':'ring','Bouclier':'shield','Familier':'pet','Montilier':'pet','Muldo':'pet',
    'Dragodinde':'pet','Volkorne':'pet','Dofus':'relic','Trophée':'relic','Prysmaradite':'relic'}
WEAPONS='Épée Marteau Dague Bâton Baguette Arc Hache Pelle Outil Lance Faux Pioche'.split()+['Arme magique']
GROUPS.update(dict.fromkeys(WEAPONS,'weapon'))

def index():
    data=json.loads(load('https://api.dofusdu.de/dofus3/v1/fr/items/equipment/all','dofus.data').read_bytes())['items']
    pack=load('https://github.com/dofusdude/dofus3-main/releases/download/3.8.4.9/items_images_64.tar.gz','icons.tar.gz')
    assert hashlib.sha256(pack.read_bytes()).hexdigest()=='033a952742b18936c8e991c7121950df8b372534c2bb4961295842b2cfd8935e'
    items=[]
    for i in data:
        kind=GROUPS.get(i['type']['name'])
        if not kind: continue
        icon=int(i['image_urls']['icon'].split('/')[-1].split('-')[0])
        items.append([i['ankama_id'],i['name'],kind,i['level'],icon])
    features=descriptors(pack,items)
    (APP/'equipment.json').write_text('[\n'+',\n'.join(json.dumps(row,ensure_ascii=False) for row in items)+'\n]\n', encoding='utf8')
    (APP/'features.bin').write_bytes(features)

def descriptors(pack,items):
    codes={i[4]:-1 for i in items}
    features=bytearray()
    with tarfile.open(pack,'r|gz') as tar:
        for f in tar:
            if not f.isfile() or not f.name.endswith('-64.png'): continue
            key=int(f.name.split('/')[-1].split('-')[0])
            if key not in codes: continue
            im=Image.open(io.BytesIO(tar.extractfile(f).read())).convert('RGBA')
            # Grid of quantized cell averages and coverage, for matching only.
            grid=np.asarray(im.resize((12,12), Image.Resampling.BOX), dtype='float32')
            q=np.round(grid/17).astype('uint8')
            codes[key]=len(features)//288
            features.extend(((q[:,:,0] << 4)|q[:,:,1]).tobytes())
            features.extend(((q[:,:,2] << 4)|q[:,:,3]).tobytes())
    for i in items: i.append(codes[i[4]])
    print(len(items),'items,',len(features)//288,'descriptors,',sum(i[-1]<0 for i in items),'missing')
    return features

if __name__=='__main__': index()
