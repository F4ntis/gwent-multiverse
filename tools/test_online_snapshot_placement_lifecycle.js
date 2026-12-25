"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const match = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const boot = fs.readFileSync(path.join(root, "js", "gwent-boot.js"), "utf8");
const systems = fs.readFileSync(path.join(root, "js", "gwent-systems.js"), "utf8");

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
const originalSourceCard = {
    uid: card.uid,
    elem: { style: { visibility: "hidden" } },
    _onlineMoveFlight: true
};
const entry = {
    uid: card.uid,
    card,
    temporary: false,
    sourceCard: originalSourceCard,
    sourceVisibility: "",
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
assert.equal(originalSourceCard.elem.style.visibility, "hidden",
    "A matched overlay must keep the original model card hidden until the snapshot reparents it.");
assert.equal(originalSourceCard._onlineMoveFlight, true);

// Run the actual guest DOM position capture while the held transform is still
// applied. The captured rect must be the battlefield destination, not the hand.
const captureBody = extractBody(boot, "function onlineGuestCaptureCardPositions(containers)");
const captureWindow = { GwentSkipFlipUids: new Set() };
const captureHarness = new Function(
    "board", "window",
    "let _oldRects = new Map();\n" +
    "return {\n" +
    "  onlineGuestCaptureCardPositions(containers) {\n" +
    captureBody + "\n" +
    "  },\n" +
    "  oldRects() { return _oldRects; }\n" +
    "};"
)({ row: [] }, captureWindow);
const hand = { cards: [card] };
const handElem = { children: [card.elem] };
card.elem.parentElement = handElem;
captureHarness.onlineGuestCaptureCardPositions([hand]);
assert.deepEqual(captureHarness.oldRects().get(card.uid), targetRect);
assert.equal(rectReadCount, 1, "The snapshot must read the card's position while the flight transform still exists.");

captureWindow.GwentSkipFlipUids.add(card.uid);
captureHarness.onlineGuestCaptureCardPositions([hand]);
assert.equal(captureHarness.oldRects().has(card.uid), false,
    "A card already flown by move_hint must not be captured at its hidden source hand position.");
captureWindow.GwentSkipFlipUids.clear();
captureHarness.onlineGuestCaptureCardPositions([hand]);
assert.deepEqual(captureHarness.oldRects().get(card.uid), targetRect);

// Now run the production insertion path. It must clear the held transform
// exactly as it commits the same card into the authoritative destination.
const resetBody = extractBody(boot, "function onlineRestoreResetRowCardLayout(card)");
const resetCardLayout = new Function(
    "restoreOnlineRowFlightStyles",
    "return function onlineRestoreResetRowCardLayout(card) {\n" + resetBody + "\n};"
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
const rejectedSourceCard = {
    elem: { style: { visibility: "hidden" } },
    _onlineMoveFlight: true
};
const rejectedEntry = {
    card: rejectedCard,
    temporary: false,
    sourceCard: rejectedSourceCard,
    sourceVisibility: "",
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
assert.equal(rejectedSourceCard.elem.style.visibility, "",
    "Rejecting the move must reveal the real source card again.");
assert.equal(rejectedSourceCard._onlineMoveFlight, undefined);

// Resetting a match must not pass Array.forEach's numeric index into the
// preserveRowLayout boolean argument.
assert.match(match, /moveFlights\.slice\(\)\.forEach\(entry => removeMoveFlight\(entry\)\)/);

// Canonical snapshots preserve stable card and seat identity, including artwork metadata.
const serializeBody = extractBody(match, "function serializeCard(card, seats)");
const serializeCard = new Function(
    "card", "seats", "userIdOf", serializeBody
);
const serialized = serializeCard({
    uid: 700,
    name: "Twin Unit",
    faction: "guest-faction",
    filename: "guest-copy.png",
    artwork: "guest-copy-art.png",
    row: "ranged",
    collection: "night-city",
    basePower: 5,
    damage: 1,
    dynamicBonus: 2,
    power: 6,
    owner: "guest",
    holder: "host"
}, { me: "host-id", op: "guest-id" }, (player, seats) =>
    player === "guest" ? seats.op : player === "host" ? seats.me : null
);
assert.deepEqual({
    uid: serialized.uid,
    faction: serialized.faction,
    filename: serialized.filename,
    artwork: serialized.artwork,
    row: serialized.row,
    collection: serialized.collection,
    ownerUserId: serialized.ownerUserId,
    holderUserId: serialized.holderUserId
}, {
    uid: 700,
    faction: "guest-faction",
    filename: "guest-copy.png",
    artwork: "guest-copy-art.png",
    row: "ranged",
    collection: "night-city",
    ownerUserId: "guest-id",
    holderUserId: "host-id"
});

// The guest's incremental restore must pick the exact card variant from a
// pool containing duplicate names, then adopt the host UID and metadata.
const resolveCardBody = extractBody(
    boot,
    "function onlineGuestResolveCard(serialized, fallbackFaction, ownerPlayer, available, used, playersByUserId)"
);
const restoreCardStateBody = extractBody(
    boot,
    "function onlineRestoreCardState(card, serialized, playersByUserId)"
);
const restoreCardState = new Function(
    "card", "serialized", "playersByUserId", restoreCardStateBody
);
function TestCard(data, owner) {
    Object.assign(this, {
        name: data.name,
        faction: data.deck,
        filename: data.filename,
        row: data.row,
        collection: data.collection || "",
        artwork: data.artwork || "",
        owner,
        holder: owner,
        power: Number(data.strength) || 0
    });
}
TestCard._uidCounter = 1;
TestCard.prototype.setPower = function(power) { this.power = power; };

const guestOwner = { deck: { faction: "guest-faction" } };
const hostOwner = { deck: { faction: "host-faction" } };
const hostVariant = {
    name: "Twin Unit",
    faction: "host-faction",
    filename: "host-copy.png",
    owner: hostOwner,
    holder: hostOwner,
    uid: 10
};
const guestVariant = {
    name: "Twin Unit",
    faction: "guest-faction",
    filename: "guest-copy.png",
    owner: guestOwner,
    holder: guestOwner,
    uid: 11,
    setPower(power) { this.power = power; }
};
const availableCards = new Set([hostVariant, guestVariant]);
const usedCards = new Set();
const cardCache = new Map();
const restored = new Function(
    "ONLINE_CARD_CACHE", "_restoreUsedUids", "Card", "onlineRestoreCardState", "card_dict",
    "return function onlineGuestResolveCard(serialized, fallbackFaction, ownerPlayer, available, used, playersByUserId) {\n" +
        resolveCardBody + "\n};"
)(
    cardCache,
    new Set(),
    TestCard,
    restoreCardState,
    [
        { name: "Twin Unit", deck: "host-faction", filename: "host-copy.png", row: "close" },
        { name: "Twin Unit", deck: "guest-faction", filename: "guest-copy.png", row: "ranged", collection: "night-city", artwork: "guest-copy-art.png" }
    ]
);
const restoredGuestCard = restored({
    uid: 744,
    name: "Twin Unit",
    faction: "guest-faction",
    filename: "guest-copy.png",
    artwork: "guest-copy-art.png",
    row: "ranged",
    collection: "night-city",
    ownerUserId: "guest-id",
    holderUserId: "host-id",
    power: 9
}, "guest-faction", guestOwner, availableCards, usedCards, {
    "guest-id": guestOwner,
    "host-id": hostOwner
});
assert.equal(restoredGuestCard, guestVariant,
    "Restore must not substitute a different same-name card from the host's deck.");
assert.equal(restoredGuestCard.uid, 744);
assert.equal(restoredGuestCard.filename, "guest-copy.png");
assert.equal(restoredGuestCard.artwork, "guest-copy-art.png");
assert.equal(restoredGuestCard.row, "ranged");
assert.equal(restoredGuestCard.collection, "night-city");
assert.equal(restoredGuestCard.owner, guestOwner);
assert.equal(restoredGuestCard.holder, hostOwner);
assert.equal(restoredGuestCard.power, 9);
assert.equal(availableCards.has(hostVariant), true);
assert.equal(availableCards.has(guestVariant), false);
assert.equal(usedCards.has(guestVariant), true);

// The snapshot watermark advances only through a contiguous prefix of committed
// visual events. An intermediate snapshot cannot claim a later card's move.
const ledgerBody = extractBody(match, "function createHostVisualEventLedger()");
const buildLedger = new Function(
    "return function createHostVisualEventLedger() {\n" + ledgerBody + "\n};"
)();
const ledger = buildLedger();
const firstMoveSeq = ledger.nextSequence();
assert.equal(firstMoveSeq, 1);
assert.equal(ledger.record(firstMoveSeq, "move_hint", { uid: 801 }), true);
assert.equal(ledger.sent, 1);
assert.equal(ledger.committed, 0,
    "A move_hint remains uncommitted until the host inserts the card into its destination.");

const followingEffectSeq = ledger.nextSequence();
ledger.record(followingEffectSeq, "card_effect", { uid: 801 });
assert.equal(ledger.sent, 2);
assert.equal(ledger.committed, 0,
    "A later instant event cannot overtake an earlier uncommitted card movement.");

assert.equal(ledger.commitCard({ uid: 801 }), true);
assert.equal(ledger.committed, 2,
    "Committing the earlier card movement releases the contiguous committed event prefix.");

const secondCardSeq = ledger.nextSequence();
ledger.record(secondCardSeq, "move_hint", { uid: 802 });
const thirdCardSeq = ledger.nextSequence();
ledger.record(thirdCardSeq, "move_hint", { uid: 803 });
assert.equal(ledger.committed, 2);
assert.equal(ledger.commitCard({ uid: 802 }), true);
assert.equal(ledger.committed, secondCardSeq,
    "A snapshot after the first placement must not claim the second card's pending move.");
assert.equal(ledger.commitCard({ uid: 803 }), true);
assert.equal(ledger.committed, thirdCardSeq);
ledger.reset();
assert.equal(ledger.sent, 0);
assert.equal(ledger.committed, 0);

assert.match(match, /eventSeq:\s*hostVisualEventLedger\.committed/,
    "Snapshots must advertise the committed watermark, not every event already sent.");
assert.match(match, /hostVisualEventLedger\.record\(seq, kind, safePayload\)/);
assert.match(match, /function commitMoveHint\(card\)/);
const boardSource = fs.readFileSync(path.join(root, "js", "gwent-board.js"), "utf8");
const moveToMatch = boardSource.match(/async moveTo\(card, dest, source\)\s*\{([\s\S]*?)\n\t\}/);
assert.ok(moveToMatch);
assert.match(moveToMatch[1], /await dest\.addCard\(movedCard\)/);
assert.match(moveToMatch[1], /commitMoveHint\(card\)/,
    "The host must commit a visual move only after its authoritative model insertion.");

// The production translate() path must complete the flight and remove its
// transform without starting a second CSS transition back to the source.
(async function testTranslateLanding() {
const translateBody = extractBody(systems, "async function translate(elem, x, y, hold)");
const runTranslate = new Function(
    "document", "game", "sleep",
    "return async function translate(elem, x, y, hold) {\n" + translateBody + "\n};"
);
const dimensions = { offsetWidth: 1000 };
const mockDocument = { getElementById: id => id === "dimensions" ? dimensions : null };
const durations = [];
const mockSleep = async ms => { durations.push(ms); };
const makeFlightElem = () => ({
    offsetWidth: 44,
    style: { marginLeft: "0.09cqw", marginRight: "0.09cqw", transform: "", transition: "" }
});
const onlineGame = { onlineMatchContext: { mode: "classic" } };
const heldElem = makeFlightElem();
await runTranslate(mockDocument, onlineGame, mockSleep)(heldElem, 420, -180, true);
assert.equal(durations.at(-1), 250);
assert.equal(heldElem.style.transform, "translate(42vw, -18vw)");
assert.equal(heldElem.style.transition, "none",
    "The guest must keep the landed card at its target without a default-duration return transition.");
assert.equal(heldElem.style.marginLeft, "");
assert.equal(heldElem.style.marginRight, "-4.4vw");

const committedElem = makeFlightElem();
await runTranslate(mockDocument, onlineGame, mockSleep)(committedElem, 420, -180, false);
assert.equal(committedElem.style.transform, "");
assert.equal(committedElem.style.marginLeft, "0.09cqw");
assert.equal(committedElem.style.marginRight, "0.09cqw");
assert.equal(committedElem.style.transition, "",
    "The host must clear the landed transform without animating it back to the source.");
assert.match(translateBody, /elem\.style\.transition = "none";\s*if \(hold\)/);
assert.match(translateBody, /elem\.style\.transform = "";[\s\S]*?void elem\.offsetWidth;[\s\S]*?elem\.style\.transition = "";/);

// Snapshot landing must clear the held transform with transitions disabled.
const resetCardLayoutBody = extractBody(boot, "function onlineRestoreResetRowCardLayout(card)");
assert.match(resetCardLayoutBody, /style\.transition = "none";[\s\S]*?style\.transform = "";[\s\S]*?void card\.elem\.offsetWidth;[\s\S]*?style\.transition = "";/);

console.log("Online snapshot placement lifecycle tests passed.");
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
