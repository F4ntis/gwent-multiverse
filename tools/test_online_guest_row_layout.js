"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const boot = fs.readFileSync(path.join(root, "js", "gwent-boot.js"), "utf8");
const css = fs.readFileSync(path.join(root, "style.css"), "utf8");
const boardSource = fs.readFileSync(path.join(root, "js", "gwent-board.js"), "utf8");
const abilities = fs.readFileSync(path.join(root, "js", "abilities.js"), "utf8");
const systems = fs.readFileSync(path.join(root, "js", "gwent-systems.js"), "utf8");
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


const boardMainRule = css.match(/main\s*\{([^}]+)\}/);
assert.ok(boardMainRule, "The game board must define its own inline-size container.");
assert.match(boardMainRule[1], /container-type\s*:\s*inline-size\s*;/);

const normalRowCardRule = css.match(/\.field-row\s*>\s*\.row-cards\s*>\s*\.card\s*\{([^}]+)\}/);
assert.ok(normalRowCardRule, "Normal row cards need responsive board-relative sizing.");
assert.match(normalRowCardRule[1], /flex\s*:\s*0\s+1\s+4\.45cqw\s*;/);
assert.match(normalRowCardRule[1], /min-width\s*:\s*1\.8cqw\s*;/);

const specialRowCardRule = css.match(/\.field-row\s*>\s*\.row-special\s*>\s*\.card\s*\{([^}]+)\}/);
assert.ok(specialRowCardRule, "Special row cards need the same board-relative sizing.");
assert.match(specialRowCardRule[1], /flex\s*:\s*0\s+0\s+4\.45cqw\s*;/);
assert.match(specialRowCardRule[1], /min-width\s*:\s*1\.8cqw\s*;/);

const resizeMethod = boardSource.match(/resizeCardContainer\(overlap_count, gap, coef, unit = "vw", cardWidth = 4\.45\)\s*\{([\s\S]*?)\n\t\}/);
assert.ok(resizeMethod, "Card spacing must accept the rendered board's sizing unit.");
assert.match(resizeMethod[1], /gap \+ unit/);
assert.match(resizeMethod[1], /defineCardRowMargin\(n, coef, unit\)/);
assert.match(boardSource, /clearOnlineRowFlightPreview\(this, false\)/);


const prepareFlightMatch = systems.match(/function prepareOnlineRowFlightLayout\(card, row\)\s*\{([\s\S]*?)\n\}/);
assert.ok(prepareFlightMatch, "Online row flights must reserve the final battlefield slot.");
const restoreFlightMatch = systems.match(/function restoreOnlineRowFlightStyles\(card\)\s*\{([\s\S]*?)\n\}/);
assert.ok(restoreFlightMatch, "Online row flights must restore their source dimensions.");
const clearPreviewMatch = systems.match(/function clearOnlineRowFlightPreview\(row, restore = true\)\s*\{([\s\S]*?)\n\}/);
assert.ok(clearPreviewMatch, "A rejected move must release its reserved row slot.");

const flightBoard = { getBoundingClientRect: () => ({ width: 1000 }) };
const flightRowRect = { left: 200, top: 50, width: 400, height: 100 };
const flightChildren = [];
function makeFlightElement() {
  const elem = {
    style: {},
    parentElement: null,
    animated: false,
    getBoundingClientRect() {
      const index = flightChildren.indexOf(this);
      return {
        left: flightRowRect.left + Math.max(0, index) * 50,
        top: flightRowRect.top,
        width: 44.5,
        height: 44.5 * 444 / 309
      };
    },
    animate() { this.animated = true; }
  };
  return elem;
}
const flightRowElement = {
  children: flightChildren,
  style: {},
  classList: {
    values: new Set(),
    add(value) { this.values.add(value); },
    remove(value) { this.values.delete(value); }
  },
  getBoundingClientRect: () => flightRowRect,
  get offsetWidth() { return flightRowRect.width; },
  appendChild(node) {
    if (node.parentElement) {
      const old = node.parentElement.children;
      const oldIndex = old.indexOf(node);
      if (oldIndex >= 0) old.splice(oldIndex, 1);
    }
    flightChildren.push(node);
    node.parentElement = this;
    return node;
  },
  removeChild(node) {
    const index = flightChildren.indexOf(node);
    assert.notEqual(index, -1);
    flightChildren.splice(index, 1);
    node.parentElement = null;
    return node;
  }
};
const firstExistingElem = makeFlightElement();
const secondExistingElem = makeFlightElement();
const firstExisting = { order: 1, elem: firstExistingElem };
const secondExisting = { order: 3, elem: secondExistingElem };
flightRowElement.appendChild(firstExistingElem);
flightRowElement.appendChild(secondExistingElem);
firstExistingElem.style.marginLeft = firstExistingElem.style.marginRight = "0.02cqw";
secondExistingElem.style.marginLeft = secondExistingElem.style.marginRight = "0.02cqw";

const flightStyle = { width: "60px", height: "86px", flex: "0 0 60px", minWidth: "3px" };
const flightCard = {
  order: 2,
  elem: Object.assign(makeFlightElement(), { style: flightStyle }),
  isSpecial: () => false
};
const flightRow = {
  elem: flightRowElement,
  cards: [firstExisting, secondExisting],
  resizeCalls: 0,
  resize() {
    this.resizeCalls++;
    const preview = this._onlineRowFlightPreview;
    const predicted = preview ? preview.cards.filter(
      item => !this.cards.includes(item)
    ).length : 0;
    const count = this.cards.length + predicted;
    const margin = count < 10 ? "0.09cqw" : "dense-row-margin";
    this.cards.forEach(item => {
      item.elem.style.marginLeft = item.elem.style.marginRight = margin;
    });
    if (preview) preview.placeholders.forEach(slot => {
      slot.style.marginLeft = slot.style.marginRight = margin;
    });
  }
};
const flightDocument = {
  querySelector: () => flightBoard,
  getElementById: () => ({ offsetWidth: 1000 }),
  createElement: () => makeFlightElement()
};
const prepareFlight = new Function(
  "card", "row", "document", "window", "Card", prepareFlightMatch[1]
);
const restoreFlight = new Function("card", restoreFlightMatch[1]);
const clearFlightPreview = new Function("row", "restore", clearPreviewMatch[1]);
const target = prepareFlight(
  flightCard,
  flightRow,
  flightDocument,
  { innerWidth: 1000 },
  { compare: (a, b) => a.order - b.order }
);
assert.ok(target, "An occupied row must produce an exact slot target.");
assert.equal(target.left, 250,
  "The incoming card must target the reserved slot between the two existing cards.");
assert.equal(target.top, 50);
assert.equal(target.width, 44.5);
assert.equal(flightChildren.length, 3,
  "The invisible destination slot must remain in the row throughout the flight.");
assert.equal(flightChildren[1], flightRow._onlineRowFlightPreview.placeholders.get(flightCard));
assert.ok(flightRowElement.classList.values.has("online-row-preview"));
assert.equal(firstExistingElem.style.marginLeft, "0.09cqw");
assert.equal(secondExistingElem.style.marginRight, "0.09cqw");
assert.equal(secondExistingElem.animated, true,
  "Existing cards must animate aside while the incoming slot is reserved.");
assert.equal(flightStyle.width, "44.5px");
assert.equal(flightStyle.height, String(44.5 * 444 / 309) + "px");
assert.equal(flightStyle.flex, "0 0 44.5px");
assert.equal(flightStyle.minWidth, "0px");
assert.deepEqual(flightCard._onlineRowFlightStyles, {
  width: "60px", height: "86px", flex: "0 0 60px", minWidth: "3px"
});
restoreFlight(flightCard);
assert.equal(flightStyle.width, "60px");
assert.equal(flightStyle.height, "86px");
assert.equal(flightStyle.flex, "0 0 60px");
assert.equal(flightStyle.minWidth, "3px");
assert.equal(flightCard._onlineRowFlightStyles, undefined);

clearFlightPreview(flightRow, true);
assert.equal(flightChildren.length, 2, "A rejected flight must release its reserved slot.");
assert.equal(flightRowElement.classList.values.has("online-row-preview"), false);
assert.equal(firstExistingElem.style.marginLeft, "0.02cqw");
assert.equal(secondExistingElem.style.marginRight, "0.02cqw");
assert.equal(flightRow._onlineRowFlightPreview, undefined);


const translateMatch = systems.match(/async function translateTo\(card, container_source, container_dest, hold\)\s*\{([\s\S]*?)\n\}/);
assert.ok(translateMatch, "Card movement must use the common translateTo implementation.");
assert.match(translateMatch[1], /prepareOnlineRowFlightLayout\(card, container_dest\)/);
assert.match(translateMatch[1], /rowFlight\.left - currentRect\.left/);
assert.match(translateMatch[1], /restoreOnlineRowFlightStyles\(card\)/);


const resizeCardContainerMatch = boardSource.match(/resizeCardContainer\(overlap_count, gap, coef, unit = "vw", cardWidth = 4\.45\)\s*\{([\s\S]*?)\n\t\}/);
assert.ok(resizeCardContainerMatch, "Row spacing must use the authoritative model card list.");
const resizeCardContainer = new Function("overlap_count", "gap", "coef", "unit", "cardWidth",
  resizeCardContainerMatch[1]);
const modelCardElements = [{ style: {} }, { style: {} }];
const modelCards = modelCardElements.map(elem => ({ elem }));
const unrelatedDomCards = Array.from({ length: 11 }, () => ({ style: { marginLeft: "", marginRight: "" } }));
const fakeRowElem = {
  children: unrelatedDomCards,
  getElementsByClassName() { return unrelatedDomCards; }
};
resizeCardContainer.call({
  elem: fakeRowElem,
  cards: modelCards
}, 10, 0.09, 0.00275, "cqw", 4.45);
assert.equal(modelCardElements[0].style.marginLeft, "0.09cqw",
  "A two-card row must retain normal spacing even when extra temporary DOM nodes exist.");
assert.equal(modelCardElements[1].style.marginRight, "0.09cqw");
assert.equal(unrelatedDomCards[0].style.marginLeft, "",
  "Temporary DOM elements must not participate in authoritative row spacing.");


const reconcileContainerSource = boot.match(/function onlineGuestReconcileContainer\(container, desired, containers\)\s*\{([\s\S]*?)\n\}/);
assert.ok(reconcileContainerSource, "Guest snapshots must reconcile row containers.");
assert.match(reconcileContainerSource[1], /clearOnlineRowFlightPreview\(container, false\)/);
assert.match(reconcileContainerSource[1], /onlineGuestHasPendingRowFlight\(container\)/);
assert.match(boot, /function onlineGuestHasPendingRowFlight\(row\)/);
assert.match(online, /hasPendingMoveFlightForRow\(row\)/);
assert.match(boardSource, /clearOnlineRowFlightPreview\(this, false\)/);
assert.match(online, /rowDest: dest instanceof Row \? dest : null/);
assert.match(online, /removeMoveFlight\(entry, true, true\)/,
  "A completed real guest flight must remain at its destination until snapshot capture.");
assert.match(css, /\.field-row\s*>\s*\.row-cards\s*>\s*\.online-row-flight-slot\s*\{/);

assert.match(boardSource, /board\.getRow\(card, rowName, this\)/,
  "String row selections must be resolved using the player executing the action.");
assert.match(boardSource, /board\.moveTo\(card, targetRow, this\.hand\)/,
  "A resolved Row object must be passed to moveTo so card.holder cannot remap it.");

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
  assert.equal(style[property], "", "Stale row-card style must be cleared: " + property);
}


const normalizeMatch = boot.match(/function onlineGuestNormalizeRowLayout\(container\)\s*\{([\s\S]*?)\n\}/);
assert.ok(normalizeMatch, "Guest row DOM must be normalized after each snapshot.");

class FakeRowForNormalize {}
const makeCardElement = () => ({ style: {} });
const firstElem = makeCardElement();
const secondElem = makeCardElement();
const staleElem = makeCardElement();
const rowElem = {
  style: {},
  children: [staleElem, secondElem, firstElem],
  insertBefore(node, reference) {
    const currentIndex = this.children.indexOf(node);
    if (currentIndex >= 0) this.children.splice(currentIndex, 1);
    const targetIndex = reference ? this.children.indexOf(reference) : this.children.length;
    this.children.splice(targetIndex < 0 ? this.children.length : targetIndex, 0, node);
  },
  removeChild(node) {
    const index = this.children.indexOf(node);
    assert.notEqual(index, -1, "Only existing row nodes can be removed.");
    this.children.splice(index, 1);
  }
};
const firstCard = { elem: firstElem };
const secondCard = { elem: secondElem };
let rowResizeCalls = 0;
const normalizeRow = new Function(
  "Row", "container", "onlineGuestHasPendingRowFlight", normalizeMatch[1]
);
const fakeRowContainer = new FakeRowForNormalize();
Object.assign(fakeRowContainer, {
  elem: rowElem,
  cards: [firstCard, secondCard],
  resize() { rowResizeCalls++; }
});
normalizeRow(FakeRowForNormalize, fakeRowContainer, () => false);

const pendingRowElem = {
  style: {},
  children: [staleElem, secondElem, firstElem]
};
const pendingRow = new FakeRowForNormalize();
Object.assign(pendingRow, {
  elem: pendingRowElem,
  cards: [firstCard, secondCard],
  resize() { throw new Error("A stale snapshot must not reflow an active flight row."); }
});
normalizeRow(FakeRowForNormalize, pendingRow, () => true);
assert.deepEqual(pendingRowElem.children, [staleElem, secondElem, firstElem],
  "A stale snapshot must leave the row DOM and reserved flight slot untouched.");
assert.deepEqual(rowElem.children, [firstElem, secondElem],
  "Guest row DOM must exactly match the authoritative card order and remove stale nodes.");
assert.equal(rowResizeCalls, 1, "Row spacing must be recalculated after DOM reconciliation.");
for (const cardElem of [firstElem, secondElem]) {
  assert.equal(cardElem.style.position, "relative");
  for (const property of [
    "left", "right", "top", "bottom", "transform", "transition",
    "marginLeft", "marginRight", "marginTop", "marginBottom",
    "width", "height", "flex", "order", "visibility"
  ]) {
    assert.equal(cardElem.style[property], "",
      "Transient card styling must be cleared: " + property);
  }
}


const specialNormalizeMatch = boot.match(/function onlineGuestNormalizeSpecialLayout\(row\)\s*\{([\s\S]*?)\n\}/);
assert.ok(specialNormalizeMatch, "Special-row cards must be normalized on every guest snapshot.");
const specialCardElem = {
  style: {
    position: "absolute",
    left: "18px",
    transform: "translate(30px, 12px)",
    width: "120px",
    height: "170px",
    flex: "1 1 auto",
    marginLeft: "12px"
  },
  classList: { add() {} },
  parentElement: null
};
const orphanSpecialElem = { style: {}, parentElement: null };
const wrongParent = { children: [specialCardElem] };
specialCardElem.parentElement = wrongParent;
const specialElem = {
  style: {},
  children: [orphanSpecialElem],
  removeChild(node) {
    const index = this.children.indexOf(node);
    assert.notEqual(index, -1);
    this.children.splice(index, 1);
    node.parentElement = null;
  },
  appendChild(node) {
    if (node.parentElement) {
      const oldParent = node.parentElement;
      const oldIndex = oldParent.children.indexOf(node);
      if (oldIndex >= 0) oldParent.children.splice(oldIndex, 1);
    }
    node.parentElement = this;
    this.children.push(node);
  }
};
const fakeSpecialCard = { elem: specialCardElem };
const normalizeSpecial = new Function(
  "onlineRestoreResetRowCardLayout",
  "row",
  specialNormalizeMatch[1]
);
normalizeSpecial(card => {
  const style = card.elem.style;
  style.position = "relative";
  for (const key of [
    "left", "right", "top", "bottom", "transform", "transition",
    "marginLeft", "marginRight", "marginTop", "marginBottom",
    "visibility", "width", "height", "flex", "order"
  ]) style[key] = "";
}, { elem_special: specialElem, special: fakeSpecialCard });
assert.deepEqual(specialElem.children, [specialCardElem],
  "Special slot must contain exactly the card referenced by row.special.");
assert.equal(specialCardElem.parentElement, specialElem,
  "Special card must be moved back into its authoritative slot.");
assert.equal(specialElem.style.display, "flex");
assert.equal(specialCardElem.style.position, "relative");
for (const property of [
  "left", "transform", "width", "height", "flex", "marginLeft"
]) {
  assert.equal(specialCardElem.style[property], "",
    "Special card transient styles must be reset: " + property);
}

const specialCssRule = css.match(/\.field-row\s*>\s*\.row-special\s*>\s*\.card\s*\{([^}]+)\}/);
assert.ok(specialCssRule, "Special-slot cards must use the same battlefield dimensions as regular cards.");
assert.match(specialCssRule[1], /aspect-ratio\s*:\s*309\s*\/\s*444\s*;/);
assert.match(specialCssRule[1], /flex\s*:\s*0\s+0\s+4\.45cqw\s*;/);
const fullRestoreSpecial = boot.match(/if \(rowState\.special\) \{([\s\S]*?)\n\s*\}\n\s*onlineGuestNormalizeSpecialLayout\(row\);/);
assert.ok(fullRestoreSpecial, "Full snapshot rebuild must normalize special cards too.");
assert.match(fullRestoreSpecial[1], /onlineRestoreResetRowCardLayout\(card\)/);
assert.match(fullRestoreSpecial[1], /row\.elem_special\.appendChild\(card\.elem\)/);

const addCardMatch = boot.match(/function onlineRestoreAddCard\(container, card, index\)\s*\{([\s\S]*?)\n\}/);
assert.ok(addCardMatch, "Both snapshot restore paths must use the shared card insertion helper.");
assert.match(addCardMatch[1], /container instanceof Row \|\| card\._onlineMoveFlight \|\| card\._onlineRowFlightStyles/);
assert.match(addCardMatch[1], /onlineRestoreResetRowCardLayout\(card\)/,
  "Held flight styles must be reset when the snapshot commits the card into any destination container.");
assert.match(addCardMatch[1], /onlineQueueRestoredCardAnimation\(card, oldRect\)/);
assert.doesNotMatch(addCardMatch[1], /onlineAnimateMove\(/);

const reconcileMatch = boot.match(/function onlineGuestReconcileSnapshot\(options, context\)\s*\{([\s\S]*?)\n\}/);
assert.ok(reconcileMatch, "Guest snapshots must be reconciled through the expected function.");
assert.match(
  reconcileMatch[1],
  /onlineGuestCaptureCardPositions\(containers\);\s*\/\/ Save visual positions first[\s\S]*?board\.row\.forEach\(row => row\.cards\.forEach\(onlineRestoreResetRowCardLayout\)\);/
);
assert.match(reconcileMatch[1], /onlineFlushRestoredCardAnimations\(\);/);

// Deck/grave moves use the authoritative snapshot's real old/new card
// rectangles. Only hidden-hand plays use temporary flight stand-ins.
const announceMatch = boardSource.match(/announceMove\(card, dest, source, options = \{\}\)\s*\{([\s\S]*?)\n\t\}/);
assert.ok(announceMatch, "Online movement announcements must expose per-move options.");
const announceMove = new Function(
  "game", "Row", "weather", "window", "card", "dest", "source", "options",
  "player_me", "player_op", announceMatch[1]
);
class FakeRow {}
const fakeWeather = {};
const hand = {}, opponentHand = {}, deck = {}, grave = {};
const holder = { hand, deck, grave };
const player_me = { hand };
const player_op = { hand: opponentHand };
let hintCount = 0;
const onlineApi = { pushSnapshot() {}, sendMoveHint() { hintCount++; } };
const environment = { onlineMatchContext: {} };
const fakeWindow = { GwentOnlineMatch: onlineApi };
const announce = (source, options = {}) => announceMove(
  environment, FakeRow, fakeWeather, fakeWindow, { holder }, new FakeRow(), source, options,
  player_me, player_op
);
assert.equal(announce(deck), true);
assert.equal(hintCount, 0, "Deck moves must not create center-targeted ghost flights.");
assert.equal(announce(grave), true);
assert.equal(hintCount, 0, "Grave moves must use snapshot reconciliation.");
assert.equal(announce(hand), true);
assert.equal(hintCount, 1, "The local player's real hand must create a move hint.");
assert.equal(announce(opponentHand), true);
assert.equal(hintCount, 2, "The opponent's real hand must also create a move hint.");
assert.equal(announce(hand, { suppressMoveHint: true }), true);
assert.equal(hintCount, 2, "Batched moves can suppress individual flights.");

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

// A whole snapshot adds several cards before measuring any destination.
// Verify queuing stores source rects and the final flush consumes the batch.
const pendingMoves = [];
const queueMatch = boot.match(/function onlineQueueRestoredCardAnimation\(card, oldRect\)\s*\{([\s\S]*?)\n\}/);
assert.ok(queueMatch, "Snapshot restore must queue card movement animations.");
const queueRestored = new Function("_pendingOnlineCardAnimations", "window", "card", "oldRect", queueMatch[1]);
const element = { style: {}, isConnected: true };
const animatedCard = { elem: element, uid: 901 };
queueRestored(pendingMoves, {}, animatedCard, { left: 10, top: 20 });
assert.equal(pendingMoves.length, 1);
assert.equal(pendingMoves[0].elem, element);
assert.equal(pendingMoves[0].uid, 901);
assert.equal(pendingMoves[0].oldRect.left, 10);
const flushMatch = boot.match(/function onlineFlushRestoredCardAnimations\(\)\s*\{([\s\S]*?)\n\}/);
assert.ok(flushMatch, "Queued animations must run in a final flush.");
assert.match(boot, /onlineFlushRestoredCardAnimations\(\);\s*_oldRects\.clear\(\);/);
assert.match(boot, /onlineQueueRestoredCardAnimation\(desired, oldRect\)/);
assert.match(boot, /onlineQueueRestoredCardAnimation\(card, oldRect\)/);
assert.match(boot, /onlineFlushRestoredCardAnimations\(\);\s*_oldRects\.clear\(\);/);

// Effects resolve against the connected real card in any active visible
// container, including the graveyard.
const effectLookup = online.match(/function findGuestCardForEffect\(uid(?:, location)?\)\s*\{([\s\S]*?)\n    \}/);
assert.ok(effectLookup, "Guest effects must resolve cards in any active visible container.");
assert.match(effectLookup[1], /player_me\.hand/);
assert.match(effectLookup[1], /player_me\.grave/);
assert.match(effectLookup[1], /player_op\.hand/);
assert.match(effectLookup[1], /player_op\.grave/);
assert.match(effectLookup[1], /elem\.isConnected/);
assert.match(online, /const pendingCardEffects = new Map\(\)/);
assert.match(online, /function flushPendingCardEffects\(\)/);
assert.match(online, /flushPendingCardEffects\(\);/);
assert.match(online, /pendingCardEffects\.clear\(\)/);
assert.match(online, /function handleCardEffect\(message\)[\s\S]*?pendingCardEffects\.set\(message\.uid, pending\)/);

console.log("Online guest final-layout/effect-target checks passed.");
