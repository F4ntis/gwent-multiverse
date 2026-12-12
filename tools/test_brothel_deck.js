"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const dataPath = path.join(__dirname, "..", "js", "nightcity_data.js");
const gameSource = [
  "js/gwent-ai.js",
  "js/gwent-board.js",
  "js/gwent-game.js",
  "js/gwent-ui.js",
  "js/gwent-deckmaker.js",
  "js/gwent-systems.js",
  "js/gwent-draft.js",
  "js/gwent-boot.js",
  "js/gwent-screens.js"
].map(f => fs.readFileSync(path.join(__dirname, "..", f), "utf8")).join("\n");
const nightcitySource = fs.readFileSync(path.join(__dirname, "..", "js", "nightcity.js"), "utf8");
const index = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const styles = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(dataPath, "utf8"), context, { filename: dataPath });
const brothel = JSON.parse(vm.runInContext("JSON.stringify(ncBrothelFaction)", context));

assert.equal(brothel.name, "Brothel");
assert.deepEqual(brothel.units, [
	["Triss Merigold", 10, "ranged", "hero", 1],
	["Shani", 7, "ranged", "hero,medic", 1],
	["Lady of the Lake", 10, "siege", "hero,morale", 1],
	["Queen of the Night", 8, "close", "hero", 1],
	["Princess Adda", 8, "close", "hero,scorch_c", 1],
	["Abigail", 6, "close", "medic", 1],
	["Toruviel", 6, "agile", "", 1],
	["White Rayla", 6, "close", "", 1],
	["Vesna Hood", 4, "agile", "", 1],
	["Morenn", 5, "agile", "", 1],
	["Sabrina Glevissig", 6, "close", "scorch_r", 1],
	["Blue-Eyed Lass", 5, "ranged", "spy", 1],
	["Rozalind Pankiera", 4, "ranged", "morale", 1],
	["Celina", 3, "ranged", "medic", 1],
	["Elf", 4, "ranged", "pair:Half-Elf", 1],
	["Half-Elf", 4, "ranged", "pair:Elf", 1],
	["Two Nurses", 2, "ranged", "muster", 2],
	["Gossip", 1, "siege", "spy", 1],
	["Town Hall Clerk", 2, "siege", "spy", 1],
	["Noblewoman", 5, "siege", "", 1],
	["Courtesans", 3, "siege", "muster", 2],
	["Peasant Woman (Outskirts)", 2, "siege", "pair:Peasant Woman (Murky Waters)", 1],
	["Peasant Woman (Murky Waters)", 2, "siege", "pair:Peasant Woman (Outskirts)", 1],
	["Prostitutes", 1, "siege", "muster", 2]
]);
assert.equal(brothel.units.reduce((total, unit) => total + unit[4], 0), 27);
assert.deepEqual(
	brothel.leaders.map(leader => leader.name),
	["Geralt of Rivia", "Dandelion", "Zoltan Chivay", "Vincent Meis"]
);
assert.equal(
	brothel.leaders[1].description,
	"Double the strength of non-Hero units in your Close Combat row until the end of the round."
);
assert.match(gameSource, /name: "Brothel",\s*shield: "img\/icons\/deck_logo_brothel\.png"/);
assert.doesNotMatch(gameSource, /name: "Brothel \(Witcher 1\)"/);
assert.match(nightcitySource, /deckBack: "img\/icons\/deck_back_brothel\.png"/);
assert.match(gameSource, /img\/logos\/witcher-1\.png/);
assert.match(index, /id="turn-status"/);
assert.match(index, /id="turn-current-player"/);
assert.doesNotMatch(index, /id="turn-first-player"/);
assert.match(styles, /#carousel \.card-lg\.hide\s*\{\s*visibility:\s*hidden\s*!important;/);
assert.match(gameSource, /classList\.add\("leader-disabled"\)/);
assert.match(gameSource, /classList\.remove\("leader-disabled"\)/);
assert.match(styles, /leader-box\.leader-disabled \.leader-active::after\s*\{[\s\S]*?content:\s*"×"/);

console.log("Witcher 1/Brothel roster matches the supplied 27-copy card list.");
