"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const match = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const boardSource = fs.readFileSync(path.join(root, "js", "gwent-board.js"), "utf8");
const bootSource = fs.readFileSync(path.join(root, "js", "gwent-boot.js"), "utf8");
const gameSource = fs.readFileSync(path.join(root, "js", "gwent-game.js"), "utf8");
const systems = fs.readFileSync(path.join(root, "js", "gwent-systems.js"), "utf8");
const css = fs.readFileSync(path.join(root, "style.css"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");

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
        if (c === "'" || c === '"' || c === "`") { quote = c; continue; }
        if (c === "{") depth++;
        if (c === "}" && --depth === 0) return source.slice(open + 1, i);
    }
    throw new Error("Unclosed body for " + marker);
}

const rowTypeOf = row => row && row.type || null;
const hostId = "host-user";
const guestId = "guest-user";

const hostRows = [
    { type: "siege", side: "guest" },
    { type: "ranged", side: "guest" },
    { type: "close", side: "guest" },
    { type: "close", side: "host" },
    { type: "ranged", side: "host" },
    { type: "siege", side: "host" }
];
const guestRows = [
    { type: "siege", side: "host" },
    { type: "ranged", side: "host" },
    { type: "close", side: "host" },
    { type: "close", side: "guest" },
    { type: "ranged", side: "guest" },
    { type: "siege", side: "guest" }
];

const cardDict = [
    { name: "Twin Unit", filename: "host-copy.png", deck: "host-faction", faction: "host-faction", row: "close" },
    { name: "Twin Unit", filename: "guest-copy.png", deck: "guest-faction", faction: "guest-faction", row: "close" }
];

const moveFlightBoundsBody = extractBody(match, "function getMoveFlightBounds(rect)");
const getMoveFlightBounds = new Function("rect", moveFlightBoundsBody);
assert.match(moveFlightBoundsBody, /const scale = 3;/, "Online card flights must be 300% of their original size.");
const centeredBounds = getMoveFlightBounds({ left: 10, top: 20, width: 100, height: 140 });
assert.equal(centeredBounds.width, 300);
assert.ok(Math.abs(centeredBounds.height - 420) < 1e-9);
assert.ok(Math.abs(centeredBounds.left + centeredBounds.width / 2 - 60) < 1e-9);
assert.ok(Math.abs(centeredBounds.top + centeredBounds.height / 2 - 90) < 1e-9);

const standInBody = extractBody(match, "function createGuestOwnMoveStandIn(sourceCard)");
const removedChildIds = [];
let cloneDeep = false;
const clonedElem = {
    style: {},
    children: [{ style: {} }],
    classList: { removed: [], remove(name) { this.removed.push(name); } },
    removeAttribute(name) { if (name === "id") this.idRemoved = true; },
    querySelectorAll(selector) {
        assert.equal(selector, "[id]");
        return [{ removeAttribute(name) { removedChildIds.push(name); } }];
    },
    setAttribute(name, value) { this.attributes = this.attributes || {}; this.attributes[name] = value; }
};
const overlayRoot = {
    appended: null,
    appendChild(elem) { this.appended = elem; elem.parentElement = this; }
};
const fakeDocument = { body: overlayRoot };
const sourceElem = {
    style: { visibility: "" },
    getBoundingClientRect() { return { left: 123, top: 456, width: 92, height: 132 }; },
    cloneNode(deep) { cloneDeep = deep; return clonedElem; }
};
const cardPrototype = { isSpecial() { return false; } };
const sourceCard = Object.assign(Object.create(cardPrototype), { uid: 990, name: "Visual Copy", elem: sourceElem });
const makeGuestStandIn = new Function(
    "document", "getMoveFlightBounds",
    "return function createGuestOwnMoveStandIn(sourceCard) {\n" + standInBody + "\n};"
)(fakeDocument, getMoveFlightBounds);
const visualCopy = makeGuestStandIn(sourceCard);
assert.equal(cloneDeep, true, "The visual stand-in must deep-clone the card artwork and text.");
assert.equal(visualCopy.uid, sourceCard.uid);
assert.equal(visualCopy.elem, clonedElem);
assert.equal(Object.getPrototypeOf(visualCopy), cardPrototype,
    "The visual copy must retain Card methods used by the shared movement/layout code.");
assert.equal(visualCopy._onlineFlightSourceCard, sourceCard);
assert.equal(visualCopy.onlineStandIn, false);
assert.equal(overlayRoot.appended, clonedElem);
assert.equal(clonedElem.style.position, "fixed");
assert.equal(clonedElem.style.left, "31px");
assert.equal(clonedElem.style.top, "324px");
assert.equal(clonedElem.style.width, "276px");
assert.equal(clonedElem.style.height, "396px");
assert.equal(clonedElem.style.pointerEvents, "none");
assert.equal(clonedElem.idRemoved, true);
assert.deepEqual(removedChildIds, ["id"]);
assert.equal(clonedElem.attributes["aria-hidden"], "true");
assert.equal(clonedElem.children[0].style.position, "relative",
    "The guest's flying copy must preserve positioned power/icon layers.");
assert.equal(sourceElem.style.visibility, "hidden");
assert.equal(sourceCard._onlineMoveFlight, true);


const positionBody = extractBody(match, "function positionMoveStandInAtHand(card, hand)");
let styledStandIn = false;
const overlayBody = {
    style: {},
    children: [{ style: {} }],
    parentElement: null
};
const remoteOverlayRoot = {
    appended: null,
    appendChild(elem) { this.appended = elem; elem.parentElement = this; }
};
const remoteAnchor = {
    getBoundingClientRect() { return { left: 740, top: 32, width: 58, height: 83 }; }
};
const positionStandIn = new Function(
    "card", "hand", "styleStandIn", "document", "getMoveFlightBounds",
    "return function positionMoveStandInAtHand(card, hand) {\n" + positionBody + "\n};"
)(
    { elem: overlayBody },
    { hidden_elem: remoteAnchor },
    card => { styledStandIn = true; card.elem.children.forEach(child => { child.style.position = "relative"; }); },
    { body: remoteOverlayRoot },
    getMoveFlightBounds
);
assert.equal(positionStandIn({ elem: overlayBody }, { hidden_elem: remoteAnchor }), true);
assert.equal(styledStandIn, true);
assert.equal(remoteOverlayRoot.appended, overlayBody);
assert.equal(overlayBody.style.position, "fixed");
assert.equal(overlayBody.style.left, "682px");
assert.equal(overlayBody.style.top, "-51px");
assert.equal(overlayBody.style.width, "174px");
assert.equal(overlayBody.style.height, "249px");
assert.equal(overlayBody.children[0].style.position, "relative");
assert.equal(overlayBody.style.pointerEvents, "none");

const powerBody = extractBody(match, "function applyMoveHintCardPower(card, message)");
const powerNode = { textContent: "4", dataset: { digits: "1" } };
const visualCard = {
    basePower: 4, power: 4, damage: 0, dynamicBonus: 0,
    elem: { children: [{ children: [powerNode] }] },
    setPower(value) { if (value !== this.power) { this.power = value; powerNode.textContent = String(value); } }
};
new Function("card", "message", powerBody)(visualCard, {
    basePower: 4, power: 9, damage: 1, dynamicBonus: 6
});
assert.equal(visualCard.basePower, 4);
assert.equal(visualCard.power, 9);
assert.equal(visualCard.damage, 1);
assert.equal(visualCard.dynamicBonus, 6);
assert.equal(powerNode.textContent, "9",
    "The opponent's flying stand-in must render the current power, not only printed base strength.");

const sendHintSource = extractBody(match, "function sendMoveHint(card, dest, srcKind, source)");
const sendHint = new Function(
    "role", "card", "dest", "srcKind", "source", "game",
    "player_me", "player_op", "weather", "board", "rowTypeOf", "sendVisualEvent",
    sendHintSource
);
const hostPlayer = { hand: {}, deck: {}, grave: {} };
const guestPlayer = { hand: {}, deck: {}, grave: {} };
const hostHand = hostPlayer.hand;
const guestHand = guestPlayer.hand;
const hostContext = { onlineMatchContext: { seatUsers: { me: hostId, op: guestId } } };
let emitted = null;

// Deliberately make card.holder disagree with the actual source container.
// A control/swap effect can change holder; it must not relabel the mover.
const movedCard = {
    uid: 501,
    name: "Twin Unit",
    filename: "guest-copy.png",
    faction: "guest-faction",
    deck: "guest-faction",
    basePower: 4,
    power: 9,
    damage: 1,
    dynamicBonus: 6,
    holder: hostPlayer
};
const sendResult = sendHint(
    () => "host",
    movedCard,
    hostRows[3],
    "hand",
    guestHand,
    hostContext,
    hostPlayer,
    guestPlayer,
    {},
    { row: hostRows },
    rowTypeOf,
    (kind, payload) => { emitted = { kind, payload }; return true; }
);
assert.equal(sendResult, true);
assert.equal(emitted.kind, "move_hint");
assert.equal(emitted.payload.moverUserId, guestId,
    "The source hand, not card.holder, identifies the player who is moving the card.");
assert.equal(emitted.payload.mover, "guest");
assert.equal(emitted.payload.destSideUserId, hostId);
assert.equal(emitted.payload.destRowType, "close");
assert.equal(emitted.payload.dest, 2,
    "The old reversed index remains only as a backwards-compatible fallback.");
assert.equal(emitted.payload.uid, 501);
assert.equal(emitted.payload.filename, "guest-copy.png");
assert.equal(emitted.payload.basePower, 4);
assert.equal(emitted.payload.power, 9);
assert.equal(emitted.payload.damage, 1);
assert.equal(emitted.payload.dynamicBonus, 6);

// The guest's local mirrored state has seats reversed and its rows already
// reversed. Resolve the host close row by the same seat ID and row type.
const guestGame = { onlineMatchContext: { seatUsers: { me: guestId, op: hostId } } };
const resolverSource = extractBody(match, "function resolveMoveHintMover(message)");
const resolveMover = new Function("message", "game", resolverSource);
const destinationSource = extractBody(match, "function resolveMoveHintDestination(message)");
const resolveDestination = new Function(
    "message", "game", "weather", "board", "rowTypeOf", destinationSource
);
assert.equal(resolveMover(emitted.payload, guestGame), "guest");
assert.equal(resolveDestination(
    emitted.payload, guestGame, {}, { row: guestRows }, rowTypeOf
), guestRows[2],
    "A host-side destination must resolve to the matching row in the guest's mirrored board.");

// Verify the complete receive path with duplicate names on the guest's hand.
const predictionBody = extractBody(match, "function predictGuestMoveForIntent(intent)");
const guestTargetCard = {
    uid: 77, name: "Twin Unit", elem: {}, filename: "guest-copy.png",
    faction: "guest-faction", row: "close", basePower: 4, power: 4, damage: 0, dynamicBonus: 0
};
const predictionMessages = [];
const predictionBoard = {
    row: guestRows,
    getRow(card, rowName, player) {
        return guestRows.find(row => row.side === "guest" && row.type === rowName) || null;
    }
};
const predictGuestMove = new Function(
    "intent", "role", "game", "player_me", "board", "weather",
    "getRowSideUserId", "rowTypeOf", "findMoveFlight", "handleMoveHint",
    "return function predictGuestMoveForIntent(intent) {\n" + predictionBody + "\n};"
)(
    { kind: "play", cardUid: 77, row: "close", rowSideUserId: guestId },
    () => "guest",
    guestGame,
    { hand: { cards: [guestTargetCard] } },
    predictionBoard,
    {},
    row => row.side === "guest" ? guestId : hostId,
    rowTypeOf,
    () => null,
    message => { predictionMessages.push(message); return Promise.resolve("predicted-flight"); }
);
const prediction = predictGuestMove({ kind: "play", cardUid: 77, row: "close", rowSideUserId: guestId });
assert.deepEqual(prediction, { uid: 77 });
assert.equal(predictionMessages.length, 1);
assert.equal(predictionMessages[0].localPrediction, true);
assert.equal(predictionMessages[0].moverUserId, guestId);
assert.equal(predictionMessages[0].destSideUserId, guestId);
assert.equal(predictionMessages[0].destRowType, "close");
assert.equal(predictionMessages[0].src, "hand");
assert.equal(predictionMessages[0].uid, 77);

const handlerSource = extractBody(match, "function handleMoveHint(message)");
const guestDuplicateCard = { uid: 76, name: "Twin Unit", elem: {}, filename: "guest-copy.png" };
const guestLocalPlayer = { hand: { cards: [guestDuplicateCard, guestTargetCard] } };
const hostRemotePlayer = { hand: { cards: [] } };
const flights = [];
const Card = function(data, holder) {
    this.data = data;
    this.holder = holder;
    this.name = data.name;
    this.filename = data.filename;
    this.elem = {};
    this.uid = 1;
};
Card._uidCounter = 1;

const handleHint = new Function(
    "message", "role", "game", "board", "weather", "player_me", "player_op", "Card",
    "resolveMoveHintMover", "resolveMoveHintDestination", "findHintCardData",
    "findMoveFlight", "removeMoveFlight", "createGuestOwnMoveStandIn",
    "positionMoveStandInAtHand", "applyMoveHintCardPower", "startMoveFlight",
    handlerSource
);
const findData = new Function("message", "sourceCard", "card_dict",
    extractBody(match, "function findHintCardData(message, sourceCard)"));
const startFlight = (...args) => { flights.push(args); return Promise.resolve(); };
const findGuestData = message => findData(message, null, cardDict);
const guestMoveStandIn = {
    uid: 77, name: "Twin Unit", elem: {}, onlineStandIn: false,
    _onlineFlightSourceCard: guestTargetCard
};
let standInSourceCard = null;
const makeOwnStandIn = sourceCard => {
    standInSourceCard = sourceCard;
    return guestMoveStandIn;
};
const ownHandler = (message) => handleHint(
    message,
    () => "guest",
    guestGame,
    { row: guestRows },
    {},
    guestLocalPlayer,
    hostRemotePlayer,
    Card,
    m => resolveMover(m, guestGame),
    m => resolveDestination(m, guestGame, {}, { row: guestRows }, rowTypeOf),
    findGuestData,
    () => null,
    () => {},
    makeOwnStandIn,
    (card, hand) => { card.positionedAtHand = hand; return true; },
    (card, message) => { card.currentVisualPower = message.power; },
    startFlight
);

ownHandler(Object.assign({}, emitted.payload, {
    moverUserId: guestId, uid: 77, name: "Twin Unit", filename: "guest-copy.png", eventSeq: 44
}));
assert.equal(flights.length, 1);
assert.equal(flights[0][1], guestMoveStandIn,
    "The guest must animate a visual-only copy of the exact UID, not reparent the live hand card.");
assert.equal(standInSourceCard, guestTargetCard,
    "The visual copy must be created from the exact UID even when another hand card has the same name.");
assert.equal(flights[0][2], guestLocalPlayer.hand);
assert.equal(flights[0][3], guestRows[2]);
assert.equal(flights[0][4], true,
    "The guest's own visual copy must use the same temporary-flight lifecycle as an opponent card.");
assert.equal(flights[0][0].eventSeq, 44,
    "The active flight must retain its authoritative visual-event sequence.");

// The host's authoritative cue must merge into a guest prediction instead
// of starting a second animation or waiting until after the snapshot.
const reusedPromise = Promise.resolve("same-flight");
const predictedFlight = {
    uid: 77, mover: "guest", moverUserId: guestId, rowDest: guestRows[2],
    dest: 3, eventSeq: null, localPrediction: true,
    card: { uid: 77, currentPower: 4 }, promise: reusedPromise
};
let removedPredictedFlight = false;
const mergeHandler = new Function(
    "message", "role", "game", "board", "weather", "player_me", "player_op", "Card",
    "resolveMoveHintMover", "resolveMoveHintDestination", "findHintCardData",
    "findMoveFlight", "removeMoveFlight", "createGuestOwnMoveStandIn",
    "positionMoveStandInAtHand", "applyMoveHintCardPower", "startMoveFlight",
    handlerSource
)(
    Object.assign({}, emitted.payload, {
        moverUserId: guestId, uid: 77, name: "Twin Unit",
        filename: "guest-copy.png", eventSeq: 44
    }),
    () => "guest", guestGame, { row: guestRows }, {}, guestLocalPlayer, hostRemotePlayer, Card,
    m => resolveMover(m, guestGame),
    m => resolveDestination(m, guestGame, {}, { row: guestRows }, rowTypeOf),
    findGuestData,
    uid => uid === 77 ? predictedFlight : null,
    () => { removedPredictedFlight = true; },
    makeOwnStandIn,
    (card, hand) => { card.positionedAtHand = hand; return true; },
    (card, message) => { card.currentVisualPower = message.power; },
    () => { throw new Error("A confirmed prediction must not start another flight."); }
);
assert.equal(mergeHandler, reusedPromise);
assert.equal(predictedFlight.eventSeq, 44);
assert.equal(predictedFlight.localPrediction, false);
assert.equal(predictedFlight.card.currentVisualPower, emitted.payload.power);
assert.equal(removedPredictedFlight, false);

flights.length = 0;
ownHandler(Object.assign({}, emitted.payload, {
    moverUserId: guestId, uid: 999, name: "Twin Unit", filename: "guest-copy.png"
}));
assert.equal(flights.length, 0,
    "A missing UID must never fall back to another same-name card.");

flights.length = 0;
ownHandler(Object.assign({}, emitted.payload, {
    moverUserId: "unknown-seat", uid: 77, name: "Twin Unit", filename: "guest-copy.png"
}));
assert.equal(flights.length, 0, "A foreign source seat must be ignored.");

flights.length = 0;
ownHandler(Object.assign({}, emitted.payload, {
    moverUserId: hostId, uid: 501, name: "Twin Unit",
    filename: "host-copy.png", deck: "host-faction"
}));
assert.equal(flights.length, 1);
assert.equal(flights[0][2], hostRemotePlayer.hand);
assert.equal(flights[0][3], guestRows[2]);
assert.equal(flights[0][4], true);
assert.equal(flights[0][1].uid, 501,
    "An opponent stand-in must preserve the authoritative card UID.");
assert.equal(flights[0][1].filename, "host-copy.png",
    "An opponent stand-in must use the exact card artwork, not the first same-name match.");
assert.equal(flights[0][1].positionedAtHand, hostRemotePlayer.hand,
    "The opponent stand-in must start at the remote player's hidden-hand anchor.");
assert.equal(flights[0][1].currentVisualPower, emitted.payload.power,
    "The opponent stand-in must receive the host's public current power.");

// Verify the sender classifies the action from the physical source container.
const announceMatch = boardSource.match(
    /announceMove\(card, dest, source, options = \{\}\)\s*\{([\s\S]*?)\n\t\}/
);
assert.ok(announceMatch, "The production announceMove body must be extracted.");
const announceBody = announceMatch[1];
const announceMove = new Function(
    "game", "card", "dest", "source", "options", "Row", "weather",
    "player_me", "player_op", "window", announceBody
);
let announceArgs = null;
const fakeWindow = {
    GwentOnlineMatch: {
        pushSnapshot() {},
        sendMoveHint(...args) { announceArgs = args; }
    }
};
class FakeRow {}
assert.equal(announceMove(
    { onlineMatchContext: {} },
    movedCard,
    Object.assign(new FakeRow(), hostRows[3]),
    guestHand,
    {},
    FakeRow,
    {},
    hostPlayer,
    guestPlayer,
    fakeWindow
), true);
assert.equal(announceArgs[0], movedCard);
assert.equal(announceArgs[3], guestHand,
    "announceMove must pass the real source hand to sendMoveHint.");

// A newer snapshot only rejects the exact source user's move if the same UID
// is still in that user's hand. It must not infer the source from card.holder.
const rejectSource = extractBody(match, "function snapshotRejectsMove(mirrored, entry)");
const rejects = new Function("mirrored", "entry", rejectSource);
const rejectEntry = { uid: 77, moverUserId: guestId, baseSnapshotSeq: 20, eventSeq: 34 };
const rejectSnapshot = {
    seq: 21,
    eventSeq: 33,
    state: { seatUsers: { me: guestId, op: hostId } },
    privateState: { seats: { [guestId]: { handCards: [{ uid: 77 }] }, [hostId]: { handCards: [] } } }
};
assert.equal(rejects(rejectSnapshot, rejectEntry), false,
    "A newer snapshot generated before this move_hint must not reject the active flight.");
rejectSnapshot.eventSeq = 34;
assert.equal(rejects(rejectSnapshot, rejectEntry), true,
    "A snapshot whose visual watermark includes the move may reject it if the UID is still in hand.");
assert.equal(rejects(rejectSnapshot, Object.assign({}, rejectEntry, { moverUserId: "unknown-seat" })), false);

const dispatchBody = extractBody(match, "function dispatchGuestVisualEvent(event)");
let dispatchedMessage = null;
let trackedSeq = null;
const dispatchGuestVisualEvent = new Function(
    "event", "role", "handleCardEffect", "handleMoveHint", "trackGuestVisualTask",
    "handleCardPreview", "ui", dispatchBody
);
dispatchGuestVisualEvent(
    { seq: 44, kind: "move_hint", payload: { uid: 77, mover: "guest" } },
    () => "guest",
    () => {},
    message => { dispatchedMessage = message; return Promise.resolve(); },
    (seq, task) => { trackedSeq = seq; },
    () => {},
    {}
);
assert.equal(dispatchedMessage.eventSeq, 44,
    "The ordered visual event sequence must reach the move-flight registry.");
assert.equal(trackedSeq, 44,
    "The flight must remain tracked behind the same visual-event barrier.");

// Exercise the production translateTo fallback with a row destination and
// an online stand-in. It must not receive the extra offset used by hidden piles.
const translateBody = extractBody(systems, "async function translateTo(card, container_source, container_dest, hold)");
class FakeRow2 {}
class FakeHand {}
class FakeHandAI {}
class FakeDeck {}
class FakeGrave {}
class FakeWeather {}
let translated = null;
const sourceElement = { offsetLeft: 0, offsetTop: 0, offsetWidth: 40, offsetHeight: 60, parentElement: null };
const destinationElement = { offsetLeft: 110, offsetTop: 0, offsetWidth: 40, offsetHeight: 100, parentElement: null };
const movingElement = {
    offsetLeft: 10, offsetTop: 0, offsetWidth: 40, offsetHeight: 60, parentElement: sourceElement,
    style: {},
    getBoundingClientRect() { return { width: 40 }; }
};
const sourceContainer = Object.assign(new FakeHand(), { elem: sourceElement });
const destinationContainer = Object.assign(new FakeRow2(), { elem: destinationElement, cards: [] });
const movingCard = { elem: movingElement, onlineStandIn: true, holder: { controller: {} }, isSpecial: () => false };
const translateToFactorySource =
    "return async function translateTo(card, container_source, container_dest, hold) {\n" +
    translateBody + "\n};";
const buildTranslateTo = new Function(
    "player_op", "player_me", "HandAI", "Deck", "Grave", "Weather", "Row", "Hand",
    "ControllerAI", "prepareOnlineRowFlightLayout", "translate", "restoreOnlineRowFlightStyles",
    translateToFactorySource
);
const localPlayer = { hand: {} };
const remotePlayer = { hand: {}, deck: {} };
const translateTo = buildTranslateTo(
    remotePlayer, localPlayer, FakeHandAI, FakeDeck, FakeGrave, FakeWeather, FakeRow2, FakeHand,
    function ControllerAI() {}, () => null,
    (elem, x, y) => { translated = { x, y }; return Promise.resolve(); },
    () => {}
);
const flightPromise = translateTo(movingCard, sourceContainer, destinationContainer, true);
flightPromise.catch(error => { throw error; });
assert.deepEqual(translated, { x: 80, y: 20 },
    "A battlefield row flight must not receive the extra hidden-pile stand-in offset.");

// Check actual board-relative preview geometry and grid text layout, including
// the panel's bottom edge relative to the 16:9 board height.
const previewRule = css.match(/main\s*>\s*\.card-preview\s*>\s*\.card-description\s*\{([^}]+)\}/);
assert.ok(previewRule, "Card description must be anchored to the board.");
assert.match(previewRule[1], /display\s*:\s*grid\s*;/);
const top = Number((previewRule[1].match(/top\s*:\s*([\d.]+)cqw/) || [])[1]);
const height = Number((previewRule[1].match(/height\s*:\s*([\d.]+)cqw/) || [])[1]);
assert.ok(Number.isFinite(top) && Number.isFinite(height));
assert.ok(top + height <= 56.25,
    "The description panel must fit inside the 16:9 board instead of extending below it.");
assert.match(previewRule[1], /grid-template-columns\s*:\s*2\.85cqw/);
assert.match(previewRule[1], /height\s*:\s*10\.8cqw/);
assert.match(previewRule[1], /left\s*:\s*67\.28cqw/);
const titleRule = css.match(/main\s*>\s*\.card-preview\s*>\s*\.card-description\s*>\s*h1\s*\{([^}]+)\}/);
const descriptionRule = css.match(/main\s*>\s*\.card-preview\s*>\s*\.card-description\s*>\s*p\s*\{([^}]+)\}/);
assert.ok(titleRule && descriptionRule);
assert.match(titleRule[1], /position\s*:\s*static\s*;/);
assert.match(titleRule[1], /font-size\s*:\s*clamp\(14px,\s*1\.55cqw,\s*26px\)/);
assert.match(titleRule[1], /text-align\s*:\s*center\s*;/);
assert.match(descriptionRule[1], /position\s*:\s*static\s*;/);
assert.match(descriptionRule[1], /font-size\s*:\s*clamp\(12px,\s*1\.35cqw,\s*21px\)/);
assert.match(descriptionRule[1], /-webkit-line-clamp\s*:\s*4\s*;/);
assert.match(descriptionRule[1], /text-align\s*:\s*center\s*;/);
const onlinePreviewRule = css.match(/main\s*>\s*\.card-preview\.online-card-preview\s*>\s*\.card-description\s*\{([^}]+)\}/);
const onlineTitleRule = css.match(/main\s*>\s*\.card-preview\.online-card-preview\s*>\s*\.card-description\s*>\s*h1\s*\{([^}]+)\}/);
const onlineDescriptionRule = css.match(/main\s*>\s*\.card-preview\.online-card-preview\s*>\s*\.card-description\s*>\s*p\s*\{([^}]+)\}/);
const onlineIconRule = css.match(/main\s*>\s*\.card-preview\.online-card-preview\s*>\s*\.card-description\s*>\s*div\s*\{([^}]+)\}/);
assert.ok(onlinePreviewRule && onlineIconRule && onlineTitleRule && onlineDescriptionRule,
    "Online matches must have their own card-description layout.");
assert.match(onlinePreviewRule[1], /grid-template-columns\s*:\s*minmax\(0,\s*1fr\)\s*;/);
assert.match(onlinePreviewRule[1], /height\s*:\s*12\.6cqw\s*;/);
assert.match(onlineIconRule[1], /width\s*:\s*clamp\(36px,\s*3\.35cqw,\s*66px\)\s*;/);
assert.match(onlineIconRule[1], /border-radius\s*:\s*50%\s*;/);
assert.match(onlineTitleRule[1], /font-size\s*:\s*clamp\(22px,\s*2\.25cqw,\s*40px\)/);
assert.match(onlineTitleRule[1], /text-align\s*:\s*center\s*;/);
assert.match(onlineDescriptionRule[1], /font-size\s*:\s*clamp\(16px,\s*1\.58cqw,\s*26px\)/);
assert.match(onlineDescriptionRule[1], /display\s*:\s*block\s*;/);
assert.match(onlineDescriptionRule[1], /text-align\s*:\s*center\s*;/);
assert.match(onlineIconRule[1], /grid-row\s*:\s*1\s*;/);
assert.match(onlineTitleRule[1], /grid-row\s*:\s*2\s*;/);
assert.match(onlineDescriptionRule[1], /grid-row\s*:\s*3\s*;/);
assert.doesNotMatch(titleRule[1] + descriptionRule[1] + onlineTitleRule[1] + onlineDescriptionRule[1], /\b\d+(?:\.\d+)?vw\b/,
    "Description text must scale with the board, not the outer viewport.");
assert.match(boardSource,
    /resizeCardContainer\(10, 0\.09, \.00275, "cqw", guestBoard \? 4\.55 : 4\.45\)/,
    "Guest row spacing must use the same slightly larger card width as guest CSS.");
assert.match(css,
    /body\.online-guest-board \.field-row > \.row-cards > \.card\s*\{\s*flex-basis:\s*4\.55cqw;/,
    "Guest battlefield unit cards must be slightly larger.");
assert.match(css,
    /body\.online-guest-board \.field-row > \.row-special > \.card\s*\{\s*flex-basis:\s*4\.55cqw;/,
    "Guest special-row cards must use the same enlarged scale.");
assert.match(bootSource,
    /document\.body\.classList\.toggle\("online-guest-board",\s*room\.userId === guestUserId\)/);
assert.match(gameSource,
    /document\.body\?\.classList\.remove\("online-guest-board"\)/);
assert.match(match, /const predictedMove = predictGuestMoveForIntent\(outgoing\)/);
assert.match(match, /cancelGuestPredictedMove\(predictedMove\)/);

for (const asset of [
    "js/online-match.js?v=20261225-online-v6-authoritative-v19-guest-predictive-flight",
    "js/gwent-board.js?v=20261225-online-v6-authoritative-v4-guest-card-width",
    "js/gwent-game.js?v=20261225-online-guest-board-card-size-v1",
    "js/gwent-boot.js?v=20261225-online-flight-landing-v5-guest-board-card-size",
    "js/gwent-systems.js?v=20261225-online-flight-landing-v3",
    "style.css?v=20261225-online-guest-board-card-size-v1"
]) assert.ok(html.includes(asset), "The browser must fetch " + asset);

assert.ok(css.includes("/* Online 1vs1 card inspector — compact frame with a large centered ability emblem, title and fitting text. */"),
    "Online card descriptions must use the dedicated centered layout.");
assert.ok(css.includes("/* Online visual refresh v2 — aged gold and forest glass */"),
    "The refreshed online button and lobby theme must be present in style.css.");
assert.ok(css.includes("#online-screen[data-mode=\"draft\"] #online-panel"),
    "Draft online mode must keep its own compatible visual treatment.");
assert.ok(css.includes("grid-template-columns: repeat(2, minmax(0, 1fr))"),
    "Online quick actions must retain their two-column desktop layout.");

console.log("Guest move identity, destination mapping, flight geometry and preview layout tests passed.");
