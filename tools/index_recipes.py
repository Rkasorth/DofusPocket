"""Export the same DOFUS 3.8.4.9 recipe IDs as the other local catalogues."""
from index_collections import source, save
import json
from index_gear import APP


def recipes():
    fr = source('fr')['entries']
    known = {row[0] for name in ('equipment', 'supplies')
             for row in json.loads((APP/(name+'.json')).read_text(encoding='utf8'))}
    rows = []
    for entry in source('recipes')['references']['RefIds']:
        data = entry['data']
        ids, counts = data['ingredientIds']['Array'], data['quantities']['Array']
        assert ids and len(ids) == len(counts) and set(ids) <= known
        assert all(n > 0 for n in counts)
        rows.append([data['resultId'], fr[str(data['resultNameId'])], list(zip(ids, counts))])
    assert len(rows) == len(set(r[0] for r in rows))
    save('recipes.json', sorted(rows))


if __name__ == '__main__':
    recipes()
