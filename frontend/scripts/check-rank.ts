// A quick, dependency-free ordering check for the recommendation engine.
// Run it with: node_modules/.bin/esbuild scripts/check-rank.ts --bundle --platform=node --format=esm --outfile=/tmp/check-rank.mjs && node /tmp/check-rank.mjs
import { rankKeepingSeen, recommendVehicles, scoreVehicle } from "../lib/rank";
import { affinity, buildProfile, priceFit } from "../lib/profile";
import { carFeatures } from "../lib/recommender";
import type { Taste } from "../lib/taste";
import type { Vehicle } from "../lib/types";

let failures = 0;
function check(label: string, ok: boolean, detail?: unknown) {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${ok ? "" : `\n      ${JSON.stringify(detail)}`}`);
}

function car(partial: Partial<Vehicle> & { id: string; make: string; model: string }): Vehicle {
  return {
    sellerId: "s",
    year: 2022,
    priceRwf: 10_000_000,
    condition: "used",
    fuel: "Petrol",
    images: [],
    status: "active",
    views: 0,
    favoritesCount: 0,
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

const pool: Vehicle[] = [
  car({ id: "cheap-used-petrol", make: "Toyota", model: "Vitz", priceRwf: 4_000_000, fuel: "Petrol", condition: "used" }),
  car({ id: "cheap-used-diesel", make: "Toyota", model: "Hilux", priceRwf: 18_000_000, fuel: "Diesel", condition: "used" }),
  car({ id: "value-used-electric", make: "Nissan", model: "Leaf", priceRwf: 12_000_000, fuel: "Electric", condition: "used" }),
  car({ id: "new-electric", make: "BYD", model: "Atto 3", priceRwf: 45_000_000, fuel: "Electric", condition: "new" }),
  car({ id: "premium-used-electric", make: "Tesla", model: "Model 3", priceRwf: 55_000_000, fuel: "Electric", condition: "used" }),
  car({ id: "luxury-new-electric", make: "Mercedes", model: "EQS", priceRwf: 95_000_000, fuel: "Electric", condition: "new" }),
  car({ id: "new-petrol", make: "Suzuki", model: "Swift", priceRwf: 25_000_000, fuel: "Petrol", condition: "new" }),
];

const taste = (partial: Partial<Taste>): Taste => ({
  version: 1,
  condition: "used",
  fuels: ["Electric"],
  order: "price_desc",
  at: "",
  ...partial,
});

// Rich buyer who only wants electric: the chosen electric cars come first,
// dearest first inside the premium league.
const rich = taste({});
const richOrder = recommendVehicles(pool, rich).map((c) => c.id);
check("rich electric: matches lead", richOrder.slice(0, 2).every((id) => id.includes("electric")), richOrder);
check("rich electric: dearest match first", richOrder[0] === "premium-used-electric" || richOrder[0] === "luxury-new-electric", richOrder);
check("rich electric: never hides a car", new Set(richOrder).size === pool.length, richOrder);

// Value buyer: cheap cars lead even when the fuel matches.
const value = taste({ fuels: [], order: "price_asc" });
const valueOrder = recommendVehicles(pool, value).map((c) => c.id);
check("value buyer: cheapest first", valueOrder[0] === "cheap-used-petrol", valueOrder);
check(
  "value buyer: affordable before expensive",
  valueOrder.indexOf("cheap-used-petrol") < valueOrder.indexOf("luxury-new-electric"),
  valueOrder,
);

// New-car buyer: every new car ranks above every used one.
const newBuyer = taste({ condition: "new", fuels: ["Electric"], order: "price_desc" });
const newOrder = recommendVehicles(pool, newBuyer).map((c) => c.id);
const firstUsed = newOrder.findIndex((id) => id.startsWith("premium-used") || id.startsWith("cheap-used") || id.startsWith("value-used"));
const lastNew = Math.max(newOrder.indexOf("new-electric"), newOrder.indexOf("luxury-new-electric"), newOrder.indexOf("new-petrol"));
check("new buyer: new cars lead", lastNew < firstUsed, newOrder);

// Same make repeated many times must not fill the top three slots.
const repetition = Array.from({ length: 6 }, (_, i) =>
  car({ id: `toyota-${i}`, make: "Toyota", model: `Model ${i}`, priceRwf: 50_000_000 + i * 1_000_000, fuel: "Electric" }),
).concat([car({ id: "other", make: "Kia", model: "EV6", priceRwf: 48_000_000, fuel: "Electric" })]);
const spread = recommendVehicles(repetition, rich).map((c) => c.make);
// With only two makes in the pool the runs cannot be perfect, but the other
// make must still be pulled up into the top three instead of sitting last.
check("diversity: another make appears near the top", spread.indexOf("Kia") < 3, spread);

// Popularity and freshness lift two otherwise equal cars.
const plain = car({ id: "plain", make: "Kia", model: "Sportage", priceRwf: 55_000_000, fuel: "Electric" });
const popular = car({ id: "popular", make: "Kia", model: "Sportage", priceRwf: 55_000_000, fuel: "Electric", views: 900, favoritesCount: 6 });
const favOrder = recommendVehicles([plain, popular], rich).map((c) => c.id);
check("engagement: the car people look at leads", favOrder[0] === "popular", favOrder);

const base = { actions: { lessLike: [], mutedTopics: [], priceInterest: [], favoriteSellers: [], saved: [], reported: [], weights: {}, feedback: [] }, model: { version: 1 as const, bias: 0, weights: {}, events: [], trainedAt: "", steps: 0 }, trained: false };
check(
  "score is finite for a car without fuel or views",
  Number.isFinite(scoreVehicle(car({ id: "bare", make: "Fiat", model: "500", fuel: undefined }), rich, base)),
);

// The whole loaded list is ranked, not one batch at a time: a strong car that
// arrives on a later page climbs above the weaker unseen cars from the first,
// while the cards already scrolled past keep their places.
const firstPage = [
  car({ id: "unseen-weak-a", make: "Toyota", model: "Vitz", priceRwf: 30_000_000, fuel: "Petrol", condition: "used" }),
  car({ id: "read-weak", make: "Toyota", model: "Corolla", priceRwf: 28_000_000, fuel: "Petrol", condition: "used" }),
  car({ id: "read-good", make: "Kia", model: "EV6", priceRwf: 60_000_000, fuel: "Electric", condition: "used" }),
  car({ id: "unseen-weak-b", make: "Suzuki", model: "Swift", priceRwf: 26_000_000, fuel: "Petrol", condition: "used" }),
];
const laterPage = [
  car({ id: "late-star", make: "Nissan", model: "Leaf", priceRwf: 62_000_000, fuel: "Electric", condition: "used" }),
];
const seenIds = new Set(["read-weak", "read-good"]);
const joined = rankKeepingSeen([...firstPage, ...laterPage], rich, seenIds).map((c) => c.id);
check("whole list: a later-page favourite climbs above unseen weak cars", joined.indexOf("late-star") < joined.indexOf("unseen-weak-a"), joined);
check("whole list: nothing is lost or duplicated", joined.length === 5 && new Set(joined).size === 5, joined);
check(
  "whole list: the cards already read keep their places",
  joined.indexOf("read-weak") === 1 && joined.indexOf("read-good") === 2,
  joined,
);
check("whole list: without seen cards it is the plain recommendation", JSON.stringify(rankKeepingSeen(pool, rich, new Set()).map((c) => c.id)) === JSON.stringify(richOrder), null);


// --- personalisation -------------------------------------------------------
const noActions = {
  lessLike: [],
  mutedTopics: [],
  priceInterest: [],
  favoriteSellers: [],
  saved: [],
  reported: [],
  weights: {},
  feedback: [],
};
const now = new Date().toISOString();
const liked = car({ id: "liked", make: "Toyota", model: "Vitz", priceRwf: 8_000_000, fuel: "Petrol" });
const stranger = car({ id: "stranger", make: "Kia", model: "Rio", priceRwf: 8_000_000, fuel: "Petrol" });
const profile = buildProfile(
  [0, 1, 2, 3].map((i) => ({ id: `e${i}`, features: carFeatures(liked), label: 1, weight: 2, at: now })),
  noActions,
);
check("profile: opening the same car builds a make affinity", (profile.topics["make:Toyota"] ?? 0) > 0, profile.topics);
check("profile: the liked make beats an unknown one", affinity(liked, profile) > affinity(stranger, profile), {
  liked: affinity(liked, profile),
  stranger: affinity(stranger, profile),
});
check(
  "profile: the learned price target fits the cars they opened",
  (priceFit(8_000_000, profile) ?? 0) > (priceFit(40_000_000, profile) ?? 0),
);
check(
  "personalised: the liked make leads its group",
  scoreVehicle(liked, rich, { ...base, profile }) > scoreVehicle(stranger, rich, { ...base, profile }),
);
const rejected = buildProfile(
  [0, 1].map((i) => ({ id: `n${i}`, features: carFeatures(liked), label: 0, weight: 3, at: now })),
  noActions,
);
check("profile: rejections become a negative affinity", affinity(liked, rejected) < 0, rejected.topics);
check(
  "personalised: a rejected make drops below an unknown one",
  scoreVehicle(liked, rich, { ...base, profile: rejected }) < scoreVehicle(stranger, rich, { ...base, profile: rejected }),
);

console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
