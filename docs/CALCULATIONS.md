# Calculation Register

Every statistic the app shows is listed here with its definition, its formula,
its provenance and the test that covers it. A statistic may not ship without
an entry. Implementations live in `src/engines/calculations/`.

## Hydration (`hydration.js`)

| ID | Statistic | Definition / formula | Provenance | Missing data | Test |
|---|---|---|---|---|---|
| H1 | Daily total | Σ `amountMl` of non-deleted entries whose `date` = day | Recorded | 0 (no entries means nothing recorded) | `hydration H1` |
| H2 | Daily average | Mean of H1 over **logged days only** (≥ 1 entry) in the window | Recorded (derived) | `null` → shown as "—"; unlogged days are excluded, not counted as zero | `hydration H2` |
| H3 | Goal progress | H1 ÷ user goal. Not clamped; the ring caps visually at 100 % | Recorded vs. user target | `null` when no goal is set | `hydration H3/H4` |
| H4 | Days meeting goal | Count of logged days where H1 ≥ goal | Recorded (derived) | `null` without a goal | `hydration H3/H4` |
| H5 | Probable double log | Same amount (±5 %) tapped within 3 min, or any amount within 45 s, asks “Already logged this?” before adding. Drinks logged at an earlier time skip the check. Every entry keeps its time | Recorded | No prompt when nothing recent | `v10 H5` |

The goal is a **user-chosen target**. Hercules does not calculate a
"required" water intake, because needs vary with body size, climate and activity.

## Unit constants (`utils/units.js`)

| Constant | Value | Source |
|---|---|---|
| ml per US fl oz | 29.5735295625 (exact) | NIST Handbook 44, Appendix C |
| kg per lb | 0.45359237 (exact) | International Yard and Pound Agreement (1959) |
| cm per inch | 2.54 (exact) | International Yard and Pound Agreement (1959) |

## Training (`engines/training/metrics.js`)

| ID | Statistic | Definition / formula | Provenance |
|---|---|---|---|
| T1 | Set volume load | weight × reps (0 if either missing) | Recorded |
| T2 | Workout volume | Σ T1 over **completed** sets | Recorded |
| T3 | Fractional sets per muscle | each completed set credits primary muscles 1.0, secondary 0.5 | Estimate |
| T4 | Training days | distinct dates with ≥1 completed workout | Recorded |
| T5 | Estimated 1RM | Epley (1985): w × (1 + reps/30); reps=1 → w; only 1–12 reps | Estimate |
| T6 | Exercise history | per completed workout: sets, best e1RM, top weight, volume | Recorded |
| T7 | Personal records | heaviest set, most reps, longest hold, best volume; best e1RM (Estimate) | Recorded / Estimate |
| T8 | e1RM trend | best e1RM latest − first session (≥2 points) | Estimate |

Volume load is a workload measure — never labelled as muscle growth.

## Anatomy heat map (`engines/anatomy/workload.js`) — all Estimates

| ID | Mode | Definition |
|---|---|---|
| A1 | Recent | T3 weighted by recency: × 0.5^(days ago / 3.5) |
| A2 | Volume | T1 × contribution (1 / 0.5), summed over range |
| A3 | Exercises | distinct exercises performed × contribution |
| A4 | Frequency | days a muscle was trained (contribution ≥ 0.5) ÷ weeks in range |

Colors are normalized to the most-worked muscle in view. Never presented as measured activation or growth.

## Kratos planner (`engines/coach/planner.js`)

| ID | Rule |
|---|---|
| K1 | Free windows = [wake + 30 min, bed − 90 min] minus commitments padded by 30 min; explicit free blocks restrict a day |
| K2 | Slot = start closest to preference target (morning earliest, midday 12:00, evening 18:00, any 17:30), snapped to 15 min |
| K3 | Days = best-scoring combination; consecutive days −0.6, three in a row −1.5 |
| K4 | Splits: 1–3 Full Body · 4 Upper/Lower · 5 U/L/Push/Pull/Legs · 6 PPL×2; ≥1 rest day; beginners ≤ 4 days; exercises filtered by owned gear |
| K5 | Meal ~2 h before (snack 30–60 min before if earlier than wake + 30), protein meal within ~2 h after; nutrition start = next Monday |

Users under ~19 (by birth year) never receive restrictive nutrition advice. Kratos gives no calorie numbers until Phase 5 targets exist.

## Phone alarms (`engines/coach/alarms.js`)
| K6 | Per day: wake time; pre-workout meal/snack time from K5; a heads-up `lead` minutes (your workout reminder setting, default 30) before each session. Delivered to the Clock app through the user’s “Hercules Alarms” shortcut (Create Alarm) |

| K7 | Diet-only plan: no sessions; breakfast 30 min after waking, dinner ≥ 3 h before bed (at most 11 h after breakfast), lunch midway (rounded to 15 min). Meal times feed alarms and calendar |
| K8 | You can move or skip sessions. Moving onto a day that has a session swaps them; duration is kept; meal timing (K5) is recomputed. “This week” changes keep a backup that is restored after Sunday; “every week” changes are pins (focus + the day Cratos originally planned) re-applied after every re-plan. Overlaps with commitments are warned, never blocked |
| K9 | Exercise selection: each session focus is an ordered list of slots (squat, hinge, horizontal/vertical push and pull, lunge, isolation groups, core, power, finisher), each a filter over the full library limited to the user's gear. Candidates are scored on staple status, how well the equipment suits the style, difficulty vs experience, a specialty-gear penalty, and −4 if already used that week. A deterministic jitter rotates accessories weekly and main lifts every 4 weeks. Focus areas add a slot; Athletic adds power first and a finisher, Lean adds a finisher; Strength trims accessories. The slot count comes from session length. Rep and rest schemes are a convention (STYLE_SCHEMES), not a guaranteed outcome |
| K10 | Week edits (up to 12 weeks ahead; chat understands “next week”, “in N weeks”, “the week after next”, “Dec 18”, “12/18”): every session has a stable id. The plan stores Cratos' base week (plus “every week” pins) and a list of edits (move / skip / add) tagged with the Monday of the week they apply to. This week = base + this week's edits; past weeks' edits are dropped, next week's are kept. Re-planning (new schedule, “I'm busy”) rebuilds the base and replays pins and edits, so moves survive. Suggested times avoid busy blocks (±15 min) and sleep. Reminders: weekly from the base with `except` dates for every edited week ahead, plus dated one-offs for moved/added sessions. Calendar export: weekly events with EXDATE for changed weeks plus one-off events |

## Schedule parser rules (`engines/coach/parser.js`)
Bare times in a range: start 7–11 → AM, 12 → noon, 1–4 → PM, 5–6 → AM; the end is the first matching clock time after the start. Every assumption is echoed back to the user.

## Nutrition (`engines/nutrition/nutrition.js`)
Food values come from USDA FoodData Central SR Legacy (per 100 g, public domain, labelled *Verified*), Open Food Facts (labelled *Community*) or the user (*Your entry*). Nothing is invented.

| ID | Rule |
|---|---|
| N1 | servings = (portion grams × quantity) ÷ basis grams; without gram weights, servings = quantity |
| N2 | entry nutrients = basis nutrients × servings; day totals sum non-deleted entries |
| N3 | macro % of energy uses 4 / 4 / 9 kcal per g (protein / carbs / fat) |
| N4 | Mifflin-St Jeor BMR = 10·kg + 6.25·cm − 5·age + 5 (male) / −161 (female) / −78 (unspecified, midpoint) |
| N5 | TDEE = BMR × activity (1.2 / 1.375 / 1.55 / 1.725 / 1.9). Goals (`data/goals.js`): Bulk +10 % (protein 1.8 g/kg), Dirty Bulk +20 % (1.8), Recomp −5 % (2.2), Cut −15 % (2.0), Performance +5 % (1.6), Maintain/Consistency 0 (1.4); never below BMR. Training builds muscle on every goal; the goal sets what body weight does. Under 19: Cut and Recomp are treated as Maintain, Dirty Bulk as Bulk, and never below TDEE. Fat 27.5 % of kcal, carbs = remainder, fiber 14 g / 1,000 kcal. Labelled *Estimate* (±10 % or more) |
| N6 | Daily summaries flag unlogged days instead of counting them as zero |
| N7 | Averages divide by logged days only |
| N8 | Adherence: calorie day = within ±10 % of target; protein day = ≥ target |

| N9 | Water target = max(1.5 L, 35 mL × kg) + 500 mL on planned training days, rounded to 50 mL (imperial: nearest 4 oz). A user-set goal overrides it. Estimate |
| N10 | Spoken/typed meals are split on commas, “and”, “with”, “plus”; each item → quantity (digits, fractions, words like “two”, “half”), unit (cup, tbsp, oz, g, slice, scoop…), size (small–jumbo) and food words |
| N12 | Food suggestions: groups ranked by need. Before training (≤ 2 h) quick low-fat carbs ≈ 0.5 g/kg (20–60 g); after training protein + carbs; foods you log 2+ times that fit the biggest gap; protein to close the gap at ≈ 0.4 g/kg per sitting (20–50 g); easy calories on a bulk (≥ 400 kcal left); fiber when ≥ 8 g short; quick-energy sugar foods when there’s room; light options only once targets are met. Nutrition facts are USDA SR Legacy (PB&J summed from USDA bread, peanut butter and jelly). Conventions, not guarantees |
| N13 | Drinks are logged per container (bottle / can / stick + water). Label drinks use the brand’s US Nutrition Facts (checked against retailer listings, Nov 2026; flavors vary slightly). Generic drinks use USDA SR Legacy per 100 g × container mL × density (1.00–1.05). Caffeine for USDA soda, energy and coffee rows uses the brand’s published per-can amount (brewed coffee ≈ 140 mg / 12 fl oz, an approximation). The container’s fluid is added to the day’s water and linked to the food entry; deleting the entry removes both. Your own drinks: label values per serving × servings per bottle |
| N14 | Fuel nudges: checkpoints 12:30 / 16:30 / 19:30 expect 30 / 55 / 80 % of the calorie target; a nudge fires only if intake is below 85 % of that share. Hitting calories on ≤ 3 of the last 7 logged days (≥ 3 logged) adds 10:30 (15 %) and 14:30 (45 %) and a “comeback” tone. Protein nudge at 18:00 if below 90 % of 65 % of the target and ≥ 20 g left. Cut/Recomp: no calorie-pace nudges; one 20:00 nudge if under 60 % of target (very low intake costs muscle). Targets hit → remaining nudges cancelled and an in-app celebration. Delivered by the push server with the app closed |
| N16 | Spoken/typed food: a free AI first splits messy speech into items (qty, unit, size, food, brand); offline or unsure → built-in parser. Each item resolves in order: your history & foods → built-in foods (drinks by flavor, snacks, fast food, combos; every spoken word must be in the name) → USDA → Open Food Facts brands when USDA doesn't contain every word. Branded items default to one bottle/package/serving |
| N17 | Sandwich builder: USDA rows × typical part weights (bread pair 58–64 g, deli slice 14 g, cheese slice 21 g, bacon strip 8 g, mayo tbsp 14 g…), summed per sandwich |
| N18 | Home cooking (`data/foods/home-cooking.js`): dishes by the names people say, each mapped to a USDA FNDDS/SR row (or summed USDA parts for plates like smothered chicken, ribs with sauce, the Indiana pork tenderloin sandwich, chicken and waffles) with a realistic default portion. Searched first; one-tap picks per meal for the food styles you choose. Sugar cream pie uses USDA custard pie (closest match, marked approx.) |
| N15 | Dirty Bulk Ideas (≥ 500 kcal left on Dirty Bulk): fast-food items and combos summed from USDA rows (e.g. drive-thru run = double cheeseburger 165 g + medium fries 117 g + 16 oz vanilla shake 333 g), combos first, then the item closest to 60 % of what's left. Snacks: chosen to fit the calories left; on a cut never sweets, lowest calorie first; on a bulk most calories first |
| N11 | Portions: mass units convert exactly; household units use that food’s USDA measure; size words pick that measure; otherwise one typical unit (medium → large → piece → serving). Eggs default to large. Unmatched portions are marked *est.* |
| N12 | Suggestions: foods you already log (plus a few lean staples), ranked by protein per kcal when > 10 g protein remains, sized to your usual portion but never above 90 % of the calories left |

Manual targets (Nutrition → Targets → Manual) override N5 entirely. Food items said without a number use your last portion of that food (“your usual”).

## Cratos AI (`services/brain.js`, `supabase/functions/hercules-coach`)
| ID | Rule |
|---|---|
| C1 | App actions (moving, skipping, adding sessions, schedule changes, plan rebuilds) are handled by exact rules (K10). Everything else goes to a free, keyless language model (Pollinations) with a short summary of the person's profile, goal, today's food and water, last 7 days of calorie hits, this week's plan and recent workouts |
| C2 | Before answering, the server looks up the question on Wikipedia (article summaries, one search per part of the question) and DuckDuckGo when reachable, and passes today's date; the model is told to trust those over its memory for recent events and to say when it isn't sure. Only sources whose title appears in the answer are shown |
| C3 | Order: the phone asks the model directly (its own free quota) → the server asks → built-in rules. Offline always uses the rules. Nothing is stored on the server |
| C4 | Under-19 users: the context tells the model never to suggest dieting or fat-loss tricks |
| C5 | Progress photos stay on the phone; the model receives only the body part, photo count and the question (the free model can't see images, and is told so) |

## Sleep (`engines/recovery/sleep.js`)
| ID | Rule |
|---|---|
| S1 | Best evidence first. **Apple Health** (iPhone Sleep Schedule time in bed, or Apple Watch sleep) via the “Hercules Sleep” shortcut: first non-awake sample start → last sample end. Otherwise an **estimate**: asleep = later of scheduled bedtime and your last use of Hercules last night, plus 15 min sleep-onset latency (typical 10–20 min); woke = scheduled wake time, or your first open this morning if earlier. Times you set yourself always win and are never overwritten by an import. App-use moments stay on the phone (3 days) |

## Comparisons & recovery (`engines/analytics/compare.js`)
| ID | Rule |
|---|---|
| P1 | change(cur, prev) = {delta, pct}; pct is null when prev is 0 or missing |
| P2 | Week vs last week: sessions, completed sets, volume (kg × reps), average logged kcal and protein |
| P3 | A metric with no data in either week shows "—", never 0 % |
| R1 | Readiness 0–100 = mean of available normalized inputs (sleep hours vs 8 h, quality, energy, inverted soreness and stress); needs ≥ 2 inputs, else no score |

## W1–W4 — Weight trend vs goal (v0.12.6)

`src/engines/body/weight-trend.js`

- **W1 Trend weight.** One reading per day (last wins). trend ← trend + (1 − 0.9^days) × (reading − trend):
  10% per day, adjusted for gaps between weigh-ins (Hacker's Diet style). Water and food swing the scale
  1–2 kg; the trend shows the real direction.
- **W2 Weekly rate.** Least-squares slope of the trend over the last 28 days × 7. Needs ≥ 3 weigh-ins spread
  over ≥ 7 days, otherwise "Building trend".
- **W3 Goal pace** (% of trend weight per week): Bulk +0.25…+0.5, Dirty Bulk +0.5…+1.0, Performance 0…+0.25,
  Recomp −0.25…+0.1, Cut −1.0…−0.5, Maintain/Consistency ±0.15. Status: On pace / Too slow / Too fast /
  Wrong way (Creeping up / Dropping for hold goals); rates within 0.02%/wk of the lane count as on pace.
- **W4 Calorie nudge.** ≈ (lane midpoint − rate) kg/wk × 7,700 kcal/kg ÷ 7, rounded to 50, capped ±500,
  hidden under 100. Labelled as an estimate. Projection = trend + rate × weeks (lane midpoint if no rate yet).

## V1–V3 — Snap a meal (v0.13.0)

`src/services/vision/` · built by `tools/build-vision.py` · on-device, nothing uploaded.

- **Model.** Microsoft TinyCLIP-ViT-61M-32 (LAION-400M), MIT licence. Image encoder exported to ONNX with int8
  MatMul weights (68 MB; same accuracy as fp32 on our tests), run with ONNX Runtime Web (WebAssembly, 1 thread,
  ~0.15 s per look). Apple's MobileCLIP was evaluated first but its weights are licensed for research only.
- **V1 Labels.** 559 food names (`tools/vision-labels.txt` + every home-cooking dish), embedded once with the
  text encoder (average of 3 prompts), shipped as int8 vectors. A generic name ≥ 0.935 cosine to a home dish
  resolves to that dish; names ≥ 0.88 are look-alike neighbours. Score = softmax(50 × cosine) incl. 22 "not food" names.
- **V2 Looking.** Whole photo (letterboxed, 224 px, CLIP normalisation) + 3×3 grid of half-size squares = 10 looks.
- **V3 Picking.** Food-only scores pooled over neighbours. Confident: whole photo's top 3 at ≥ 30 %, or a mostly-food
  square's top at ≥ 25 % (× 0.9); stop below 30 % of the best. Otherwise the most-voted food (each look adds its
  top two) is the best guess. The best is listed; up to 4 more are "Also on the plate?" chips (extra finds were
  mostly wrong when auto-added). "No food" only when every look is > 60 % not-food. On the app's 62 home-dish
  photos the first guess is right ~71 % (in the top 3 ~84 %); on mixed plates built from them the first guess
  is right ~70–80 % and other foods often appear among the chips. Portions: the dish's default (1 thigh, 1 cup…).

## N19 — USDA Branded Foods (v0.13.0)

`src/services/nutrition/branded-db.js` · built by `tools/build-branded.py` · USDA FoodData Central Branded
Foods, April 2025 (CC0). 451,927 US products (not discontinued, with calories, protein, carbs and fat; one per
barcode, newest label wins). Nutrients per 100 g / 100 ml as on the label panel; serving from the label.
Search: every word must match (last as a prefix); rank by fewest extra words, brand named, the head noun
(last word) matching, having a serving. Barcode: own foods → USDA Branded → Open Food Facts.

## Rules for future phases

- Energy expenditure (Phase 5) uses a published equation (Mifflin-St Jeor is the
  default candidate), cites it, labels results *Estimate* and states its error range.
  For users still growing, targets avoid aggressive deficits or surpluses.
