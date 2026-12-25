"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const match = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const online = fs.readFileSync(path.join(root, "js", "online.js"), "utf8");
const gameSource = fs.readFileSync(path.join(root, "js", "gwent-game.js"), "utf8");
const abilities = fs.readFileSync(path.join(root, "js", "abilities.js"), "utf8");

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

async function run() {
    const queueSource = extractFunction(match, "function createOrderedVisualEventQueue");
    const makeQueue = new Function("return (" + queueSource + ");")();
    const received = [];
    let lastProgress = 0;
    const queue = makeQueue(event => received.push(event.seq), seq => { lastProgress = seq; });

    assert.equal(queue.push({ seq: 2, kind: "card_effect" }), true);
    assert.deepEqual(received, [], "Out-of-order events must be buffered.");
    assert.equal(queue.sequence, 0);
    assert.equal(queue.push({ seq: 1, kind: "move_hint" }), true);
    assert.deepEqual(received, [1, 2], "Buffered events must drain in order.");
    assert.equal(queue.sequence, 2);
    assert.equal(lastProgress, 2);
    assert.equal(queue.push({ seq: 1 }), false, "Duplicate events must be ignored.");
    assert.equal(queue.push({ seq: 4 }), true);
    assert.deepEqual(received, [1, 2], "A missing sequence must block later events.");
    queue.advanceTo(3);
    assert.deepEqual(received, [1, 2, 4], "A snapshot baseline must unblock buffered future events.");
    assert.equal(queue.sequence, 4);
    queue.reset();
    assert.equal(queue.sequence, 0);
    assert.equal(queue.push({ seq: 1 }), true);
    assert.deepEqual(received, [1, 2, 4, 1]);

    // Execute the production barrier with a controlled animation promise.
    const waitSource = extractFunction(match, "function waitForGuestVisualBarrier");
    const waiters = new Set();
    const tasks = new Map();
    const barrierQueue = makeQueue(
        () => {},
        () => Array.from(waiters).forEach(check => check())
    );
    const waitForBarrier = new Function(
        "guestVisualEventQueue", "guestVisualTasks", "guestVisualWaiters",
        "return (" + waitSource + ");"
    )(barrierQueue, tasks, waiters);

    let finishAnimation;
    tasks.set(1, new Promise(resolve => { finishAnimation = resolve; }));
    let barrierResolved = false;
    const barrier = waitForBarrier(1).then(() => { barrierResolved = true; });
    await Promise.resolve();
    assert.equal(barrierResolved, false, "Barrier must wait for the missing event.");
    barrierQueue.push({ seq: 1, kind: "card_effect" });
    await Promise.resolve();
    assert.equal(barrierResolved, false, "Barrier must wait for an active card animation.");
    tasks.delete(1);
    finishAnimation();
    await barrier;
    assert.equal(barrierResolved, true, "Barrier resolves after all earlier animations finish.");

    assert.match(match, /eventSeq: hostVisualEventLedger\.committed/);
    assert.ok(match.includes("function createHostVisualEventLedger()"),
        "Host visual events must distinguish sent and committed movement watermarks.");
    assert.ok(match.includes("hostVisualEventLedger.commitCard(card)"),
        "A card movement must advance the watermark only after its model insertion.");
    assert.ok(match.includes("waitForGuestVisualBarrier(mirrored.eventSeq)"));
    assert.ok(match.includes("function trackGuestVisualTask(eventSeq, task)"));
    assert.ok(match.includes("function dispatchGuestVisualEvent(event)"));
    assert.ok(match.includes('sendVisualEvent("card_effect"'));
    assert.ok(match.includes('sendVisualEvent("move_hint"'));
    assert.ok(match.includes('sendVisualEvent("card_preview"'));
    assert.ok(match.includes('sendVisualEvent("notification"'));

    // Effects carry the exact container and seat identity from the host.
    const hostRow = { type: "close", cards: [], special: null };
    const hostCard = { uid: 9001 };
    hostRow.cards.push(hostCard);
    const medicCard = { uid: 9002, elem: { isConnected: true } };
    const hostPlayer = {
        hand: { cards: [] }, deck: { cards: [] }, grave: { cards: [medicCard] }
    };
    const guestPlayer = {
        hand: { cards: [] }, deck: { cards: [] }, grave: { cards: [] }
    };
    const hostGame = { onlineMatchContext: { seatUsers: { me: "host", op: "guest" } } };
    const locationSource = extractFunction(match, "function getCardEffectLocation(card)");
    const getLocation = new Function(
        "game", "player_me", "player_op", "weather", "board", "rowTypeOf", "getRowSideUserId",
        "return (" + locationSource + ");"
    )(
        hostGame, hostPlayer, guestPlayer, { cards: [] }, { row: [hostRow] },
        row => row.type, () => "guest"
    );
    const bondLocation = getLocation(hostCard);
    assert.deepEqual(bondLocation, { kind: "row", rowType: "close", sideUserId: "guest" });
    assert.deepEqual(getLocation(medicCard), { kind: "grave", userId: "host" });

    const guestRow = { type: "close" };
    const guestGame = { onlineMatchContext: { seatUsers: { me: "guest", op: "host" } } };
    const resolveLocationSource = extractFunction(match, "function resolveGuestCardEffectContainer(location)");
    const resolveLocation = new Function(
        "game", "board", "weather", "player_me", "player_op", "rowTypeOf", "getRowSideUserId",
        "return (" + resolveLocationSource + ");"
    )(
        guestGame, { row: [guestRow] }, { cards: [] }, guestPlayer, hostPlayer,
        row => row.type, () => "guest"
    );
    assert.equal(resolveLocation(bondLocation), guestRow,
        "The guest must resolve Bond to the matching mirrored row by seat ID.");
    assert.equal(resolveLocation({ kind: "grave", userId: "host" }), hostPlayer.grave,
        "Medic must resolve to the correct graveyard.");

    const deferSource = extractFunction(match, "function shouldDeferCardEffect(location)");
    const deferEffect = new Function(
        "resolveGuestCardEffectContainer", "moveFlights", "return (" + deferSource + ");"
    )(() => guestRow, [{ rowDest: guestRow }]);
    assert.equal(deferEffect(bondLocation), true,
        "A Bond event must wait while a card is still flying into its row.");
    const deferMedic = new Function(
        "resolveGuestCardEffectContainer", "moveFlights", "return (" + deferSource + ");"
    )(() => hostPlayer.grave, [{ rowDest: guestRow }]);
    assert.equal(deferMedic({ kind: "grave", userId: "host" }), false,
        "Medic in the graveyard must not wait for an unrelated row flight.");

    const handleSource = extractFunction(match, "function handleCardEffect(message)");
    const flushSource = extractFunction(match, "function flushPendingCardEffects()");
    let rowFlightPending = true;
    const pending = new Map();
    const played = [];
    const effectCard = { uid: 9001, elem: { isConnected: true } };
    const findEffectCard = (uid, location) =>
        uid === 9001 && location && location.kind === "row" ? effectCard : null;
    const handleEffect = new Function(
        "role", "findGuestCardForEffect", "shouldDeferCardEffect",
        "playGuestCardEffect", "pendingCardEffects", "return (" + handleSource + ");"
    )(
        () => "guest", findEffectCard, () => rowFlightPending,
        (card, effect) => played.push([card, effect.name]), pending
    );
    handleEffect({ uid: 9001, name: "bond", location: bondLocation, eventSeq: 4 });
    assert.equal(played.length, 0, "Bond must not animate against the stale pre-flight row layout.");
    assert.equal(pending.get(9001).length, 1);

    rowFlightPending = false;
    const flushEffects = new Function(
        "findGuestCardForEffect", "shouldDeferCardEffect",
        "playGuestCardEffect", "pendingCardEffects", "return (" + flushSource + ");"
    )(
        (uid, location) => uid === 9001 && location && location.kind === "row" ? effectCard : null,
        () => rowFlightPending,
        (card, effect) => played.push([card, effect.name]), pending
    );
    flushEffects();
    assert.deepEqual(played, [[effectCard, "bond"]],
        "Bond must play once the matching snapshot has committed the row.");

    const medicPlayed = [];
    const handleMedic = new Function(
        "role", "findGuestCardForEffect", "shouldDeferCardEffect",
        "playGuestCardEffect", "pendingCardEffects", "return (" + handleSource + ");"
    )(
        () => "guest",
        (uid, location) => uid === 9002 && location && location.kind === "grave" ? medicCard : null,
        () => false,
        (card, effect) => medicPlayed.push([card, effect.name]),
        new Map()
    );
    handleMedic({ uid: 9002, name: "medic", location: { kind: "grave", userId: "host" }, eventSeq: 5 });
    assert.deepEqual(medicPlayed, [[medicCard, "medic"]],
        "Medic must animate on the matching graveyard card.");

    assert.match(gameSource, /sendCardEffect\(this, name, bFade, bExpand\)/,
        "Card.animate must publish guest-visible ability animations.");
    assert.match(abilities, /await card\.animate\("spy"\)/);
    assert.match(abilities, /bonds\.map\(c => c\.animate\("bond"\)\)/);
    assert.match(abilities, /await res\.animate\("medic"\)/);

    assert.match(match, /t: "visual_event"/);
    assert.match(online, /const PROTOCOL_VERSION = 6;/);
    assert.ok(online.includes('message.t === "visual_event"'));

    console.log("Online guest ordered visual event stream tests passed.");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
