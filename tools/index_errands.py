"""Generate the offline links and ingredient lists used in Guides and Avancée.
Run after index_collections.py. Optional DPLN summaries are a cached set of
public guide pages. Only relationships, item ids and counts leave the cache.
"""
from collections import defaultdict, Counter
from pathlib import Path
import json
import re
import subprocess
import sys
import time
import unicodedata
from lxml import html

root=Path(__file__).resolve().parents[1]
cache=root/'.cache'/'v18'
cache.mkdir(exist_ok=True, parents=True)
app=root/'app'


def read(name):
    return json.loads((app/(name+'.json')).read_bytes())


def source(key):
    file=cache/(key+'.json')
    if not file.exists():
        file=root/'.cache'/'v17'/(key+'.json')
    if not file.exists():
        file=cache/(key+'.json')
        url='https://github.com/dofusdude/dofus3-main/releases/download/3.8.4.9/'+file.name
        subprocess.run(['curl','-fsSL','--retry','2',url,'-o',str(file)],check=True)
    return (r['data'] for r in json.loads(file.read_bytes())['references']['RefIds'])


def norm(value):
    return re.sub('[^a-z0-9]','',unicodedata.normalize('NFD',value.lower().replace('œ','oe').replace('æ','ae')))


def unique(rows):
    result={}
    for key,val in rows:
        if key in result and result[key]!=val:
            result[key]=None
        else:
            result[key]=val
    return result


def download_guides(guides,journal):
    folder=cache/'guides'
    folder.mkdir(exist_ok=True)
    wanted={norm(journal['quests'][str(q)]) for rule in journal['rules'].values()
            for step in rule['steps'] for q in step}
    wanted.update(['regretsdeternailes','lamagiciennedesmarecages','plongeonetdragon'])
    paths={row[1] for row in guides['d']}
    paths.update(path for title,path,*_ in guides['q'] if norm(title) in wanted)
    for path in sorted(paths):
        if not re.fullmatch('[a-z0-9_-]+[.]html',path) or (folder/path).exists():
            continue
        url='https://www.dofuspourlesnoobs.com/'+path
        page=subprocess.check_output(['curl','-fsS','--max-time','30','--retry','2',url])
        if len(page)<10000:
            raise ValueError(path)
        (folder/path).write_bytes(page)
        time.sleep(1)


def section(path,word):
    file=cache/'guides'/path
    if not file.exists():
        return []
    doc=html.parse(str(file),parser=html.HTMLParser(encoding='utf8'))
    for heading in doc.xpath('//*[@id="wsite-content"]//*[contains(text(),$word)]',word=word):
        if norm(heading.text_content()) not in ('aprevoir','quetesliees','queteslieesacedonjon'):
            continue
        nxt=heading.xpath('following::*[self::ul or self::h2 or self::h3 or self::hr][1]')
        if nxt and nxt[0].tag=='ul':
            return [' '.join(t.text_content().replace('\u200b','').split()) for t in nxt[0].xpath('.//li')]
    return []


def main():
    guides=read('guides')
    journal=read('journal')
    if '--download-guides' in sys.argv:
        download_guides(guides,journal)
    quests=journal['quests']
    names=unique((norm(title),int(q)) for q,title in quests.items())
    items={row[0]:row[1] for row in read('equipment')+read('supplies')}
    item_ids=unique((norm(n),i) for i,n in items.items())
    french=json.loads((root/'.cache'/'v17'/'fr.json').read_bytes())['entries']
    # Cross-reference using names, never the current sorting of the UI.
    titles=unique((norm(n),slug) for name,slug,*aliases in guides['d'] for n in [name]+aliases)
    bosses=defaultdict(set)
    rooms=defaultdict(set)
    links={path:{} for _,path,*_ in guides['d']}
    for d in source('dungeons'):
        name=french.get(str(d.get('nameId')),'')
        slug=titles.get(norm(name))
        if not slug or name.startswith('Expédition'):
            continue
        for b in d['bosses']['Array']:
            bosses[b].add(slug)
        for r in d['mapIds']['Array']:
            if r: rooms[r].add(slug)
    recipes={x['resultId']:list(zip(x['ingredientIds']['Array'],x['quantities']['Array']))
             for x in source('recipes') if 'resultId' in x}
    info={x['id']:x for x in source('quests') if 'stepIds' in x}
    steps={x['id']:x for x in source('quest_steps') if 'questId' in x}
    given,shown,craft=(defaultdict(Counter) for _ in range(3))
    crafted=defaultdict(set)
    for x in source('quest_objectives'):
        step=steps.get(x.get('stepId'))
        if not step or x['id'] not in step['objectiveIds']['Array']:
            continue
        q=step['questId']
        if str(q) not in quests or step['id'] not in info[q]['stepIds']['Array']:
            continue
        t=x['typeId']
        p=x['parameters']
        a,b,c=[p['parameter'+str(j)] for j in range(3)]
        if t in (6,7,14,16):
            for path in bosses.get(a,()):
                links[path][q]='boss'
        if t==12:
            for path in bosses.get(b,()):
                links[path].setdefault(q,'soul')
        if t==16:
            for path in rooms.get(c,()):
                links[path].setdefault(q,'map')
        for path in rooms.get(x['mapId'],()):
            links[path].setdefault(q,'map')
        # Show, bring, or craft. Exclude quest-only objects and quest rewards.
        if t==3 and b in items and c>0:
            given[q][b]+=c
        if t==2 and b in items and c>0:
            shown[q][b]=max(shown[q][b],c)
        if t==17 and b>0:
            for item,n in recipes.get(a,()):
                if item in items:
                    craft[q][item]+=n*b
                    crafted[q].add(a)
    summary=defaultdict(Counter)
    checked=[]
    for _,path,*_ in guides['d']:
        for line in section(path,'liées'):
            q=names.get(norm(line.split('(')[0]))
            if q:
                links[path].setdefault(q,'guide')
    for title,path,*_ in guides['q']:
        q=names.get(norm(title))
        if not q: continue
        rows=section(path,'prévoir')
        if rows: checked.append(q)
        for row in rows:
            hit=re.match(r'^(\d[\d ]*)\s*[x×]\s*(.+)',row,re.I)
            if not hit: continue
            n=int(hit[1].replace(' ',''))
            name=norm(hit[2].split('(')[0])
            item=item_ids.get(name)
            if item and 0<n<1000000000:
                summary[q][item]+=n
            if name.startswith('donjon') and titles.get(name[6:]):
                links[titles[name[6:]]].setdefault(q,'guide')
    lists={}
    for q in sorted(set(given)|set(shown)|set(craft)|set(summary)):
        # Merge the same stack from multiple sources once. A "show" step
        # followed by a hand-in does not require two purchases.
        counts=given[q]|shown[q]|craft[q]|summary[q]
        # A crafted piece may then be shown or handed to an NPC.
        for item in crafted[q]:
            counts.pop(item,None)
        if counts:
            lists[q]=list(counts.items())
    linked={q for group in links.values() for q in group}
    levels={q:[info[q]['levelMin'],info[q]['isEvent']] for q in linked}
    packed=dict(links=links,lists=lists,checked=sorted(set(checked)),levels=levels)
    print(len(lists),'lists,',len(checked),'guide sections,',sum(map(len,links.values())),'links,',
          sum(bool(v) for v in links.values()),'dungeons')
    print('Without links:',[x[0] for x in guides['d'] if not links[x[1]]])
    (app/'errands.json').write_text(json.dumps(packed,ensure_ascii=False,separators=(',',':'),sort_keys=True)+'\n',encoding='utf8')


if __name__=='__main__':
    main()
