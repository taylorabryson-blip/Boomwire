/**
 * Build-your-own sandwich parts. Each part is a USDA SR Legacy row and the
 * typical amount one "unit" weighs (grams), the way people actually stack a
 * sandwich: bread counts as the pair of slices / one roll, meats and cheeses by
 * the slice, toppings by the usual handful, spreads by the tablespoon.
 */
export const SANDWICH_PARTS = {
  bread: { label: 'Bread', pick: 'one', items: [
    { key: 'white', name: 'White bread', id: 174924, unit: '2 slices', g: 58 },
    { key: 'wheat', name: 'Whole wheat', id: 172688, unit: '2 slices', g: 64 },
    { key: 'sourdough', name: 'Sourdough', id: 172675, unit: '2 slices', g: 64 },
    { key: 'rye', name: 'Rye', id: 172684, unit: '2 slices', g: 64 },
    { key: 'sub', name: 'Sub roll (6")', id: 172795, unit: '1 roll', g: 75 },
    { key: 'bun', name: 'Bun', id: 172796, unit: '1 bun', g: 44 },
    { key: 'bagel', name: 'Bagel', id: 174899, unit: '1 bagel', g: 105 },
    { key: 'wrap', name: 'Tortilla wrap', id: 167535, unit: '1 large (10")', g: 72 },
    { key: 'croissant', name: 'Croissant', id: 174987, unit: '1 croissant', g: 57 },
  ] },
  protein: { label: 'Meat & Protein', pick: 'many', items: [
    { key: 'turkey', name: 'Turkey', id: 172941, unit: 'slice', g: 14, start: 3 },
    { key: 'ham', name: 'Ham', id: 173864, unit: 'slice', g: 14, start: 3 },
    { key: 'roast_beef', name: 'Roast beef', id: 174570, unit: 'slice', g: 14, start: 3 },
    { key: 'chicken', name: 'Chicken breast', id: 171477, unit: 'oz', g: 28.35, start: 3 },
    { key: 'deli_chicken', name: 'Deli chicken', id: 173874, unit: 'slice', g: 14, start: 3 },
    { key: 'bacon', name: 'Bacon', id: 167914, unit: 'strip', g: 8, start: 3 },
    { key: 'salami', name: 'Salami', id: 174582, unit: 'slice', g: 10, start: 3 },
    { key: 'pepperoni', name: 'Pepperoni', id: 174575, unit: 'slice', g: 2, start: 10 },
    { key: 'tuna_salad', name: 'Tuna salad', id: 175160, unit: '¼ cup', g: 51, start: 2 },
    { key: 'egg', name: 'Fried egg', id: 173423, unit: 'egg', g: 46, start: 1 },
    { key: 'pb', name: 'Peanut butter', id: 172470, unit: 'tbsp', g: 16, start: 2 },
  ] },
  cheese: { label: 'Cheese', pick: 'many', items: [
    { key: 'american', name: 'American', id: 171290, unit: 'slice', g: 21, start: 1 },
    { key: 'cheddar', name: 'Cheddar', id: 170899, unit: 'slice', g: 21, start: 1 },
    { key: 'swiss', name: 'Swiss', id: 171251, unit: 'slice', g: 21, start: 1 },
    { key: 'provolone', name: 'Provolone', id: 170850, unit: 'slice', g: 21, start: 1 },
    { key: 'pepper_jack', name: 'Pepper jack', id: 170844, unit: 'slice', g: 21, start: 1 },
    { key: 'mozzarella', name: 'Mozzarella', id: 170845, unit: 'slice', g: 21, start: 1 },
  ] },
  veggies: { label: 'Veggies', pick: 'many', items: [
    { key: 'lettuce', name: 'Lettuce', id: 169248, unit: 'leaf', g: 8, start: 2 },
    { key: 'tomato', name: 'Tomato', id: 170457, unit: 'slice', g: 20, start: 2 },
    { key: 'onion', name: 'Onion', id: 170000, unit: 'slice', g: 14, start: 1 },
    { key: 'pickles', name: 'Pickles', id: 168558, unit: 'chip', g: 7, start: 4 },
    { key: 'spinach', name: 'Spinach', id: 168462, unit: 'handful', g: 15, start: 1 },
    { key: 'avocado', name: 'Avocado', id: 171705, unit: '¼ avocado', g: 34, start: 1 },
    { key: 'cucumber', name: 'Cucumber', id: 168409, unit: 'slice', g: 7, start: 4 },
    { key: 'jalapeno', name: 'Jalapeños', id: 168576, unit: 'slice', g: 3, start: 6 },
  ] },
  spreads: { label: 'Spreads & Sauces', pick: 'many', items: [
    { key: 'mayo', name: 'Mayo', id: 171009, unit: 'tbsp', g: 14, start: 1 },
    { key: 'mustard', name: 'Mustard', id: 172234, unit: 'tsp', g: 5, start: 2 },
    { key: 'ketchup', name: 'Ketchup', id: 168556, unit: 'tbsp', g: 17, start: 1 },
    { key: 'ranch', name: 'Ranch', id: 173592, unit: 'tbsp', g: 15, start: 1 },
    { key: 'honey_mustard', name: 'Honey mustard', id: 171043, unit: 'tbsp', g: 15, start: 1 },
    { key: 'bbq', name: 'BBQ sauce', id: 171827, unit: 'tbsp', g: 18, start: 1 },
    { key: 'butter', name: 'Butter', id: 173410, unit: 'tsp', g: 5, start: 2 },
    { key: 'jelly', name: 'Jelly', id: 169642, unit: 'tbsp', g: 20, start: 1 },
    { key: 'hummus', name: 'Hummus', id: 174289, unit: 'tbsp', g: 15, start: 2 },
  ] },
};

/** Name the sandwich the way people say it: "Turkey & Swiss on Sourdough". */
export function sandwichName(parts) {
  const meats = parts.filter((p) => p.group === 'protein').map((p) => p.name.replace(/^Fried /, '').replace(/ breast$/, ''));
  const cheese = parts.filter((p) => p.group === 'cheese').map((p) => p.name);
  const bread = parts.find((p) => p.group === 'bread');
  if (meats.length === 1 && meats[0] === 'Peanut butter' && parts.some((p) => p.key === 'jelly')) return `PB&J${bread ? ` on ${bread.name}` : ''}`;
  const main = [...meats, ...cheese].slice(0, 3);
  const what = main.length ? main.join(main.length === 2 ? ' & ' : ', ') : 'Veggie';
  const on = !bread ? '' : bread.key === 'wrap' ? ' Wrap' : ['sub', 'bun', 'bagel', 'croissant'].includes(bread.key) ? ` ${bread.name.replace(/ \(.*\)/, '')}` : ` on ${bread.name}`;
  return `${what}${on === ' Wrap' ? on : on || ' Sandwich'}`.replace(/^(.)/, (c) => c.toUpperCase());
}
