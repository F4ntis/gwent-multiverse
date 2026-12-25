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
  let depth = 0, quote = null, escaped = false, line = false, block = false;
  for (let i = open; i < source.length; i++) {
    const c = source[i], n = source[i + 1];
    if (line) { if (c === "\\n") line = false; continue; }
    if (block) { if (c === "*" && n === "/") { block = false; i++; } continue; }
    if (quote) {
      if (escaped) { escaped = false; continue; }
      if (c === "\\\\") { escaped = true; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "/" && n === "/") { line = true; i++; continue; }
    if (c === "/" && n === "*") { block = true; i++; continue; }
    if (c === "'" || c === '"' || c === "`") { quote = c; continue; }
    if (c === "{") depth++;
    if (c === "}" && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error("Unclosed body for " + marker);
}

const rowResolverBody = extractBody(online, "function resolveRemotePlayRow(player, card, rowName, requestedSideUserId)");
const rowTypes = ["siege", "ranged", "close"];
const seats = { me: "host-id", op: "guest-id" };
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
function makeResolver(playerMe, playerOp, rows, currentSeats, pokerMode = false) {
  const game = { onlineMatchContext: { seatUsers: currentSeats }, pokerMode };
  const board = {
    row: rows,
    getRow(card, type, player) {
      const spy = (card.abilities || []).includes("spy");
      const side = player === playerMe ? currentSeats.me : currentSeats.op;
      const actualSide = spy ? (side === currentSeats.me ? currentSeats.op : currentSeats.me) : side;
      return rows.find(row => row.sideUserId === actualSide && row.type === type) || null;
    }
  };
  const getRowSideUserId = row => row.sideUserId;
  const rowTypeOf = row => row.type;
  return new Function("player", "card", "rowName", "requestedSideUserId",
    "board", "weather", "game", "player_me", "player_op", "getRowSideUserId",
    "rowTypeOf", rowResolverBody
  ).bind(null);
}

const normalUnit = { faction: "unit", row: "close", abilities: [], isUnit: () => true, isSpecial: () => false };
const spy = { faction: "unit", row: "close", abilities: ["spy"], isUnit: () => true, isSpecial: () => false };
const globalSpecial = { faction: "special", row: "agile", abilities: [], isUnit: () => false, isSpecial: () => true, isDecoySwap: () => false };
const decoy = { faction: "special", row: "agile", abilities: ["decoy"], isUnit: () => false, isSpecial: () => true, isDecoySwap: () => true };
const specialSlot = { faction: "special", row: "close", abilities: [], isUnit: () => false, isSpecial: () => true };

const hostResolver = makeResolver(hostPlayer, guestPlayer, hostRows, seats, false);
const guestResolver = makeResolver(guestPlayer, hostPlayer, guestRows, { me: "guest-id", op: "host-id" }, false);

function runResolver(resolver, player, card, type, side) {
  const board = {
    row: resolver.rows || [],
    getRow: resolver.boardGetRow
  };
  return resolver(player, card, type, side);
}

// Execute the actual production function with a bound, explicit mock context.
function bindResolver(playerMe, playerOp, rows, currentSeats, pokerMode = false) {
  const game = { onlineMatchContext: { seatUsers: currentSeats }, pokerMode };
  const board = {
    row: rows,
    getRow(card, type, player) {
      const actingSide = player === playerMe ? currentSeats.me : currentSeats.op;
      const spyCard = (card.abilities || []).includes("spy");
      const side = spyCard ? (actingSide === currentSeats.me ? currentSeats.op : currentSeats.me) : actingSide;
      return rows.find(row => row.sideUserId === side && row.type === type) || null;
    }
  };
  return new Function(
    "player", "card", "rowName", "requestedSideUserId", "board", "weather", "game",
    "player_me", "player_op", "getRowSideUserId", "rowTypeOf",
    "return function resolve(player, card, rowName, requestedSideUserId) { " + rowResolverBody + " }"
  )(
    null, null, null, null, board, {}, game, playerMe, playerOp,
    row => row.sideUserId, row => row.type
  );
}
const hostResolve = bindResolver(hostPlayer, guestPlayer, hostRows, seats, false);
const guestResolve = bindResolver(guestPlayer, hostPlayer, guestRows, { me: "guest-id", op: "host-id" }, false);

assert.equal(hostResolve(guestPlayer, normalUnit, "close", "guest-id"), hostRows[2],
  "Host must resolve the guest's own close row by its stable seat ID.");
assert.equal(guestResolve(guestPlayer, normalUnit, "close", "guest-id"), guestRows[3],
  "Guest must resolve its own close row even though its mirrored board index is different.");
assert.equal(hostResolve(guestPlayer, spy, "close", "host-id"), hostRows[3],
  "Spy's legal destination is the opponent side.");
assert.throws(() => hostResolve(guestPlayer, normalUnit, "close", "host-id"),
  /not a legal destination/,
  "An ordinary unit cannot be diverted to the opponent's row.");
assert.throws(() => hostResolve(guestPlayer, normalUnit, "close", "unknown-id"),
  /unknown player/);
assert.equal(hostResolve(guestPlayer, globalSpecial, "ranged", "host-id"), hostRows[4],
  "Global faction specials may select a side explicitly.");
assert.throws(() => hostResolve(guestPlayer, decoy, "close", "host-id"),
  /not a legal destination/,
  "Decoy-style specials cannot use the global-special placement exception.");
assert.equal(hostResolve(guestPlayer, specialSlot, "ranged", "guest-id"), hostRows[1],
  "A regular special may target the acting player's special slot on any own row.");
const pokerResolve = bindResolver(hostPlayer, guestPlayer, hostRows, seats, true);
assert.equal(pokerResolve(hostPlayer, normalUnit, "siege", "host-id"), hostRows[5],
  "Poker unit placement can select any own row.");

const rowMoveMatch = boardSource.match(/async playCardToRow\\(card, row\\)\\s*\\{([\\s\\S]*?)\\n\\t\\}/);
assert.ok(rowMoveMatch, "The player row action must resolve the destination before moving the card.");
assert.match(rowMoveMatch[1], /getRowSideUserId\\(targetRow\\)/);
assert.match(rowMoveMatch[1], /board\\.moveTo\\(card, targetRow, this\\.hand\\)/);
assert.match(online, /function snapshotRejectsMove\\(mirrored, entry\\)/);
assert.match(online, /mirrored\\.seq <= entry\\.baseSnapshotSeq/);
assert.doesNotMatch(online, /enforceIntentRow/,
  "The host must not perform a second corrective movement after placing the card.");
assert.match(online, /outgoing\\.rowSideUserId = getRowSideUserId\\(selected\\)/);
assert.match(online, /PROTOCOL_VERSION|move_hint/);

console.log("Online guest semantic row routing tests passed.");
