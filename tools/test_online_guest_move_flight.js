"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const match = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const systems = fs.readFileSync(path.join(root, "js", "gwent-systems.js"), "utf8");
const boardSource = fs.readFileSync(path.join(root, "js", "gwent-board.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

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

const handlerSource = extractFunction(match, "function handleMoveHint");
const findMoveData = () => ({ name: "Test Unit", deck: "test", filename: "test.png" });
const calls = [];
const guestCard = { uid: 77, name: "Test Unit", elem: {}, faction: "test" };
const guestHand = { cards: [guestCard] };
const hostHand = { cards: [] };
const guestRow = { type: "close" };
const board = { row: [null, null, null, guestRow] };
const weather = {};
const Card = function(data, holder) {
    this.data = data;
    this.holder = holder;
    this.elem = {};
};

const handle = new Function(
    "role", "player_me", "player_op", "weather", "board", "Card",
    "findHintCardData", "startMoveFlight",
    "return (" + handlerSource + ");"
)(
    () => "guest",
    { hand: guestHand },
    { hand: hostHand },
    weather,
    board,
    Card,
    findMoveData,
    (...args) => { calls.push(args); return Promise.resolve(); }
);

handle({ src: "hand", mover: "guest", dest: 3, uid: 77, name: "Test Unit" });
assert.equal(calls.length, 1);
assert.equal(calls[0][1], guestCard,
    "The guest's own flight must animate the existing hand card, not a duplicate stand-in.");
assert.equal(calls[0][2], guestHand);
assert.equal(calls[0][3], guestRow);
assert.equal(calls[0][4], false,
    "The guest's actual card must be registered as a non-temporary flight.");

calls.length = 0;
handle({ src: "hand", mover: "host", dest: 3, uid: 88, name: "Opponent Unit" });
assert.equal(calls.length, 1);
assert.equal(calls[0][2], hostHand);
assert.equal(calls[0][3], guestRow);
assert.equal(calls[0][4], true,
    "The hidden opponent card must use a temporary stand-in.");

const missingHand = { cards: [] };
calls.length = 0;
const fallbackHandle = new Function(
    "role", "player_me", "player_op", "weather", "board", "Card",
    "findHintCardData", "startMoveFlight",
    "return (" + handlerSource + ");"
)(
    () => "guest",
    { hand: missingHand },
    { hand: hostHand },
    weather,
    board,
    Card,
    findMoveData,
    (...args) => { calls.push(args); return Promise.resolve(); }
);
fallbackHandle({ src: "hand", mover: "guest", dest: 3, uid: 99, name: "Test Unit" });
assert.equal(calls.length, 1);
assert.equal(calls[0][4], true,
    "A stand-in is allowed only as recovery when the real card is unavailable.");

const rejectSource = extractFunction(match, "function snapshotRejectsMove");
const rejects = new Function("return (" + rejectSource + ");")();
const baseEntry = {
    uid: 77,
    mover: "guest",
    baseSnapshotSeq: 20
};
const stillInHand = {
    seq: 21,
    state: { seatUsers: { me: "guest-id", op: "host-id" } },
    privateState: {
        seats: {
            "guest-id": { handCards: [{ uid: 77 }] },
            "host-id": { handCards: [] }
        }
    }
};
assert.equal(rejects(Object.assign({}, stillInHand, { seq: 20 }), baseEntry), false,
    "A snapshot at the flight baseline must not cancel the move.");
assert.equal(rejects(stillInHand, baseEntry), true,
    "A newer snapshot with the guest's card still in hand must reject the flight.");
assert.equal(rejects({
    seq: 21,
    state: { seatUsers: { me: "guest-id", op: "host-id" } },
    privateState: { seats: { "guest-id": { handCards: [] }, "host-id": { handCards: [] } } }
}, baseEntry), false,
    "A snapshot that consumed the card must not roll back its movement.");

const hostEntry = Object.assign({}, baseEntry, { mover: "host" });
const hostStillInHand = {
    seq: 21,
    state: { seatUsers: { me: "guest-id", op: "host-id" } },
    privateState: {
        seats: {
            "guest-id": { handCards: [] },
            "host-id": { handCards: [{ uid: 77 }] }
        }
    }
};
assert.equal(rejects(hostStillInHand, hostEntry), true,
    "Rejection detection must also identify a host-owned hinted card.");

assert.doesNotMatch(match, /guestOptimisticPlay|optimisticCard|optimisticMeta|optimisticTimer/,
    "The guest must not keep an independent card-flight state.");
assert.match(match, /trackGuestVisualTask\(event\.seq, flight\)/,
    "The authoritative flight must be part of the ordered visual-event barrier.");
assert.match(match, /restoreOnlineRowFlightStyles\(entry\.card\)/,
    "The actual guest card must restore its board-relative dimensions after flight.");
assert.doesNotMatch(match, /GwentFlightMs\s*=\s*380/,
    "The guest must not override the shared online flight duration.");
assert.match(systems, /const flightMs = fast \? 250 : 499/);
assert.match(boardSource, /await translateTo\(card, source \? source : null, dest\)/,
    "The host engine must use the same translateTo implementation.");
assert.ok(html.includes("js/online-match.js?v=20261225-shared-move-flight-v1"),
    "The browser must fetch the new authoritative move-flight handler.");
assert.ok(html.includes("js/gwent-systems.js?v=20261225-shared-move-flight-v1"),
    "The browser must fetch the shared flight timing implementation.");

console.log("Shared authoritative guest card-flight tests passed.");
