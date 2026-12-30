#!/usr/bin/env python3
"""Build the USDA Branded Foods database for Hercules (v0.13).

Source: USDA FoodData Central, Branded Foods (April 2025), public domain (CC0).
Label nutrition from manufacturers (GDSN / Label Insight), with UPC barcodes.

Output (assets/foods-db/v1/), fetched by the phone a piece at a time:
  meta.json            counts, nutrient order, shard sizes
  d/<n>.json           items, 2,000 per shard: [id, name, brand, kcal, protein, carbs, fat,
                       fiber, sugars, sodium, satfat, servingGrams, servingLabel, gtin, liquid]
                       (nutrients per 100 g or 100 ml, like the USDA label panel data)
  i/<abc>.json         search index by the first three letters of a word: {word: [item numbers]}
  b/<nnn>.json         barcode index by the last three digits: {gtin: item number}
Kept: US market, not discontinued, has calories; one item per barcode (newest wins).
"""
import csv, json, os, re, sys, collections

csv.field_size_limit(10**9)
SRC = os.environ.get('FDC_DIR', '/home/claude/dl/fdc/FoodData_Central_branded_food_csv_2025-04-24')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'foods-db', 'v1')
SHARD = 2000
NUT = {'1008': 0, '1003': 1, '1005': 2, '1004': 3, '1079': 4, '2000': 5, '1093': 6, '1258': 7}
KCAL_ALT = {'2047', '2048'}  # Atwater energy when 1008 is missing

def rows(name):
    with open(os.path.join(SRC, name), newline='', encoding='utf-8') as f:
        yield from csv.DictReader(f)

print('branded_food.csv…', file=sys.stderr)
meta = {}
for r in rows('branded_food.csv'):
    if r['discontinued_date'] or (r['market_country'] and r['market_country'] != 'United States'):
        continue
    meta[r['fdc_id']] = r
print(len(meta), 'branded rows', file=sys.stderr)

print('food.csv…', file=sys.stderr)
desc = {}
for r in rows('food.csv'):
    if r['fdc_id'] in meta:
        desc[r['fdc_id']] = r['description']

print('food_nutrient.csv…', file=sys.stderr)
nut = {}
alt = {}
for r in rows('food_nutrient.csv'):
    fid = r['fdc_id']
    if fid not in meta:
        continue
    n = r['nutrient_id']
    if n in NUT:
        try:
            nut.setdefault(fid, [None] * 8)[NUT[n]] = float(r['amount'])
        except ValueError:
            pass
    elif n in KCAL_ALT:
        try:
            alt[fid] = float(r['amount'])
        except ValueError:
            pass

SMALL = {'and', 'or', 'of', 'with', 'in', 'a', 'the', 'for', 'oz', 'fl', 'lb', 'g', 'ml', 'ct', 'pk'}
def tidy(s):
    s = re.sub(r'\s+', ' ', (s or '').strip())
    if not s:
        return ''
    letters = [c for c in s if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.6:  # SHOUTING → Title Case
        words = []
        for i, w in enumerate(s.lower().split(' ')):
            words.append(w if (i and w in SMALL) else w[:1].upper() + w[1:])
        s = ' '.join(words)
    return s

best = {}
for fid, m in meta.items():
    v = nut.get(fid)
    if not v:
        continue
    if v[0] is None:
        v[0] = alt.get(fid)
    if v[0] is None or v[1] is None or v[2] is None or v[3] is None:
        continue
    if not (0 <= v[0] <= 950):
        continue
    gtin = re.sub(r'\D', '', m['gtin_upc'] or '')
    key = gtin or f'id{fid}'
    if key in best and best[key][1]['modified_date'] >= m['modified_date']:
        continue
    best[key] = (fid, m, v, gtin)
print(len(best), 'unique products', file=sys.stderr)

items = []
for fid, m, v, gtin in best.values():
    name = tidy(desc.get(fid, ''))
    brand = tidy(m['brand_name'] or m['brand_owner'])
    if not name:
        continue
    if brand and name.lower().startswith(brand.lower() + ' '):
        name = name[len(brand) + 1:]
    unit = (m['serving_size_unit'] or '').lower()
    try:
        sg = round(float(m['serving_size']), 1)
    except ValueError:
        sg = None
    liquid = 1 if unit in ('ml', 'mlt') else 0
    if unit not in ('g', 'grm', 'ml', 'mlt'):
        sg = None
    label = re.sub(r'\s+', ' ', (m['household_serving_fulltext'] or '').strip())[:40]
    r1 = lambda x: None if x is None else round(x, 1)
    items.append([int(fid), name[:90], brand[:40], r1(v[0]), r1(v[1]), r1(v[2]), r1(v[3]), r1(v[4]), r1(v[5]), r1(v[6]), r1(v[7]), sg, label, gtin, liquid])

items.sort(key=lambda x: (x[2].lower(), x[1].lower()))
os.makedirs(os.path.join(OUT, 'd'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'i'), exist_ok=True)
os.makedirs(os.path.join(OUT, 'b'), exist_ok=True)
for k in range(0, len(items), SHARD):
    with open(os.path.join(OUT, 'd', f'{k // SHARD}.json'), 'w') as f:
        json.dump(items[k:k + SHARD], f, separators=(',', ':'), ensure_ascii=False)

WORD = re.compile(r"[a-z0-9]+")
SKIP = {'inc', 'llc', 'co', 'corp', 'ltd', 'company', 'the', 'and', 'of', 'with', 'in', 'a', 'an', 'oz', 'fl', 'ct', 'lb', 'pk', 'usa', 'us'}
idx = collections.defaultdict(lambda: collections.defaultdict(list))
for n, it in enumerate(items):
    seen = set()
    for w in WORD.findall(f'{it[1]} {it[2]}'.lower().replace("'", '')):
        if len(w) < 2 or w in seen or w in SKIP or w.isdigit():
            continue
        seen.add(w)
        idx[w[:3]][w].append(n)
for p, words in idx.items():
    with open(os.path.join(OUT, 'i', f'{p}.json'), 'w') as f:
        json.dump(words, f, separators=(',', ':'))

bc = collections.defaultdict(dict)
for n, it in enumerate(items):
    g = it[13]
    if g:
        g = g.lstrip('0') or '0'
        bc[g[-3:].zfill(3)][g] = n
for p, m in bc.items():
    with open(os.path.join(OUT, 'b', f'{p}.json'), 'w') as f:
        json.dump(m, f, separators=(',', ':'))

json.dump({'source': 'USDA FoodData Central, Branded Foods (April 2025). Public domain (CC0).', 'count': len(items), 'shard': SHARD,
           'fields': ['id', 'name', 'brand', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugars', 'sodium', 'satfat', 'servingGrams', 'servingLabel', 'gtin', 'liquid']},
          open(os.path.join(OUT, 'meta.json'), 'w'))
print(len(items), 'items written', file=sys.stderr)
