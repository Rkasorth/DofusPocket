"""Rebuild the local quest rules and stock index for DOFUS 3.8.4.9."""
import json
import re
import subprocess
from index_gear import BASE, APP, load, descriptors

CACHE = BASE / '.cache/v17'
CACHE.mkdir(parents=True, exist_ok=True)
release = 'https://github.com/dofusdude/dofus3-main/releases/download/3.8.4.9/'


def source(name, url=None):
    path = CACHE / (name+'.json')
    if not path.exists():
        subprocess.run(['curl', '-fsSL', '--retry', '3', url or release+path.name, '-o', path], check=True)
    return json.loads(path.read_bytes())


def data(name):
    return {x['data']['id']: x['data'] for x in source(name)['references']['RefIds'] if 'id' in x['data']}


def save(name, records):
    (APP/name).write_text(json.dumps(records, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf8')


def journal():
    fr = source('fr')['entries']
    quests = {i: fr[str(q['nameId'])] for i, q in data('quests').items()}
    achievements, objectives = data('achievements'), data('achievement_objectives')
    # The same guide paths as Adventure.eggs, used as durable keys.
    paths = json.loads(subprocess.check_output(['node', '-e',
        "console.log(JSON.stringify(require('./app/adventure.js').eggs.map(e=>e.path)))"], cwd=BASE))
    targets = {1:1679, 3:9104, 6:1397, 7:980, 8:1187, 9:1048, 10:568, 12:1101, 14:3034,
               15:3078, 16:1385, 18:8855, 19:922, 20:1188, 21:1498, 22:1622, 23:1704,
               25:2198, 26:1656, 27:3082, 28:5162, 30:7761, 31:1705}
    # Quest rewards, special exchanges and intermediate achievements.
    direct = {0:[1959], 2:[], 4:[2056,2057,2058,2059,2060], 5:[2193], 11:[], 13:[1517],
              17:[439], 24:[2051], 29:[]}
    assert set(direct) | set(targets) == set(range(len(paths)))
    rules = {}
    for i, path in enumerate(paths):
        steps = [[q] for q in direct.get(i, [])]
        extra = []

        def visit(achievement):
            for oid in achievements[achievement]['objectiveIds']['Array']:
                if oid not in objectives:
                    extra.append("Objectif du succès à confirmer")
                    continue
                obj = objectives[oid]
                crit = obj['criterion'].replace('(', '').replace(')', '')
                if re.fullmatch(r'OA=\d+', crit):
                    visit(int(crit[3:]))
                elif re.fullmatch(r'Qf=\d+(\|Qf=\d+)*', crit):
                    group = [int(x[3:]) for x in crit.split('|')]
                    if group not in steps:
                        steps.append(group)
                else:
                    # Never infer a conversation, exchange or possession from journal text.
                    extra.append(fr.get(str(obj['nameId']), 'Condition supplémentaire'))

        if i in targets:
            visit(targets[i])
        if i == 5:
            visit(989)
            visit(991)
        if i == 29:
            visit(5222)
            visit(5933)
            extra.append('Confirmer la récupération du Dom de Pin')
        assert all(q in quests for step in steps for q in step)
        rules[path] = dict(steps=steps, extra=extra)
    save('journal.json', dict(quests=quests, rules=rules))


def supplies():
    items = []
    for category, group in [('resources', 'resource'), ('consumables', 'consumable')]:
        for obj in source(category, 'https://api.dofusdu.de/dofus3/v1/fr/items/'+category+'/all')['items']:
            icon = int(obj['image_urls']['icon'].split('/')[-1].split('-')[0])
            items.append([obj['ankama_id'], obj['name'], group, obj['level'], icon])
    features = descriptors(load(release+'items_images_64.tar.gz','icons.tar.gz'), items)
    save('supplies.json', items)
    (APP/'supplies.bin').write_bytes(features)


if __name__ == '__main__':
    journal()
    supplies()
