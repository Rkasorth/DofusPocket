"""Refresh positive evidence for leaving a dungeon from named map areas."""
from index_guides import ROOT, names, norm
import json
def build():
    dungeon_keys={norm(d) for d in names('dungeons')}
    for row in json.loads((ROOT/'app'/'guides.json').read_bytes())['d']:
        dungeon_keys.update(norm(s) for s in [row[0],*row[2:]])
    # Subareas with a dungeon name or belonging to expeditions must never clear a guide.
    result={n for t in ['subareas','areas'] for n in names(t) if n and
            not n.startswith('Expédition') and not any(len(k)>=4 and k in norm(n) for k in dungeon_keys)}
    return sorted(result)
if __name__=='__main__':
    (ROOT/'app'/'places.json').write_text(json.dumps(build(),ensure_ascii=False,indent=1)+'\n',encoding='utf8')
