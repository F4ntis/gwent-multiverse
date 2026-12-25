"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const online = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const boardSource = fs.readFileSync(path.join(root, "js", "gwent-board.js"), "utf8");

const resolveMatch = online.match(/function resolveRemotePlayRow\(player, card, rowName\)\s*\{([\s\S]*?)\n    \}/);
assert.ok(resolveMatch, "Remote play intents must resolve semantic row names to a Row object.");
const resolveRemotePlayRow = new Function(
  "board", "weather", "player", "card", "rowName", resolveMatch[1]
);

const guestPlayer = { id: "guest-seat" };
const staleHolder = { id: "host-seat" };
const spyCard = { holder: staleHolder, abilities: ["spy"] };
const expectedGuestRow = { type: "close", side: "host-top" };
let receivedPlayer = null;
const board = {
  getRow(card, rowName, player) {
    receivedPlayer = player;
    assert.equal(card, spyCard);
    assert.equal(rowName, "close");
    return expectedGuestRow;
  }
};
const weather = { type: "weather-pile" };
assert.equal(resolveRemotePlayRow(board, weather, guestPlayer, spyCard, "close"), expectedGuestRow);
assert.equal(receivedPlayer, guestPlayer,
  "The remote guest's seat, not card.holder, must determine the target side.");
assert.equal(resolveRemotePlayRow(board, weather, guestPlayer, spyCard, "weather"), weather);
assert.throws(
  () => resolveRemotePlayRow(board, weather, guestPlayer, spyCard, "agile"),
  /selected row is invalid/
);

const rowMoveMatch = boardSource.match(/async playCardToRow\(card, row\)\s*\{([\s\S]*?)\n\t\}/);
assert.ok(rowMoveMatch, "The player row action must resolve the destination before moving the card.");
assert.match(rowMoveMatch[1], /board\.getRow\(card, rowName, this\)/);
assert.match(rowMoveMatch[1], /board\.moveTo\(card, targetRow, this\.hand\)/);

assert.match(online, /function snapshotRejectsMove\(mirrored, entry\)/);
assert.match(online, /mirrored\.seq <= entry\.baseSnapshotSeq/,
  "A newer snapshot must be distinguished from the baseline before rejecting a move.");
assert.match(online, /baseSnapshotSeq: Number\.isSafeInteger\(lastAppliedSeq\)/);
assert.match(online, /card\.row === "agile"/);
assert.match(online, /this\.chooseRow\(card, rows\)/);
assert.match(online, /outgoing\.row = card\.row/);

console.log("Online guest target-row routing and rejected-move tests passed.");
