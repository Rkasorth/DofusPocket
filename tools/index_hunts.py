"""Rebuild the 3.8.4.9 archmonster index and the original item icons for Avancée."""
import base64
import json
import subprocess
import tarfile
from index_errands import source, read, root, app, norm
from index_gear import load
from index_guides import fetch


def save(name, data):
    (app / (name+'.json')).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf8')


def hunts():
    fr=json.loads((root/'.cache/v17/fr.json').read_bytes())['entries']
    areas={}
    skip=0
    while True:
        url=(f'https://api.dofusdb.fr/subareas?$limit=50&$skip={skip}'
             '&$select[]=name&$select[]=id&lang=fr')
        result=json.loads(fetch(url,f'subareas-{skip}.json'))
        assert result['data'] and result['skip']==skip
        areas.update((a['id'],a['name']['fr']) for a in result['data'])
        skip+=len(result['data'])
        if skip>=result['total']:
            break
    monsters={m['id']:m for m in source('monsters') if 'correspondingMiniBossId' in m}
    base={m['correspondingMiniBossId']:i for i,m in monsters.items() if m['correspondingMiniBossId']>0}
    quest=next(q for q in source('quests') if q.get('id')==439)
    objectives={o['id']:o['parameters']['parameter1'] for o in source('quest_objectives') if o.get('typeId')==12}
    order=quest['stepIds']['Array']
    steps={objectives[o]:order.index(s['id'])+1 for s in source('quest_steps') if s.get('questId')==439
           for o in s['objectiveIds']['Array'] if o in objectives}
    name=lambda i: fr[str(monsters[i]['nameId'])]
    rows=[[i,name(i),name(original),steps.get(i,0),[areas[z] for z in monsters[i]['subareas']['Array']]]
          for i,original in base.items()]
    assert len(rows)==306 and sum(bool(r[3]) for r in rows)==286
    save('archis',sorted(rows,key=lambda r:(r[3] or 100,norm(r[1]))))


def icons():
    eggs=json.loads(subprocess.check_output(['node','-e',
        "console.log(JSON.stringify(require('./app/adventure.js').eggs))"],cwd=root))
    items={norm(n):icon for _,n,kind,_,icon,*_ in read('equipment') if kind=='relic'}
    needed={items[norm(e['name'])]:e['path'] for e in eggs if e['path']!='six-sur-six.html'}
    url='https://github.com/dofusdude/dofus3-main/releases/download/3.8.4.9/items_images_64.tar.gz'
    images={}
    with tarfile.open(load(url,'icons.tar.gz'),'r|gz') as pack:
        for entry in pack:
            if not entry.isfile() or not entry.name.endswith('-64.png'):
                continue
            path=needed.get(int(entry.name.split('/')[-1].split('-')[0]))
            if path:
                image=pack.extractfile(entry).read()
                assert image.startswith(b'\x89PNG\r\n\x1a\n')
                images[path]='data:image/png;base64,'+base64.b64encode(image).decode('ascii')
    assert len(images)==len(eggs)-1
    save('relics',images)


if __name__=='__main__':
    hunts()
    icons()
