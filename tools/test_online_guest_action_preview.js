"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const match = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const online = fs.readFileSync(path.join(root, "js", "online.js"), "utf8");
const ui = fs.readFileSync(path.join(root, "js", "gwent-ui.js"), "utf8");

function extractFunction(source, marker) {
    const start = source.indexOf(marker);
    assert.notEqual(start, -1, "Missing " + marker);
    const open = source.indexOf("{", start);
    let depth = 0, quote = null, escaped = false, line = false, block = false;
    for (let i = open; i < source.length; i++) {
        const c = source[i], n = source[i + 1];
        if (line) { if (c === "\n") line = false; continue; }
        if (block) { if (c === "*" && n === "/") { block = false; i++; } continue; }
        if (quote) {
            if (escaped) { escaped = false; continue; }
            if (c === "\\") { escaped = true; continue; }
            if (c === quote) quote = null;
            continue;
        }
        if (c === "/" && n === "/") { line = true; i++; continue; }
        if (c === "/" && n === "*") { block = true; i++; continue; }
        if (c === "'" || c === '"' || c === "`") { quote = c; continue; }
        if (c === "{") depth++;
        if (c === "}" && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error("Unclosed function " + marker);
}

const intentPreview = extractFunction(match, "function guestPreviewForIntent");
const medic = { uid: 10, name: "Medic", abilities: ["medic"] };
const unit = { uid: 11, name: "Unit", abilities: [] };
const leader = { uid: 12, name: "Leader", row: "leader" };
const player = { hand: { cards: [medic, unit] }, leader };
const shown = [];
const previewForIntent = new Function(
    "role", "player_me", "cardNeedsPreview", "showGuestActionPreview",
    "return (" + intentPreview + ");"
)(
    () => "guest",
    player,
    card => card.abilities.length > 0,
    card => shown.push(card)
);
previewForIntent({ kind: "play", cardUid: 10, cardName: "Medic" });
previewForIntent({ kind: "play", cardUid: 11, cardName: "Unit" });
previewForIntent({ kind: "leader" });
assert.deepEqual(shown, [medic, leader], "Guest should preview ability cards and its leader only");

assert.match(match, /message\.t === "card_preview" && role\(\) === "guest"/);
assert.match(match, /function handleCardPreview\(message\)/);
assert.match(match, /function sendCardPreview\(card, close = false\)/);
assert.match(match, /sendCardPreview: sendCardPreview/);
assert.match(match, /guestPreviewForIntent\(outgoing\);/);
assert.match(online, /const PROTOCOL_VERSION = 5;/);
assert.match(online, /message\.t === "card_preview"/);
assert.match(ui, /sendCardPreview\(card, false\)/);
assert.match(ui, /sendCardPreview\(this\.previewCard, true\)/);

console.log("Online guest preview synchronization tests passed.");
