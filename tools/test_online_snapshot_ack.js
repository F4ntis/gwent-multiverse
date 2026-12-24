"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const match = fs.readFileSync(path.join(root, "js", "online-match.js"), "utf8");
const online = fs.readFileSync(path.join(root, "js", "online.js"), "utf8");
const game = fs.readFileSync(path.join(root, "js", "gwent-game.js"), "utf8");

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
    const trackerSource = extractFunction(match, "function createSnapshotAckTracker");
    const createTracker = new Function("return (" + trackerSource + ");")();
    const tracker = createTracker();

    assert.equal(await tracker.wait(0), false, "Invalid snapshot sequence must not be accepted.");

    const seq2 = tracker.wait(2, 5000);
    tracker.acknowledge(1);
    await Promise.resolve();
    assert.equal(tracker.sequence, 1, "Acknowledgement watermark should advance monotonically.");
    tracker.acknowledge(2);
    assert.equal(await seq2, true, "The matching acknowledgement must release the waiter.");

    assert.equal(await tracker.wait(2), true, "Already acknowledged snapshots must resolve immediately.");

    const seq3 = tracker.wait(3, 5000);
    const seq4 = tracker.wait(4, 5000);
    tracker.acknowledge(4);
    assert.equal(await seq3, true, "A newer full snapshot supersedes older snapshots.");
    assert.equal(await seq4, true, "One acknowledgement should release all covered waiters.");

    const resetWaiter = tracker.wait(5, 5000);
    tracker.reset();
    assert.equal(await resetWaiter, false, "Reset must release pending waiters without claiming success.");
    assert.equal(tracker.sequence, 0, "Reset must clear the acknowledgement watermark.");

    assert.match(online, /message\.t === "snapshot_ack"/, "The transport must route snapshot acknowledgements.");
    assert.match(match, /message\.t === "snapshot_ack"/, "The match layer must consume host acknowledgements.");
    assert.match(match, /snapshotAckTracker\.wait\(snapshotSequence\)/,
        "The host must wait for the guest to apply a turn snapshot.");
    assert.match(game, /publishSnapshotAndWait/,
        "The local host turn must not be enabled before synchronization completes.");

    console.log("Online snapshot acknowledgement tests passed.");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
