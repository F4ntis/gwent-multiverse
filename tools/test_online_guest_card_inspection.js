"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const boot = fs.readFileSync(path.join(root, "js", "gwent-boot.js"), "utf8");
const ui = fs.readFileSync(path.join(root, "js", "gwent-ui.js"), "utf8");
const css = fs.readFileSync(path.join(root, "style.css"), "utf8");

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

// Confirm public/visible collections are inspectable, while the hidden hand and deck are not.
class Row {}
const row = new Row();
const weather = {};
const playerMe = { hand: {}, grave: {}, deck: {} };
const playerOp = { hand: {}, grave: {}, deck: {} };
const canInspectBody = extractBody(boot, "function onlineGuestCardCanBeInspected(container)");
const canInspect = new Function("Row", "weather", "player_me", "player_op",
    "return function onlineGuestCardCanBeInspected(container) {" + canInspectBody + "};"
)(Row, weather, playerMe, playerOp);
assert.equal(canInspect(row), true);
assert.equal(canInspect(weather), true);
assert.equal(canInspect(playerMe.hand), true);
assert.equal(canInspect(playerMe.grave), true);
assert.equal(canInspect(playerOp.grave), true);
assert.equal(canInspect(playerOp.hand), false);
assert.equal(canInspect(playerMe.deck), false);
assert.equal(canInspect(playerOp.deck), false);

// Full restore must pass every serialized array index into the shared insertion helper.
assert.match(boot, /\(rowState\.cards \|\| \[\]\)\.forEach\(\(serialized, cardIndex\) => \{[\s\S]*?onlineRestoreAddCard\(row, card, cardIndex\);/);
assert.match(boot, /\(state\.weather \|\| \[\]\)\.forEach\(\(serialized, cardIndex\) => \{[\s\S]*?onlineRestoreAddCard\(weather, card, cardIndex\);/);
assert.match(boot, /\(publicPlayer\.graveyard \|\| \[\]\)\.forEach\(\(serialized, cardIndex\) => \{[\s\S]*?onlineRestoreAddCard\(player\.grave, card, cardIndex\);/);
assert.match(boot, /onlineRestoreAddCard\(player\.hand, card, player\.hand\.cards\.length\);/);
assert.match(boot, /onlineRestoreAddCard\(player\.deck, card, player\.deck\.cards\.length\);/);
assert.match(boot, /onlineRestoreAddCard\(player\.hand, pool\.shift\(\), player\.hand\.cards\.length\);/);
assert.match(boot, /onlineRestoreAddCard\(player\.deck, pool\.shift\(\), player\.deck\.cards\.length\);/);

// Actual UI inspector shows full artwork/details but asks showPreviewVisuals not to broadcast.
const inspectBody = extractBody(ui, "inspectCard(card)");
const background = { classList: { removed: [], remove(value) { this.removed.push(value); } } };
const documentStub = { getElementById(id) { assert.equal(id, "click-background"); return background; } };
const inspected = [];
const fakeUI = {
    previewCard: null,
    preview: { classList: { contains() { return false; } } },
    setSelectable(card, enabled) { inspected.push(["selectable", card, enabled]); },
    showPreviewVisuals(card, broadcast) {
        this.previewCard = card;
        inspected.push(["preview", card, broadcast]);
    },
    hidePreview() { this.previewCard = null; }
};
const inspect = new Function("document", "return function inspectCard(card) {" + inspectBody + "};")(documentStub);
const card = { elem: {} };
inspect.call(fakeUI, card);
assert.equal(fakeUI.previewCard, card);
assert.ok(inspected.some(entry => entry[0] === "preview" && entry[1] === card && entry[2] === false));
assert.deepEqual(background.classList.removed, ["noclick"]);

// When the guest is locked out of gameplay, card clicks are routed to inspection,
// not normal selection and not a network intent.
const selectBody = extractBody(ui, "async selectCard(card)");
const select = new Function("return async function selectCard(card) {" + selectBody + "};")();
let routedCard = null;
select.call({
    previewCard: null,
    isReadOnlyGuestInspection() { return true; },
    inspectCard(value) { routedCard = value; }
}, card).then(() => {
    assert.equal(routedCard, card);

    const inspectRuleStart = css.indexOf("main.noclick .online-guest-inspectable {");
    assert.notEqual(inspectRuleStart, -1, "Guest inspector cards must remain clickable while gameplay is locked.");
    const inspectRuleEnd = css.indexOf("}", inspectRuleStart);
    const inspectRule = css.slice(inspectRuleStart, inspectRuleEnd);
    assert.ok(inspectRule.includes("pointer-events: auto !important;"));
    assert.ok(css.includes("main.noclick #click-background:not(.noclick)"));
    assert.ok(boot.includes("onlineGuestSetInspectableCard(container, card)"));
    assert.ok(boot.includes("onlineGuestSetInspectableCard(row, desired)"));
    assert.ok(boot.includes("function onlineGuestMarkLeaderCardsInspectable()"));
    assert.ok(boot.includes('player.leader.elem.classList.add("online-guest-inspectable")'));

    console.log("Guest card order and read-only inspection tests passed.");
}).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
