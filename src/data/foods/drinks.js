/**
 * Drinks, served the way people buy them: one bottle / can / stick.
 *
 * `src: 'label'` — numbers from the brand's US Nutrition Facts label (checked
 * against retailer listings, Nov 2026). Flavors differ slightly; the sheet says
 * so, and barcode scanning gives the exact bottle.
 * `src: 'usda'` — USDA SR Legacy row scaled to the container (per-100 g × grams).
 * Caffeine for USDA soda/energy/coffee rows comes from the brands' published
 * per-can amounts (`add`).
 * Every drink also counts its fluid toward today's water.
 *
 * Flavors: `flavors: [...]` = same label for every flavor (Gatorade, Prime…).
 * `variants: [{ flavor, n }]` = each flavor has its own label (Calypso).
 */
const OZ = 29.5735;
const fl = (oz) => Math.round(oz * OZ);

export const DRINK_CATEGORIES = [
  ['electrolyte', 'Electrolytes'], ['sports', 'Sports'], ['protein', 'Protein'], ['energy', 'Energy & Coffee'],
  ['juice', 'Juice & Smoothies'], ['soda', 'Soda'], ['milk', 'Milk'],
];

export const DRINKS = [
  // Lemonades (label per flavor; retailer Nutrition Facts, Nov 2026)
  { key: 'calypso', name: 'Calypso Lemonade', brand: 'Calypso', cat: 'juice', ml: fl(16), container: '16 fl oz bottle', src: 'label', variants: [
    { flavor: 'Original', n: { kcal: 210, protein: 0, carbs: 53, fat: 0, sugars: 53, sodium: 10, potassium: 40, calcium: 30 } },
    { flavor: 'Strawberry', n: { kcal: 220, protein: 0, carbs: 56, fat: 0, sugars: 53, sodium: 35 } },
    { flavor: 'Southern Peach', n: { kcal: 210, protein: 0, carbs: 53, fat: 0, sugars: 51, sodium: 0, potassium: 40 } },
    { flavor: 'Ocean Blue', n: { kcal: 200, protein: 0, carbs: 50, fat: 0, sugars: 50, sodium: 15, potassium: 40, calcium: 30 } },
    { flavor: 'Paradise Punch', n: { kcal: 220, protein: 0, carbs: 55, fat: 0, sugars: 55, sodium: 0, potassium: 50, calcium: 30 } },
    { flavor: 'Tropical Mango', n: { kcal: 220, protein: 0, carbs: 54, fat: 0, sugars: 54, sodium: 30 } },
    { flavor: 'Black Cherry', n: { kcal: 200, protein: 0, carbs: 49, fat: 0, sugars: 49, sodium: 0, potassium: 120, calcium: 20 } },
    { flavor: 'Tropic Tango', n: { kcal: 220, protein: 0, carbs: 55, fat: 0, sugars: 53, sodium: 5 } },
  ] },
  { key: 'calypso_light', name: 'Calypso Light Lemonade', brand: 'Calypso', cat: 'juice', ml: fl(16), container: '16 fl oz bottle', src: 'label',
    flavors: ['Original', 'Strawberry', 'Southern Peach', 'Ocean Blue'],
    n: { kcal: 5, protein: 0, carbs: 1, fat: 0, sugars: 0, sodium: 0, potassium: 130, calcium: 20 } },
  // Electrolytes / hydration
  { key: 'liquid_iv', name: 'Liquid I.V. Hydration Multiplier', brand: 'Liquid I.V.', cat: 'electrolyte', ml: fl(16), container: '1 stick in 16 fl oz water', src: 'label',
    n: { kcal: 45, protein: 0, carbs: 12, fat: 0, sugars: 11, sodium: 510, potassium: 370, vitC: 62, vitB6: 2.35 } },
  { key: 'lmnt', name: 'LMNT Electrolyte Drink Mix', brand: 'LMNT', cat: 'electrolyte', ml: fl(16), container: '1 stick in 16 fl oz water', src: 'label',
    n: { kcal: 5, protein: 0, carbs: 1, fat: 0, sugars: 0, sodium: 1000, potassium: 200, magnesium: 60 } },
  { key: 'pedialyte', name: 'Pedialyte Classic', brand: 'Pedialyte', cat: 'electrolyte', ml: 360, container: '12 fl oz serving', src: 'label',
    n: { kcal: 25, protein: 0, carbs: 7, fat: 0, sugars: 5, sodium: 390, potassium: 280 } },
  { key: 'electrolit', name: 'Electrolit', brand: 'Electrolit', cat: 'electrolyte', ml: fl(21), container: '21 fl oz bottle', src: 'label',
    n: { kcal: 130, protein: 0, carbs: 31, fat: 0, sugars: 30, sodium: 430, potassium: 487, calcium: 51, magnesium: 29 } },
  { key: 'electrolit_zero', name: 'Electrolit Zero', brand: 'Electrolit', cat: 'electrolyte', ml: fl(21), container: '21 fl oz bottle', src: 'label',
    n: { kcal: 0, protein: 0, carbs: 0, fat: 0, sugars: 0, sodium: 430, potassium: 487, calcium: 51, magnesium: 29 } },
  { key: 'prime', flavors: ['Ice Pop', 'Blue Raspberry', 'Tropical Punch', 'Lemon Lime', 'Grape', 'Meta Moon', 'Strawberry Watermelon', 'Cherry Freeze'], name: 'Prime Hydration', brand: 'Prime', cat: 'electrolyte', ml: 500, container: '16.9 fl oz bottle', src: 'label',
    n: { kcal: 25, protein: 0, carbs: 6, fat: 0, sugars: 2, sodium: 10, potassium: 700, magnesium: 124, vitB6: 3.4, vitB12: 4.8 } },
  { key: 'coconut_water', name: 'Vita Coco Coconut Water', brand: 'Vita Coco', cat: 'electrolyte', ml: 500, container: '16.9 fl oz carton', src: 'label',
    n: { kcal: 90, protein: 0, carbs: 24, fat: 0, sugars: 22, sodium: 35, potassium: 940, magnesium: 29 } },
  { key: 'vitaminwater', name: 'vitaminwater', brand: 'Glacéau', cat: 'electrolyte', ml: fl(20), container: '20 fl oz bottle', src: 'label',
    n: { kcal: 100, protein: 0, carbs: 27, fat: 0, sugars: 27, sodium: 0, vitC: 90, vitB6: 1.7, vitB12: 2.4, niacin: 16 } },
  { key: 'vitaminwater_zero', name: 'vitaminwater zero sugar', brand: 'Glacéau', cat: 'electrolyte', ml: fl(20), container: '20 fl oz bottle', src: 'label',
    n: { kcal: 0, protein: 0, carbs: 0, fat: 0, sugars: 0, sodium: 0, vitC: 90, vitB6: 1.7, vitB12: 2.4 } },
  // Sports drinks
  { key: 'gatorade', flavors: ['Cool Blue', 'Fruit Punch', 'Lemon-Lime', 'Orange', 'Glacier Freeze', 'Glacier Cherry', 'Lime Cucumber', 'Fierce Grape'], name: 'Gatorade Thirst Quencher', brand: 'Gatorade', cat: 'sports', ml: fl(20), container: '20 fl oz bottle', src: 'label',
    n: { kcal: 140, protein: 0, carbs: 36, fat: 0, sugars: 34, sodium: 270, potassium: 80 } },
  { key: 'powerade', flavors: ['Mountain Berry Blast', 'Fruit Punch', 'Lemon Lime', 'Grape', 'Orange', 'White Cherry'], name: 'Powerade', brand: 'Powerade', cat: 'sports', ml: fl(20), container: '20 fl oz bottle', src: 'label',
    n: { kcal: 130, protein: 0, carbs: 34, fat: 0, sugars: 34, sodium: 400, potassium: 130, vitC: 18, vitB12: 1.4 } },
  { key: 'powerade_zero', name: 'Powerade Zero', brand: 'Powerade', cat: 'sports', ml: fl(20), container: '20 fl oz bottle', src: 'usda', usda: 171923 },
  { key: 'bodyarmor', name: 'BODYARMOR SuperDrink', brand: 'BODYARMOR', cat: 'sports', ml: fl(16), container: '16 fl oz bottle', src: 'label',
    n: { kcal: 120, protein: 0, carbs: 29, fat: 0, sugars: 28, sodium: 30, potassium: 700, magnesium: 84, vitC: 90, vitB6: 3.4, vitB12: 4.8, niacin: 32 } },
  // Protein shakes
  { key: 'core_power_42', name: 'Core Power Elite (42 g)', brand: 'fairlife', cat: 'protein', ml: 414, container: '14 fl oz bottle', src: 'label',
    n: { kcal: 230, protein: 42, carbs: 9, fat: 3.5, satfat: 2, fiber: 2, sugars: 7, sodium: 260, potassium: 700, calcium: 900 } },
  { key: 'premier', name: 'Premier Protein Shake', brand: 'Premier Protein', cat: 'protein', ml: fl(11), container: '11 fl oz shake', src: 'label',
    n: { kcal: 160, protein: 30, carbs: 5, fat: 3, satfat: 0.5, sugars: 1, sodium: 210, potassium: 320, calcium: 650, vitC: 46, magnesium: 90 } },
  { key: 'choc_milk', name: 'Chocolate milk, reduced fat', brand: null, cat: 'protein', ml: fl(14), container: '14 fl oz bottle', src: 'usda', usda: 170880, density: 1.04 },
  // Energy & coffee
  { key: 'celsius', flavors: ['Sparkling Orange', 'Kiwi Guava', 'Sparkling Wild Berry', 'Sparkling Watermelon', 'Fuji Apple Pear', 'Peach Vibe', 'Arctic Vibe', 'Sparkling Grape Rush'], name: 'Celsius', brand: 'Celsius', cat: 'energy', ml: fl(12), container: '12 fl oz can', src: 'label',
    n: { kcal: 10, protein: 0, carbs: 0, fat: 0, sugars: 0, sodium: 5, calcium: 50, caffeine: 200, vitC: 60, vitB6: 2, vitB12: 6, niacin: 20 } },
  { key: 'red_bull', name: 'Red Bull', brand: 'Red Bull', cat: 'energy', ml: 250, container: '8.4 fl oz can', src: 'usda', usda: 173210, density: 1.04, add: { caffeine: 80 } },
  { key: 'red_bull_sf', name: 'Red Bull Sugarfree', brand: 'Red Bull', cat: 'energy', ml: 250, container: '8.4 fl oz can', src: 'usda', usda: 171870, add: { caffeine: 80 } },
  { key: 'monster', name: 'Monster Energy', brand: 'Monster', cat: 'energy', ml: fl(16), container: '16 fl oz can', src: 'usda', usda: 171935, density: 1.04, add: { caffeine: 160 } },
  { key: 'coffee', name: 'Coffee, black', brand: null, cat: 'energy', ml: fl(12), container: '12 fl oz cup', src: 'usda', usda: 171890, add: { caffeine: 140 } },
  // Juice & smoothies
  { key: 'naked_green', name: 'Naked Green Machine', brand: 'Naked', cat: 'juice', ml: 450, container: '15.2 fl oz bottle', src: 'usda', usda: 167796, density: 1.05 },
  { key: 'naked_mango', name: 'Naked Mighty Mango', brand: 'Naked', cat: 'juice', ml: 450, container: '15.2 fl oz bottle', src: 'usda', usda: 167795, density: 1.05 },
  { key: 'bolthouse_berry', name: 'Bolthouse Berry Boost', brand: 'Bolthouse Farms', cat: 'juice', ml: 450, container: '15.2 fl oz bottle', src: 'usda', usda: 167797, density: 1.05 },
  { key: 'oj', name: 'Orange juice', brand: null, cat: 'juice', ml: fl(12), container: '12 fl oz bottle', src: 'usda', usda: 167794, density: 1.04 },
  { key: 'apple_juice', name: 'Apple juice', brand: null, cat: 'juice', ml: fl(10), container: '10 fl oz bottle', src: 'usda', usda: 167771, density: 1.04 },
  // Soda
  { key: 'cola', name: 'Coca-Cola', brand: 'Coca-Cola', cat: 'soda', ml: fl(12), container: '12 fl oz can', src: 'label', n: { kcal: 140, protein: 0, carbs: 39, fat: 0, sugars: 39, sodium: 45, caffeine: 34 } },
  { key: 'cola_20', name: 'Coca-Cola', brand: 'Coca-Cola', cat: 'soda', ml: fl(20), container: '20 fl oz bottle', src: 'label', n: { kcal: 240, protein: 0, carbs: 65, fat: 0, sugars: 65, sodium: 75, caffeine: 57 } },
  { key: 'diet_coke', name: 'Diet Coke', brand: 'Coca-Cola', cat: 'soda', ml: fl(12), container: '12 fl oz can', src: 'label', n: { kcal: 0, protein: 0, carbs: 0, fat: 0, sugars: 0, sodium: 40, caffeine: 46 } },
  { key: 'sparkling', name: 'Sparkling water, unsweetened', brand: null, cat: 'soda', ml: fl(12), container: '12 fl oz can', src: 'label', n: { kcal: 0, protein: 0, carbs: 0, fat: 0, sugars: 0, sodium: 0 } },
  // Milk
  { key: 'whole_milk', name: 'Whole milk', brand: null, cat: 'milk', ml: fl(8), container: '1 cup (8 fl oz)', src: 'usda', usda: 171265, density: 1.03 },
  { key: 'milk_2', name: '2% milk', brand: null, cat: 'milk', ml: fl(8), container: '1 cup (8 fl oz)', src: 'usda', usda: 170870, density: 1.03 },
];
