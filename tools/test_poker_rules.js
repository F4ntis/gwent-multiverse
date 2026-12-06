"use strict";

// Poker hand evaluation tests. Run: node tools/test_poker_rules.js

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const context = vm.createContext({ console });
context.window = context;
vm.runInContext(
    fs.readFileSync(path.join(root, "js", "poker_config.js"), "utf8"),
    context,
    { filename: "poker_config.js" }
);
vm.runInContext(
    fs.readFileSync(path.join(root, "js", "poker_rules.js"), "utf8"),
    context,
    { filename: "poker_rules.js" }
);

const config = context.POKER_CONFIG;
const evaluateRow = context.evaluateRow;
const getRowStatus = context.getRowStatus;

const card = (power, faction) => ({
    name: "card-" + power,
    basePower: power,
    faction: faction || null
});
const row = (powers, faction) =>
    powers.map((p, i) => card(p, faction || (i % 2 ? "a" : "b")));

let passed = 0;
function check(id, actual, expected, note) {
    assert.deepStrictEqual(actual, expected, `${id}: ${note}`);
    console.log(`  ${id} OK - ${note}`);
    passed++;
}

console.log("Poker hand evaluation:");

const cases = [
    ["PAIR", [5, 5, 2, 3, 7], 2],
    ["TWO_PAIR", [5, 5, 3, 3, 7], 4],
    ["TRIPS", [5, 5, 5, 2, 7], 7],
    ["STRAIGHT", [2, 3, 4, 5, 6], 9],
    ["FULL_HOUSE", [5, 5, 5, 3, 3], 12],
    ["QUADS", [5, 5, 5, 5, 3], 15]
];

for (const [rank, powers, bonus] of cases) {
    const result = evaluateRow(row(powers), config);
    check(rank, [result.handRank, result.bonus], [rank, bonus], `${powers.join(",")} -> ${rank} +${bonus}`);
}

const sameFactionStraight = evaluateRow(row([2, 3, 4, 5, 6], "realms"), config);
check("POKER", [sameFactionStraight.handRank, sameFactionStraight.bonus], ["POKER", 18],
    "straight of one faction -> POKER +18");

const zeroPower = evaluateRow(row([0, 2, 3, 4, 5]), config);
check("ZERO", [zeroPower.handRank, zeroPower.bonus], ["NONE", 0],
    "0-power card occupies a slot but does not build a hand");

const status = getRowStatus(row([1, 2, 3, 4, 5, 6]), config);
check("OVERFLOW", [status.isFull, status.isOverflow, status.activeHand], [false, true, null],
    "6 cards are an overflow with no active hand");

const pairSameFaction = evaluateRow(row([2, 2, 6, 8, 10], "realms"), config);
check("FLUSH_FACTION", [pairSameFaction.handRank, pairSameFaction.bonus], ["FLUSH", 10],
    "five cards of one faction -> FLUSH +10");
const mixedNoCombo = evaluateRow(row([2, 4, 6, 8, 10]), config);
check("MIXED_NONE", mixedNoCombo.handRank, "NONE", "five mixed factions, different powers -> no combo");

const categoryConfig = Object.assign({}, config, { flushRule: "category" });
const categoryFlush = evaluateRow(row([2, 4, 6, 8, 10], "realms"), categoryConfig);
check("CATEGORY_FLUSH", [categoryFlush.handRank, categoryFlush.bonus], ["FLUSH", 10],
    "same faction under category rule -> FLUSH +10");

const categoryStraight = evaluateRow(row([2, 3, 4, 5, 6], "realms"), categoryConfig);
check("CATEGORY_POKER", [categoryStraight.handRank, categoryStraight.bonus], ["POKER", 18],
    "same faction straight under category rule -> POKER +18");

console.log(`\n${passed} poker checks passed.`);
