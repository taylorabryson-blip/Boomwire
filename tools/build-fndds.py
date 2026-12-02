"""Build src/data/foods/usda-fndds.json from USDA FoodData Central FNDDS (survey foods).
FNDDS = the foods Americans actually report eating, incl. ~2,000 mixed and cultural dishes
(Mexican, Puerto Rican, Caribbean, soul food, Asian, Middle Eastern, African...) with real portions.
Public domain (CC0). Same row format as usda-sr-legacy.json:
[fdc_id, name, category_index, kcal, protein, carbs, fat, fiber, sugars, sodium, satfat, [[portion, grams]...]]
Usage: python3 tools/build-fndds.py /path/to/FoodData_Central_survey_food_csv_DIR
"""
import csv, json, sys, os
D = sys.argv[1]
r = lambda f: csv.DictReader(open(os.path.join(D, f), encoding='utf-8'))
cats = {row['wweia_food_category']: row['wweia_food_category_description'] for row in r('wweia_food_category.csv')}
foods = {row['fdc_id']: row for row in r('food.csv')}
NUT = {'208': 3, '203': 4, '205': 5, '204': 6, '291': 7, '269': 8, '307': 9, '606': 10}  # FNDDS uses nutrient numbers
vals = {}
for row in r('food_nutrient.csv'):
    i = NUT.get(row['nutrient_id'])
    if i is None: continue
    vals.setdefault(row['fdc_id'], {})[i] = float(row['amount'])
portions = {}
for row in r('food_portion.csv'):
    g = float(row['gram_weight'] or 0)
    desc = row['portion_description'].strip()
    if g <= 0 or not desc or desc.lower().startswith('quantity not specified'): continue
    portions.setdefault(row['fdc_id'], []).append((int(row['seq_num'] or 0), desc[:60], round(g, 1)))
cat_list = []; cat_idx = {}
out = []
SKIP = ('Milk, human', 'Infant formula', 'Baby food')
for fid, f in foods.items():
    name = f['description'].strip()
    if name.startswith(SKIP) or 'baby food' in name.lower() or name.lower().startswith('baby toddler'): continue
    v = vals.get(fid, {})
    if 3 not in v: continue
    c = cats.get(f['food_category_id'], 'Other')
    if c not in cat_idx: cat_idx[c] = len(cat_list); cat_list.append(c)
    rnd = lambda x, n=1: None if x is None else round(x, n)
    ps = [[d, g] for _, d, g in sorted(portions.get(fid, []))][:8]
    out.append([int(fid), name, cat_idx[c], rnd(v.get(3), 0), rnd(v.get(4)), rnd(v.get(5)), rnd(v.get(6)), rnd(v.get(7)), rnd(v.get(8)), rnd(v.get(9), 0), rnd(v.get(10)), ps])
out.sort(key=lambda x: x[1].lower())
json.dump({'source': 'USDA FoodData Central, FNDDS survey foods (2024-10-31). Public domain (CC0).', 'per': '100 g', 'categories': cat_list, 'foods': out},
          open('src/data/foods/usda-fndds.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(len(out), 'foods,', len(cat_list), 'categories')
