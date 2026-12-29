<!--
Texts behind the i buttons, in English. notes.ko.md holds the same in Korean.

- A "## heading" must match a title in words.js to the letter.
- A blank line starts a new paragraph. The first paragraph is shown in bold.
- {name} takes a computed value. The names are listed in notes.js.
- After an edit: uv run python src/dashboard.py --page
-->

## Openings on Former Restaurant Sites

Of every 100 large cafes opened since 2021, {former} took over a site that had been a restaurant or cafe.

Within 200 m, a three-minute walk, the share rises to {former_200m}%, counting restaurants both closed and in business. Of all rural roadside points, only {roadside_200m}% have such a site within 200 m.

## Top 10% Score Hit Rate

{top10}% of new large cafes opened inside the 10% of roadside points that were rated most likely that year.

That is about six times what random picks would catch (10%). Scores use only data up to the year before each cafe opened.

## 5-Year Survival Rate of Top 5% Sites

Of the large cafes that opened on the highest-scoring 5% of points, this share still has a cafe there five years later.

Elsewhere the share is {kept_elsewhere}%, slightly higher. A high score does not mean that a cafe lasts longer.

## Opening Rate vs. Average

The redder the road, the more likely a large cafe is to open there.

Along the most likely 1% of roads, large cafes opened at {lift_top1} times the average rate.

Click a score band on the right to keep only roads at that level or higher. Brown dots are large cafes in business, white dots are closed ones.

## Score

How this place ranks among {points} points, set every 60 m along rural roads.

The score weighs the distance to land that has had a restaurant, to land that has had a cafe and to a main road, and how much water is in view.

It says how likely a large cafe is to open here, not how well it would do.

## Location Factors

Each of the four factors in the score on its own, ranked against all roadside points.

Restaurant History is the distance to the nearest land that has ever had a restaurant or cafe. Cafe History counts only land that has had a cafe. Main Road is the distance to the nearest road linking towns. Water View ranks how much river or lake is in sight against neighbors within 1 km.

## Matching Share by Factor

How the places large cafes chose differ from an ordinary roadside.

Restaurant History is the distance to the nearest land that has ever had a restaurant or cafe. Cafe History counts only land that has had a cafe. Main Road is the distance to the nearest road linking towns. Water View ranks how much river or lake is in sight against neighbors within 1 km.

Pick a place on the map and the conditions it meets are marked here.

## Prediction Score by Factor

Which information best tells where a new large cafe will open.

A score of {score} means that with 100 roadside points lined up from most to least likely, the places where cafes really opened stood around number {position} on average. The distance to land that has had a restaurant scores almost as high by itself, so it matters most of the four. Knowing only how close buildings are scores far lower.

## Opening Ratio at Top 20% Water Views

How often cafes chose a place whose water view is in the top 20% of its neighborhood, compared with chance.

For large cafes it is {view_large} times, which could still be luck. The gap from cafes smaller than 150 m² ({view_small} times) is clear.

## New Large Cafe Share by Score Band

Roadside points are sorted by score and cut into ten equal groups. The bars show in which group new large cafes opened.

{top10}% of new large cafes opened inside the 10% of roadside points that were rated most likely that year.

That is about six times what random picks would catch (10%). Scores use only data up to the year before each cafe opened.

## Prediction Score by Model

Four ways to guess where new large cafes open, put to the same test.

Seoul Accessibility picks places in order of how close Seoul is by car. Nearby Cafe Count picks places that already have many cafes. The Grid Model cuts the land into 300 m squares and uses 21 variables. The Location Model, the one used here, takes a point every 60 m along the road and uses only four.

## Prediction Score by Condition

Whether the model still helps when the question is harder.

Two of the scores compare each opening only with places much like it, in the same city or within 1 km. Sites Without Restaurant History covers only cafes on land that never had one. Cafe-Sparse Areas covers only areas that had two cafes or fewer within 2 km.

## New Large Cafes by Year

How many large cafes opened in rural Gyeonggi each year.

It counts cafes of 200 m² (about 2,150 sq ft) or more in towns and townships (eup and myeon), more than 300 m from any apartment block. Chains and cafes inside resorts or similar facilities are left out.

The count for {year} runs to {date}.

## 5-Year Survival Rate by Score Band

The share of places that still have a cafe five years after opening.

A change of owner or name still counts if a cafe opens again within a year. The highest-scoring group is, if anything, slightly lower.

The three intervals overlap, so this is hardly a real difference.

## All Large Cafes

All large cafes in rural Gyeonggi, whatever their score.

New Building Share is the share that opened in a building less than two years old.

## Median Area

The middle value when the large cafes are lined up by size.

Lot is the whole land the building stands on. Building is its total floor area, all levels added up. Cafe is the part registered as a cafe, and {cafe_sqm} m² is about {cafe_sqft} sq ft.
