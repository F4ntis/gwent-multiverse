"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const match = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const boot = fs.readFileSync(path.join(root, "js", "gwent-boot.js"), "utf8");

function extractBody(source, marker) {
    const start = source.indexOf(marker);
    assert.notEqual(start, -1, "Missing " + marker);
    const open = source.indexOf("{", start);
    assert.notEqual(open, -1, "Missing body for " + marker);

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
    throw new Error("Unclosed body for " + marker);
}

const targetRect = { left: 420, top: 238, width: 44, height: 63.2 };
const sourceRect = { left: 60, top: 700, width: 92, height: 132.4 };
let rectReadCount = 0;
const card = {
    uid: 604,
    _onlineMoveFlight: true,
    elem: {
        parentElement: null,
        style: {
            position: "absolute",
            transform: "translate(360px, -462px)",
            transition: "transform .24s ease",
            visibility: "",
            width: "44px",
            height: "63.2px",
            flex: "0 0 44px",
            minWidth: "0px",
            marginLeft: "",
            marginRight: ""
        },
        getBoundingClientRect() {
            rectReadCount++;
            return this.style.transform ? targetRect : sourceRect;
        }
    }
};
const rowDest = { type: "close" };
const entry = {
    uid: card.uid,
    card,
    temporary: false,
    rowDest,
    timer: 99,
    saved: { ml: "0.09cqw", mr: "0.09cqw" }
};

const removeBody = extractBody(match, "function removeMoveFlight(entry, preserveRowLayout = false, preserveFlightVisual = false)");
const removeFactory = new Function(
    "initialFlights",
    "restoreOnlineRowFlightStyles",
    "clearOnlineRowFlightPreview",
    "clearTimeout",
    "let moveFlights = initialFlights.slice();\n" +
    "return {\n" +
    "  removeMoveFlight(entry, preserveRowLayout = false, preserveFlightVisual = false) {\n" +
    removeBody + "\n" +
    "  },\n" +
    "  flights() { return moveFlights; }\n" +
    "};"
);
let restoredByCleanup = 0;
let clearedRowPreviews = 0;
let timerCleared = null;
const lifecycle = removeFactory(
    [entry],
    () => { restoredByCleanup++; },
    row => { assert.equal(row, rowDest); clearedRowPreviews++; },
    timer => { timerCleared = timer; }
);

// This is the matching-snapshot path: the moving real card must remain at its
// completed flight position until the snapshot reader captures its old rect.
lifecycle.removeMoveFlight(entry, true, true);
assert.equal(lifecycle.flights().length, 0, "A completed flight must leave the active-flight registry.");
assert.equal(timerCleared, 99, "The flight timeout must be cleared.");
assert.equal(restoredByCleanup, 0, "The real guest card must not be reset before snapshot capture.");
assert.equal(clearedRowPreviews, 0, "The target slot must remain reserved for the snapshot.");
assert.equal(card.elem.style.transform, "translate(360px, -462px)");
assert.equal(card.elem.style.width, "44px");
assert.equal(card._onlineMoveFlight, true);

// Run the actual guest DOM position capture while the held transform is still
// applied. The captured rect must be the battlefield destination, not the hand.
const captureBody = extractBody(boot, "function onlineGuestCaptureCardPositions(containers)");
const captureHarness = new Function(
    "board",
    "let _oldRects = new Map();\n" +
    "return {\n" +
    "  onlineGuestCaptureCardPositions(containers) {\n" +
    captureBody + "\n" +
    "  },\n" +
    "  oldRects() { return _oldRects; }\n" +
    "};"
)({ row: [] });
const hand = { cards: [card] };
const handElem = { children: [card.elem] };
card.elem.parentElement = handElem;
captureHarness.onlineGuestCaptureCardPositions([hand]);
assert.deepEqual(captureHarness.oldRects().get(card.uid), targetRect);
assert.equal(rectReadCount, 1, "The snapshot must read the card's position while the flight transform still exists.");

// Now run the production insertion path. It must clear the held transform
// exactly as it commits the same card into the authoritative destination.
const resetBody = extractBody(boot, "function onlineRestoreResetRowCardLayout(card)");
const resetCardLayout = new Function(
    "card", "restoreOnlineRowFlightStyles",
    resetBody
)(() => {});
const addBody = extractBody(boot, "function onlineRestoreAddCard(container, card, index)");
function CardContainer() {}
CardContainer.prototype.addCard = function(cardToAdd, index) {
    this.cards.splice(index, 0, cardToAdd);
    if (this.elem) {
        this.elem.children.splice(index, 0, cardToAdd.elem);
        cardToAdd.elem.parentElement = this.elem;
    }
};
class FakeRow {}
class FakeWeather {}
const insertedAnimations = [];
const restoredUids = new Set();
const addCard = new Function(
    "_restoreUsedUids", "_oldRects", "Row", "CardContainer",
    "onlineRestoreResetRowCardLayout", "onlineGuestSetInspectableCard",
    "onlineQueueRestoredCardAnimation",
    "return function onlineRestoreAddCard(container, card, index) {\n" +
    addBody + "\n};"
)(
    restoredUids,
    captureHarness.oldRects(),
    FakeRow,
    CardContainer,
    resetCardLayout,
    () => {},
    (restoredCard, oldRect) => insertedAnimations.push({ uid: restoredCard.uid, oldRect })
);
const weather = Object.assign(new FakeWeather(), {
    cards: [],
    elem: { children: [] },
    resize() {}
});
addCard(weather, card, 0);

assert.equal(restoredUids.has(card.uid), true);
assert.equal(card.elem.style.transform, "");
assert.equal(card.elem.style.transition, "");
assert.equal(card.elem.style.position, "relative");
assert.equal(card.elem.style.width, "");
assert.equal(card.elem.style.height, "");
assert.equal(card._onlineMoveFlight, undefined);
assert.equal(card.elem.parentElement, weather.elem);
assert.equal(insertedAnimations.length, 1);
assert.deepEqual(insertedAnimations[0], { uid: card.uid, oldRect: targetRect },
    "FLIP must start from the completed destination rect, not replay the hand-to-row flight.");

// A rejected move follows the opposite path: restore the original appearance
// and release the placeholder immediately.
const rejectedCard = {
    uid: 605,
    elem: {
        style: {
            position: "absolute",
            transform: "translate(200px, -100px)",
            transition: "transform .24s ease",
            visibility: "hidden",
            marginLeft: "12px",
            marginRight: "-20px"
        }
    },
    _onlineMoveFlight: true
};
let rejectRestoreCount = 0;
let rejectPreviewCount = 0;
const rejectedEntry = {
    card: rejectedCard,
    temporary: false,
    rowDest,
    timer: 100,
    saved: { ml: "0.03cqw", mr: "0.03cqw" }
};
const rejectedLifecycle = removeFactory(
    [rejectedEntry],
    value => {
        rejectRestoreCount++;
        value.elem.style.transform = "";
        value.elem.style.visibility = "";
        value.elem.style.position = "";
        value.elem.style.transition = "";
        delete value._onlineMoveFlight;
    },
    () => { rejectPreviewCount++; },
    () => {}
);
rejectedLifecycle.removeMoveFlight(rejectedEntry);
assert.equal(rejectedLifecycle.flights().length, 0);
assert.equal(rejectRestoreCount, 1);
assert.equal(rejectPreviewCount, 1);
assert.equal(rejectedCard.elem.style.transform, "");
assert.equal(rejectedCard.elem.style.marginLeft, "0.03cqw");
assert.equal(rejectedCard._onlineMoveFlight, undefined);

// Resetting a match must not pass Array.forEach's numeric index into the
// preserveRowLayout boolean argument.
assert.match(match, /moveFlights\.slice\(\)\.forEach\(entry => removeMoveFlight\(entry\)\)/);

console.log("Online snapshot placement lifecycle tests passed.");
