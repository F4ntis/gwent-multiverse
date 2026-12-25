"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const match = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const online = fs.readFileSync(path.join(root, "js", "online.js"), "utf8");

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
    assert.match(match, /t: "visual_event"/);
    assert.match(online, /const PROTOCOL_VERSION = 6;/);
    assert.ok(online.includes('message.t === "visual_event"'));

    console.log("Online guest ordered visual event stream tests passed.");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
