"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const online = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const boardSource = fs.readFileSync(path.join(root, "js", "gwent-board.js"), "utf8");

function extractBody(source, marker) {
    const start = source.indexOf(marker);
    assert.notEqual(start, -1, "Missing " + marker);
    const open = source.indexOf("{", start);
    assert.notEqual(open, -1, "Missing function body for " + marker);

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
        if (c === "'" || c === '"' || c.charCodeAt(0) === 96) { quote = c; continue; }
        if (c === "{") depth++;
        if (c === "}" && --depth === 0) return source.slice(open + 1, i);
    }
    throw new Error("Unclosed function body for " + marker);
}

const rowResolverBody = extractBody(
    online,
    "function resolveRemotePlayRow(player, card, rowName, requestedSideUserId)"
);
const seatsHostView = { me: "host-id", op: "guest-id" };
const seatsGuestView = { me: "guest-id", op: "host-id" };
const hostPlayer = { tag: "host" };
const guestPlayer = { tag: "guest" };

const hostRows = [
    { type: "siege", sideUserId: "guest-id" },
    { type: "ranged", sideUserId: "guest-id" },
    { type: "close", sideUserId: "guest-id" },
    { type: "close", sideUserId: "host-id" },
    { type: "ranged", sideUserId: "host-id" },
    { type: "siege", sideUserId: "host-id" }
];
const guestRows = [
    { type: "siege", sideUserId: "host-id" },
    { type: "ranged", sideUserId: "host-id" },
    { type: "close", sideUserId: "host-id" },
    { type: "close", sideUserId: "guest-id" },
    { type: "ranged", sideUserId: "guest-id" },
    { type: "siege", sideUserId: "guest-id" }
];

function makeResolver(playerMe, playerOp, rows, seats, pokerMode = false) {
    const weather = {};
    const game = { onlineMatchContext: { seatUsers: seats }, pokerMode };
    const board = {
        row: rows,
        getRow(card, rowName, player) {
            const actingUserId = player === playerMe ? seats.me : seats.op;
            const isSpy = (card.abilities || []).includes("spy");
            const destinationUserId = isSpy
                ? (actingUserId === seats.me ? seats.op : seats.me)
                : actingUserId;
            return rows.find(row =>
                row.sideUserId === destinationUserId && row.type === rowName
            ) || null;
        }
    };
    return new Function(
        "board", "weather", "game", "player_me", "player_op",
        "getRowSideUserId", "rowTypeOf", "ncIsNC", "swIsSW", "userIdOf",
        "return function resolveRemotePlayRow(player, card, rowName, requestedSideUserId) {\n" +
            rowResolverBody + "\n};"
    )(
        board,
        weather,
        game,
        playerMe,
        playerOp,
        row => row.sideUserId,
        row => row.type,
        card => card.globalSpecial === true,
        () => false,
        (player, currentSeats) => player === playerMe
            ? currentSeats.me : player === playerOp ? currentSeats.op : null
    );
}

const hostResolve = makeResolver(hostPlayer, guestPlayer, hostRows, seatsHostView);
const guestResolve = makeResolver(guestPlayer, hostPlayer, guestRows, seatsGuestView);

const normalUnit = {
    faction: "unit", row: "close", abilities: [],
    isUnit: () => true, isSpecial: () => false
};
const spy = {
    faction: "unit", row: "close", abilities: ["spy"],
    isUnit: () => true, isSpecial: () => false
};
const globalSpecial = {
    faction: "special", row: "agile", abilities: [], globalSpecial: true,
    isUnit: () => false, isSpecial: () => true, isDecoySwap: () => false
};
const decoy = {
    faction: "special", row: "agile", abilities: ["decoy"],
    isUnit: () => false, isSpecial: () => true, isDecoySwap: () => true
};
const specialSlot = {
    faction: "special", row: "close", abilities: [],
    isUnit: () => false, isSpecial: () => true
};

// The same selected seat+row resolves to different array indices in each view.
assert.equal(hostResolve(guestPlayer, normalUnit, "close", "guest-id"), hostRows[2]);
assert.equal(guestResolve(guestPlayer, normalUnit, "close", "guest-id"), guestRows[3]);
assert.equal(hostResolve(guestPlayer, normalUnit, "close"), hostRows[2]);
assert.equal(hostResolve(guestPlayer, spy, "close", "host-id"), hostRows[3]);

assert.throws(
    () => hostResolve(guestPlayer, normalUnit, "close", "host-id"),
    /not a legal destination/,
    "An ordinary unit cannot be diverted to the opponent's row."
);
assert.throws(
    () => hostResolve(guestPlayer, normalUnit, "close", "unknown-id"),
    /unknown player/
);

assert.equal(hostResolve(guestPlayer, globalSpecial, "ranged", "host-id"), hostRows[4]);
assert.throws(
    () => hostResolve(guestPlayer, decoy, "close", "host-id"),
    /not a legal destination/
);
assert.equal(hostResolve(guestPlayer, specialSlot, "ranged", "guest-id"), hostRows[1]);

const pokerResolve = makeResolver(hostPlayer, guestPlayer, hostRows, seatsHostView, true);
assert.equal(pokerResolve(hostPlayer, normalUnit, "siege", "host-id"), hostRows[5]);

// A reordered snapshot must match by stable seat+row identity, not its index.
const containsBody = extractBody(online, "function snapshotContainsMove(mirrored, entry)");
const containsMove = new Function("mirrored", "entry", containsBody);
const snapshot = {
    state: {
        rows: [
            { sideUserId: "host-id", rowType: "ranged", cards: [] },
            { sideUserId: "guest-id", rowType: "siege", cards: [] },
            { sideUserId: "guest-id", rowType: "close", cards: [{ uid: 901 }] }
        ]
    },
    privateState: {}
};
assert.equal(containsMove(snapshot, {
    uid: 901, destSideUserId: "guest-id", destRowType: "close", dest: 0
}), true);
assert.equal(containsMove(snapshot, {
    uid: 901, destSideUserId: "host-id", destRowType: "close", dest: 0
}), false);

// Production entry points must preserve the clicked side and place only once.
const rowMoveMatch = boardSource.match(
    /async playCardToRow\(card, row\)\s*\{([\s\S]*?)\n\t\}/
);
assert.ok(rowMoveMatch, "Player row placement must resolve the destination before moving the card.");
assert.match(rowMoveMatch[1], /getRowSideUserId\(targetRow\)/);
assert.match(rowMoveMatch[1], /board\.moveTo\(card, targetRow, this\.hand\)/);
assert.match(rowMoveMatch[1], /rowSideUserId\s*:\s*rowSideUserId/);

const applyIntentStart = online.indexOf("async applyIntentInner(player, intent)");
const applyIntentEnd = online.indexOf("\n        handleIntent(intent)", applyIntentStart);
assert.ok(applyIntentStart >= 0 && applyIntentEnd > applyIntentStart);
const applyIntentBody = online.slice(applyIntentStart, applyIntentEnd);
assert.match(applyIntentBody, /resolveRemotePlayRow\(\s*player,\s*card,\s*intent\.row,\s*intent\.rowSideUserId\s*\)/);
assert.doesNotMatch(applyIntentBody, /enforceIntentRow|moveTo\(card,\s*expectedRow/,
    "The host must not perform a second corrective movement after placing the card.");
assert.match(online, /outgoing\.rowSideUserId\s*=\s*getRowSideUserId\(selected\)/);
assert.match(online, /function snapshotRejectsMove\(mirrored, entry\)/);
assert.match(online, /mirrored\.seq <= entry\.baseSnapshotSeq/);
assert.match(online, /function getRowSideUserId\(row\)/);

const transport = fs.readFileSync(path.join(root, "js", "online.js"), "utf8");
assert.match(transport, /const PROTOCOL_VERSION = 6;/);

console.log("Online guest semantic row routing tests passed.");
