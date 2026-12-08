"use strict";

// Verifies that every active Night City faction, the Witcher 1 Brothel deck and
// all leaders are wired to real local raster artwork. Also guards against the
// removed SVG placeholder folder and generator. Run:
// node tools/test_nc_artwork.js

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "js", "nightcity.js"), "utf8");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const { ncFactions, ncBrothelFaction } = new Function(
	fs.readFileSync(path.join(root, "js", "nightcity_data.js"), "utf8") +
	"; return { ncFactions, ncBrothelFaction };"
)();
assert.equal(ncBrothelFaction.name, "Brothel", "The deck display name must not include the Witcher version");
assert.ok(fs.existsSync(path.join(root, "img", "icons", "deck_logo_brothel.png")), "Brothel must use a deck-specific emblem");
assert.ok(fs.existsSync(path.join(root, "img", "icons", "deck_back_brothel.png")), "Brothel must use its dedicated card back");
assert.ok(fs.existsSync(path.join(root, "img", "logos", "witcher-1.png")), "Brothel workshop must use The Witcher logo");

const deckSections = [...index.matchAll(/<section class="deck-franchise deck-franchise-(witcher|cyberpunk|witcher1)"/g)]
	.map(match => match[1]);
assert.deepEqual(deckSections, ["witcher", "cyberpunk", "witcher1"], "Deck selector order must be Witcher 3, Cyberpunk, Witcher 1");
assert.ok(!/id="(?:upload-deck|download-deck|add-file|download-json)"/.test(index), "Deck upload/download controls must not be present in the 1v1 workshop");

function objectMap(name) {
	const match = source.match(new RegExp("const " + name + " = \\{([\\s\\S]*?)\\n\\};"));
	assert.ok(match, name + " must be declared in js/nightcity.js");
	const map = {};
	const entry = /"([^"]+)":\s*"([^"]+)"/g;
	let found;
	while ((found = entry.exec(match[1])) !== null) map[found[1]] = found[2];
	return map;
}

function assertArtwork(label, map, name, smallMap = {}) {
	const large = map[name];
	assert.ok(large, label + " is missing artwork for " + name);
	assert.match(large, /^img\/lg\/[^/]+\.(jpg|png)$/, label + " artwork must be a local raster image: " + name + " -> " + large);
	assert.ok(fs.existsSync(path.join(root, large)), label + " large artwork is missing: " + large);
	const small = smallMap[name] || large.replace("img/lg/", "img/sm/");
	assert.ok(fs.existsSync(path.join(root, small)), label + " small artwork is missing: " + small);
}

const artMaps = {
	crew: objectMap("ncCrewArt"),
	edgerunners: objectMap("ncEdgerunnersArt"),
	corps: objectMap("ncCorpsArt"),
	gangs: objectMap("ncGangsArt"),
	legends: objectMap("ncLegendsArt")
};
const smallArtMaps = { crew: objectMap("ncCrewArtSmall") };
const leaderArt = objectMap("ncLeaderArtMap");
const brothelArt = objectMap("ncBrothelArt");
const brothelLeaderArt = objectMap("ncBrothelLeaderArt");

let unitCount = 0;
let leaderCount = 0;
for (const [key, faction] of Object.entries(ncFactions)) {
	const label = faction.name;
	const map = artMaps[key];
	assert.ok(map, "No artwork map registered for " + label);
	for (const unit of faction.units) {
		assertArtwork(label, map, unit[0], smallArtMaps[key]);
		unitCount++;
	}
	for (const leader of faction.leaders) {
		assertArtwork(label + " leader", leaderArt, leader.name);
		leaderCount++;
	}
}

for (const unit of ncBrothelFaction.units) {
	assertArtwork("Brothel", brothelArt, unit[0]);
	unitCount++;
}
for (const leader of ncBrothelFaction.leaders) {
	assertArtwork("Brothel leader", brothelLeaderArt, leader.name);
	assertArtwork("Brothel leader (deck workshop)", leaderArt, leader.name);
	leaderCount++;
}

function assertNoSvg(directory) {
	if (!fs.existsSync(directory)) return;
	for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
		const full = path.join(directory, entry.name);
		if (entry.isDirectory()) assertNoSvg(full);
		else assert.ok(!/\.svg$/i.test(entry.name), "SVG placeholder still present: " + path.relative(root, full));
	}
}
assertNoSvg(path.join(root, "img", "lg"));
assertNoSvg(path.join(root, "img", "sm"));
assert.ok(!fs.existsSync(path.join(root, "img", "nightcity")), "img/nightcity/ must be removed");
assert.ok(!fs.existsSync(path.join(root, "tools", "generate_nightcity_art.js")), "tools/generate_nightcity_art.js must be removed");
assert.ok(!/img\/nightcity\//.test(source), "js/nightcity.js must not reference img/nightcity/");
assert.match(source, /emblem: "img\/icons\/deck_logo_brothel\.png"/, "Brothel must use its deck emblem instead of the Witcher game logo");

// The Brothel default deck may only draw shared cards from The Witcher 3
// sections of the card list, never from the Night City package.
const cardListPath = process.argv[2] || path.join(root, "..", "..", "gwint_night_city_karty.md");
if (!fs.existsSync(cardListPath)) {
	console.log("Artwork checks passed. Card list not found, so the Brothel card-source check was skipped: " + cardListPath);
	process.exit(0);
}
const cardList = fs.readFileSync(cardListPath, "utf8");
const witcher3Names = new Set();
for (const heading of ["Neutralne (Wiedźmin 3)", "Pogoda (Wiedźmin 3)", "Specjalne (Wiedźmin 3)"]) {
	const section = cardList.split(/^## /m).find(s => s.startsWith(heading));
	assert.ok(section, "Card list is missing section: " + heading);
	for (const raw of section.split(/\r?\n/)) {
		const line = raw.trim();
		if (!line.startsWith("| **")) continue;
		witcher3Names.add(line.split("|")[1].trim().replace(/^\*\*|\*\*$/g, ""));
	}
}
const sharedMatch = source.match(/const shared = \[([\s\S]*?)\];/);
assert.ok(sharedMatch, "Brothel shared-package list must be declared in js/nightcity.js");
const sharedNames = [...sharedMatch[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
assert.equal(sharedNames.length, 7, "Brothel shared package must contain 7 named cards");
for (const name of sharedNames) {
	assert.ok(witcher3Names.has(name), "Brothel shared card is not from The Witcher 3 package: " + name);
}

// UI wiring guards for the current build.
const gwentSource = [
  "js/gwent-ai.js",
  "js/gwent-board.js",
  "js/gwent-game.js",
  "js/gwent-ui.js",
  "js/gwent-deckmaker.js",
  "js/gwent-systems.js",
  "js/gwent-draft.js",
  "js/gwent-boot.js",
  "js/gwent-screens.js"
].map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
assert.ok(!/stats\.hero\s*>\s*4/.test(gwentSource), "Hero copy cap must stay removed");
assert.ok(/if \(card\.description\) return card\.description;/.test(gwentSource), "Draft must show card-specific leader descriptions");
assert.ok(/deckScreen\.querySelector\("#card-bank"\)\.scrollTop = 0;/.test(gwentSource), "Changing factions must reset the card collection scroll");
assert.ok(/deckScreen\.querySelector\("#card-deck"\)\.scrollTop = 0;/.test(gwentSource), "Changing factions must reset the deck scroll");

console.log("Night City artwork tests passed (" + unitCount + " units and " + leaderCount +
	" leaders wired; no SVG placeholders; Brothel uses The Witcher 3 package only).");
