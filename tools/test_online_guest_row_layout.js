"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const boot = fs.readFileSync(path.join(root, "js", "gwent-boot.js"), "utf8");
const css = fs.readFileSync(path.join(root, "style.css"), "utf8");
const boardSource = fs.readFileSync(path.join(root, "js", "gwent-board.js"), "utf8");
const abilities = fs.readFileSync(path.join(root, "js", "abilities.js"), "utf8");
const online = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");

const rowRule = css.match(/\.field-row\s*>\s*\.row-cards\s*\{([^}]+)\}/);
assert.ok(rowRule, "Battlefield row cards must have an explicit layout rule.");
assert.match(rowRule[1], /display\s*:\s*flex\s*;/);
assert.match(rowRule[1], /flex-direction\s*:\s*row\s*;/);
assert.match(rowRule[1], /flex-wrap\s*:\s*nowrap\s*;/);
assert.match(rowRule[1], /justify-content\s*:\s*center\s*;/);
assert.match(rowRule[1], /align-items\s*:\s*center\s*;/);

const cardRule = css.match(/\.field-row\s*>\s*\.row-cards\s*>\s*\.card\s*\{([^}]+)\}/);
assert.ok(cardRule, "Cards inside battlefield rows must have their own positioning rule.");
assert.match(cardRule[1], /position\s*:\s*relative\s*;/);

const resetMatch = boot.match(/function onlineRestoreResetRowCardLayout\(card\)\s*\{([\s\S]*?)\n\}/);
assert.ok(resetMatch, "Row cards must be cleared of stale movement styles before insertion.");
assert.match(resetMatch[1], /style\.transform\s*=\s*""/);
assert.match(resetMatch[1], /style\.marginRight\s*=\s*""/);
assert.match(resetMatch[1], /style\.marginLeft\s*=\s*""/);
assert.match(resetMatch[1], /style\.position\s*=\s*"relative"/);

const resetRowCardLayout = new Function("card", resetMatch[1]);
const style = {
  position: "absolute",
  left: "24px",
  right: "12px",
  top: "18px",
  bottom: "8px",
  transform: "translate(120px, 45px)",
  transition: "transform 0.4s",
  marginLeft: "9px",
  marginRight: "-80px",
  marginTop: "7px",
  marginBottom: "5px",
  visibility: "hidden"
};
resetRowCardLayout({ elem: { style } });
assert.equal(style.position, "relative");
for (const property of [
  "left", "right", "top", "bottom", "transform", "transition",
  "marginLeft", "marginRight", "marginTop", "marginBottom", "visibility"
]) {
  assert.equal(style[property], "", `Stale row-card style ${property} must be cleared.`);
}

const addCardMatch = boot.match(/function onlineRestoreAddCard\(container, card, index\)\s*\{([\s\S]*?)\n\}/);
assert.ok(addCardMatch, "Both snapshot restore paths must use the shared card insertion helper.");
assert.match(addCardMatch[1], /container instanceof Row\) onlineRestoreResetRowCardLayout\(card\)/);

const reconcileMatch = boot.match(/function onlineGuestReconcileSnapshot\(options, context\)\s*\{([\s\S]*?)\n\}/);
assert.ok(reconcileMatch, "Guest snapshots must be reconciled through the expected function.");
assert.match(
  reconcileMatch[1],
  /onlineGuestCaptureCardPositions\(containers\);\s*\/\/ Save visual positions first[\s\S]*?board\.row\.forEach\(row => row\.cards\.forEach\(onlineRestoreResetRowCardLayout\)\);/
);

// Deck/grave moves must use the authoritative snapshot's real old/new card
// rectangles. Only hidden-hand moves should spawn temporary flight stand-ins.
const announceMatch = boardSource.match(/announceMove\(card, dest, source, options = \{\}\)\s*\{([\s\S]*?)\n\t\}/);
assert.ok(announceMatch, "Online movement announcements must expose per-move options.");
const announceMove = new Function("game", "Row", "weather", "window", "card", "dest", "source", "options", announceMatch[1]);
class FakeRow {}
const fakeWeather = {};
const hand = {}, deck = {}, grave = {};
const holder = { hand, deck, grave };
let hintCount = 0;
const onlineApi = { pushSnapshot() {}, sendMoveHint() { hintCount++; } };
const environment = { onlineMatchContext: {} };
const fakeWindow = { GwentOnlineMatch: onlineApi };
assert.equal(announceMove(environment, FakeRow, fakeWeather, fakeWindow, { holder }, new FakeRow(), deck, {}), true);
assert.equal(hintCount, 0, "Deck moves must not create center-targeted ghost flights.");
assert.equal(announceMove(environment, FakeRow, fakeWeather, fakeWindow, { holder }, new FakeRow(), grave, {}), true);
assert.equal(hintCount, 0, "Grave moves must use snapshot reconciliation.");
assert.equal(announceMove(environment, FakeRow, fakeWeather, fakeWindow, { holder }, new FakeRow(), hand, {}), true);
assert.equal(hintCount, 1, "Hidden-hand plays still need a temporary flight.");
assert.equal(announceMove(environment, FakeRow, fakeWeather, fakeWindow, { holder }, new FakeRow(), hand, { suppressMoveHint: true }), true);
assert.equal(hintCount, 1, "A batched Muster move must be able to suppress individual flights.");

const addToRowMatch = boardSource.match(/async addCardToRow\(card, row_name, player, source, options = \{\}\)\s*\{([\s\S]*?)\n\t\}/);
assert.ok(addToRowMatch, "Card-to-row placement must support snapshot batching.");
assert.match(addToRowMatch[1], /!options\.deferSnapshot/);

const musterMatch = abilities.match(/muster:\s*\{([\s\S]*?)\n\t\},\n\tspy:/);
assert.ok(musterMatch, "Muster ability definition must exist.");
assert.match(musterMatch[1], /deferSnapshot:\s*true/);
assert.match(musterMatch[1], /suppressMoveHint:\s*true/);
assert.match(musterMatch[1], /GwentOnlineMatch\.pushSnapshot\(\)/);

const handOnlyHints = online.match(/function handleMoveHint\(message\)\s*\{([\s\S]*?)\n    \}/);
assert.ok(handOnlyHints, "Guest move-hint handler must be present.");
assert.match(handOnlyHints[1], /message\.src !== "hand"/);

const battlefieldLookup = online.match(/function findBattlefieldCardForEffect\(uid\)\s*\{([\s\S]*?)\n    \}/);
assert.ok(battlefieldLookup, "Card effects must resolve against actual battlefield cards.");
const findBattlefieldCard = new Function("board", "weather", "uid", battlefieldLookup[1]);
const rowCard = { uid: 41 };
const specialCard = { uid: 42 };
const weatherCard = { uid: 43 };
const row = { cards: [rowCard], special: specialCard };
assert.equal(findBattlefieldCard({ row: [row] }, { cards: [weatherCard] }, 41), rowCard);
assert.equal(findBattlefieldCard({ row: [row] }, { cards: [weatherCard] }, 42), specialCard);
assert.equal(findBattlefieldCard({ row: [row] }, { cards: [weatherCard] }, 43), weatherCard);
assert.equal(findBattlefieldCard({ row: [row] }, { cards: [] }, 99), null);

assert.match(online, /const pendingCardEffects = new Map\(\)/);
assert.match(online, /function flushPendingCardEffects\(\)/);
assert.match(online, /flushPendingCardEffects\(\);/);
assert.match(online, /pendingCardEffects\.clear\(\)/);
assert.match(online, /function handleCardEffect\(message\)[\s\S]*?pendingCardEffects\.set\(message\.uid, pending\)/);
assert.doesNotMatch(online, /function findGuestCardForEffect\(uid\)/);


const pendingMoves = [];
const queueMatch = boot.match(/function onlineQueueRestoredCardAnimation\\(card, oldRect\\)\\s*\\{([\\s\\S]*?)\\n\\}/);
assert.ok(queueMatch, "Snapshot restore must queue card movement animations.");
const queueRestored = new Function("_pendingOnlineCardAnimations", "window", "card", "oldRect", queueMatch[1]);
const element = { style: {}, isConnected: true };
const animatedCard = { elem: element, uid: 901 };
queueRestored(pendingMoves, {}, animatedCard, { left: 10, top: 20 });
assert.equal(pendingMoves.length, 1);
assert.equal(pendingMoves[0].elem, element);
assert.equal(pendingMoves[0].uid, 901);
assert.equal(pendingMoves[0].oldRect.left, 10);
const flushMatch = boot.match(/function onlineFlushRestoredCardAnimations\\(\\)\\s*\\{([\\s\\S]*?)\\n\\}/);
assert.ok(flushMatch, "Queued animations must run in a final flush.");
assert.match(boot, /onlineFlushRestoredCardAnimations\\(\\);\\s*_oldRects\\.clear\\(\\);/);
assert.match(boot, /onlineQueueRestoredCardAnimation\\(desired, oldRect\\)/);
assert.match(boot, /onlineQueueRestoredCardAnimation\\(card, oldRect\\)/);

const effectLookup = online.match(/function findGuestCardForEffect\\(uid\\)\\s*\\{([\\s\\S]*?)\\n    \\}/);
assert.ok(effectLookup, "Guest effects must resolve cards in any active visible container.");
assert.match(effectLookup[1], /player_me\.grave/);
assert.match(effectLookup[1], /player_op\.grave/);
assert.match(effectLookup[1], /elem\.isConnected/);

console.log("Online guest final-layout/effect-target checks passed.");
