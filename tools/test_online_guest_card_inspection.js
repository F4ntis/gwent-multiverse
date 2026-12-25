"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const boot = fs.readFileSync(path.join(root, "js", "gwent-boot.js"), "utf8");
const ui = fs.readFileSync(path.join(root, "js", "gwent-ui.js"), "utf8");
const boardSource = fs.readFileSync(path.join(root, "js", "gwent-board.js"), "utf8");
const css = fs.readFileSync(path.join(root, "style.css"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
function htmlCacheIsFresh() {
    return html.includes("js/gwent-ui.js?v=20261225-online-v6-authoritative-v8-readonly-board-cards") &&
        html.includes("js/gwent-board.js?v=20261225-online-v6-authoritative-v3-click-surface-only") &&
        html.includes("style.css?v=20261225-online-card-inspector-v6-static-hover-full-size-entry");
}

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
    previewIsInspection: false,
    preview: { classList: { contains() { return false; } } },
    setSelectable(card, enabled) { inspected.push(["selectable", card, enabled]); },
    showPreviewVisuals(card, broadcast) {
        this.previewCard = card;
        inspected.push(["preview", card, broadcast]);
    },
    hidePreview() { this.previewCard = null; this.previewIsInspection = false; }
};
const inspect = new Function("document", "return function inspectCard(card) {" + inspectBody + "};")(documentStub);
const card = { elem: {} };
inspect.call(fakeUI, card);
assert.equal(fakeUI.previewCard, card);
assert.ok(inspected.some(entry => entry[0] === "preview" && entry[1] === card && entry[2] === false));
assert.equal(fakeUI.previewIsInspection, true, "Opening a public card must enter read-only inspection mode.");
assert.equal(inspected.some(entry => entry[0] === "selectable"), false,
    "Inspection must not add selectable classes to every row.");
assert.deepEqual(background.classList.removed, ["noclick"]);

// When the guest is locked out of gameplay, card clicks are routed to inspection,
// not normal selection and not a network intent.
const selectBody = extractBody(ui, "async selectCard(card)");
const makeSelect = new Function("player_me",
    "return async function selectCard(card) {" + selectBody + "};"
);
const select = makeSelect(null);
let routedCard = null;
select.call({
    previewCard: null,
    isReadOnlyGuestInspection() { return true; },
    inspectCard(value) { routedCard = value; }
}, card).then(async () => {
    assert.equal(routedCard, card);

    // Public cards must open in the read-only inspector even when the guest has the active turn.
    const publicBody = extractBody(ui, "isOnlinePublicCardInspection(card)");
    const localPlayer = { hand: { cards: [] } };
    const ownHandCard = { row: "close", holder: localPlayer };
    const localLeader = { row: "leader", holder: localPlayer };
    const selectForLocalPlayer = makeSelect(localPlayer);
    const publicCard = { row: "ranged", holder: { hand: { cards: [] } } };
    const hiddenOpponentCard = { row: "close", holder: {} };
    const opponentPlayer = { hand: { cards: [hiddenOpponentCard] } };
    localPlayer.hand.cards.push(ownHandCard);
    const checkPublicCard = new Function("game", "player_me", "player_op",
        "return function isOnlinePublicCardInspection(card) {" + publicBody + "};"
    )({ onlineMatchContext: true }, localPlayer, opponentPlayer);
    assert.equal(checkPublicCard(ownHandCard), false, "The guest's own hand must remain playable.");
    assert.equal(checkPublicCard(localLeader), false, "The guest's own leader must retain its action flow.");
    assert.equal(checkPublicCard(publicCard), true, "Visible board cards must be inspectable during the guest's turn.");
    assert.equal(checkPublicCard(hiddenOpponentCard), false, "The hidden opponent hand must never become inspectable.");
    const offlineCheck = new Function("game", "player_me", "player_op",
        "return function isOnlinePublicCardInspection(card) {" + publicBody + "};"
    )({ onlineMatchContext: false }, localPlayer, opponentPlayer);
    assert.equal(offlineCheck(publicCard), false, "The online inspection route must not affect offline games.");

    // An unlocked guest can inspect public cards, while own-hand selection still enters normal gameplay.
    let inspectedPublic = null;
    await selectForLocalPlayer.call({
        previewCard: null,
        previewIsInspection: false,
        isReadOnlyGuestInspection() { return false; },
        isOnlinePublicCardInspection() { return true; },
        inspectCard(value) { inspectedPublic = value; }
    }, publicCard);
    assert.equal(inspectedPublic, publicCard);

    // Reproduce the reported bug: clicking an already-placed board unit with
    // no active action must open read-only details, never an actionable preview.
    let boardCardInspected = null;
    let boardCardShownAsPlayable = false;
    const boardUnit = { row: "close", holder: { hand: { cards: [] } }, elem: {} };
    await selectForLocalPlayer.call({
        previewCard: null,
        previewIsInspection: false,
        isReadOnlyGuestInspection() { return false; },
        isOnlinePublicCardInspection() { return false; },
        inspectCard(value) { boardCardInspected = value; },
        setSelectable() { boardCardShownAsPlayable = true; },
        showPreview() { boardCardShownAsPlayable = true; }
    }, boardUnit);
    assert.equal(boardCardInspected, boardUnit,
        "Clicking a unit already on the battlefield must open read-only inspection.");
    assert.equal(boardCardShownAsPlayable, false,
        "A battlefield unit must never be treated like a hand card that can be played again.");

    let switchedInspectorCard = null;
    const publicCard2 = { row: "close", holder: { hand: { cards: [] } } };
    await selectForLocalPlayer.call({
        previewCard: publicCard,
        previewIsInspection: true,
        isReadOnlyGuestInspection() { return false; },
        isOnlinePublicCardInspection(value) { return value === publicCard2; },
        inspectCard(value) { switchedInspectorCard = value; this.previewCard = value; }
    }, publicCard2);
    assert.equal(switchedInspectorCard, publicCard2,
        "Clicking a second public card must replace the inspector preview, not become an action target.");

    let selectedHandCard = null;
    await selectForLocalPlayer.call({
        previewCard: null,
        previewIsInspection: false,
        isReadOnlyGuestInspection() { return false; },
        isOnlinePublicCardInspection() { return false; },
        setSelectable() {},
        showPreview(value) { selectedHandCard = value; }
    }, ownHandCard);
    assert.equal(selectedHandCard, ownHandCard, "Own-hand clicks must still select a card to play.");

    // A public card clicked while a decoy/swap target is selected must remain a valid target click.
    let wronglyInspectedTarget = null;
    await selectForLocalPlayer.call({
        previewCard: { isDecoy() { return false; }, isDecoySwap() { return false; } },
        previewIsInspection: false,
        isReadOnlyGuestInspection() { return false; },
        isOnlinePublicCardInspection() { return true; },
        inspectCard(value) { wronglyInspectedTarget = value; }
    }, publicCard);
    assert.equal(wronglyInspectedTarget, null, "Card inspection must not steal an active target-selection click.");

    // Selecting another row while a public card inspector is open must only
    // close the inspector. It must not dispatch rowSelected or issue a move.
    const selectRowBody = extractBody(ui, "async selectRow(row)");
    let rowDispatchCount = 0;
    const selectRow = new Function("EventManager",
        "return async function selectRow(row) {" + selectRowBody + "};"
    )({ rowSelected: { dispatch() { rowDispatchCount++; } } });
    let inspectionClosed = 0;
    const rowContext = {
        previewIsInspection: true,
        hidePreview() { inspectionClosed++; this.previewIsInspection = false; }
    };
    await selectRow.call(rowContext, { type: "ranged" });
    assert.equal(inspectionClosed, 1,
        "Clicking a row while inspecting must close the read-only preview.");
    assert.equal(rowDispatchCount, 0,
        "Read-only inspection must not dispatch a row selection.");

    // A row's capture listener must ignore clicks originating from a card;
    // otherwise one card click is also interpreted as a row click.
    const clickHandlerBody = extractBody(boardSource, "function handleBoardContainerClick(row, event)");
    const rowSelections = [];
    const handleBoardClick = new Function("ui",
        "return function handleBoardContainerClick(row, event) {" + clickHandlerBody + "};"
    )({ selectRow(row) { rowSelections.push(row); } });
    const rowTarget = {};
    handleBoardClick(rowTarget, { target: { closest(selector) {
        assert.equal(selector, ".card");
        return {};
    } } });
    assert.equal(rowSelections.length, 0,
        "Clicking a card must not also select its containing row.");
    handleBoardClick(rowTarget, { target: { closest() { return null; } } });
    assert.deepEqual(rowSelections, [rowTarget],
        "Clicking empty row space must still select that row.");
    assert.match(boardSource, /this\.elem\?\.addEventListener\("click", event => handleBoardContainerClick\(this, event\), true\)/);
    assert.match(boardSource, /this\.elem_special\?\.addEventListener\("click", event => handleBoardContainerClick\(this, event\)\)/);
    assert.match(boardSource, /this\.elem\.addEventListener\("click", event => handleBoardContainerClick\(this, event\)\)/);

    // Online hand selection forces the full preview even for a plain unit.
    const showPreviewBody = extractBody(ui, "showPreview(card, allowClose = true)");
    const showPreview = new Function("game", "cardNeedsPreview", "AudioManager", "document",
        "return function showPreview(card, allowClose = true) {" + showPreviewBody + "};"
    )({ onlineMatchContext: true }, () => false, { playSFX() {} }, {
        getElementById() { return { classList: { remove() {} } }; }
    });
    const shown = [];
    showPreview.call({
        previewBroadcasted: false,
        setSelectable() {},
        showPreviewVisuals(value, broadcast) { shown.push([value, broadcast]); this.previewCard = value; }
    }, ownHandCard);
    assert.deepEqual(shown, [[ownHandCard, false]],
        "Online selection must show the full details locally without broadcasting them.");

    // The card-description styling is scoped to the live online preview and is reset offline.
    const previewVisualsBody = extractBody(ui, "showPreviewVisuals(card, broadcast = true)");
    const previewClassChanges = [];
    const previewClasses = new Set();
    const previewPanel = {
        classList: {
            toggle(name, enabled) {
                previewClassChanges.push([name, enabled]);
                if (enabled) previewClasses.add(name); else previewClasses.delete(name);
            },
            contains(name) { return previewClasses.has(name); },
            remove(name) { previewClassChanges.push([name, false]); previewClasses.delete(name); }
        },
        getElementsByClassName() { return [{}]; }
    };
    const showPreviewVisuals = new Function("game", "window", "setCardArtwork",
        "return function showPreviewVisuals(card, broadcast = true) {" + previewVisualsBody + "};"
    )({ onlineMatchContext: { id: "room" } }, {}, () => {});
    const fitCalls = [];
    const previewContext = {
        preview: previewPanel,
        setDescription() {},
        fitOnlineDescriptionText(value) { fitCalls.push(value); },
        previewCard: null,
        previewBroadcasted: false
    };
    showPreviewVisuals.call(previewContext, publicCard, false);
    assert.ok(previewClassChanges.some(([name, enabled]) =>
        name === "online-card-preview" && enabled === true),
        "The larger centered description styling must activate in an online match.");

    previewClassChanges.length = 0;
    const showOfflinePreview = new Function("game", "window", "setCardArtwork",
        "return function showPreviewVisuals(card, broadcast = true) {" + previewVisualsBody + "};"
    )({ onlineMatchContext: null }, {}, () => {});
    showOfflinePreview.call(previewContext, publicCard, false);
    assert.ok(previewClassChanges.some(([name, enabled]) =>
        name === "online-card-preview" && enabled === false),
        "The online description class must be removed from offline previews.");
    assert.equal(fitCalls.length, 1,
        "Adaptive description fitting must run only for online previews.");

    const fitBody = extractBody(ui, "fitOnlineDescriptionText(desc)");
    const makeTextNode = (baseSize, clientHeight, requiredLines) => ({
        style: { fontSize: "" },
        clientHeight,
        get scrollHeight() {
            const size = Number.parseFloat(this.style.fontSize) || baseSize;
            return Math.ceil(size * requiredLines * 1.12);
        }
    });
    const fitTitle = makeTextNode(38, 42, 1);
    const fitDescription = makeTextNode(26, 82, 5);
    const fitDescriptionNode = { children: [null, fitTitle, fitDescription] };
    const fitMethod = new Function("window", "return function fitOnlineDescriptionText(desc) {" + fitBody + "};")({
        getComputedStyle(node) {
            return { fontSize: node === fitTitle ? "38px" : "26px" };
        }
    });
    fitMethod.call({}, fitDescriptionNode);
    assert.ok(Number.parseFloat(fitDescription.style.fontSize) < 26,
        "Long ability descriptions must shrink only enough to fit their own available space.");
    assert.ok(fitDescription.scrollHeight <= fitDescription.clientHeight + 1,
        "The online ability description must not remain clipped after adaptive fitting.");
    assert.equal(fitTitle.style.fontSize, "38px",
        "A short title such as Medic must retain its large headline size.");

    const inspectRuleStart = css.indexOf(".online-guest-inspectable {");
    assert.notEqual(inspectRuleStart, -1, "Guest public cards must remain clickable in every turn state.");
    const inspectRuleEnd = css.indexOf("}", inspectRuleStart);
    const inspectRule = css.slice(inspectRuleStart, inspectRuleEnd);
    assert.ok(inspectRule.includes("pointer-events: auto !important;"),
        "Inspectability must override the card's own .noclick class.");
    assert.ok(!inspectRule.includes("main.noclick"),
        "Inspectability must not depend on the whole game surface being locked.");
    assert.ok(css.includes("main.noclick #click-background:not(.noclick)"));
    const cardHoverRule = css.match(/\.card-selectable\s*>\s*\.card:hover\s*\{([^}]+)\}/);
    assert.ok(cardHoverRule, "Selectable cards must retain a visible hover affordance.");
    assert.match(cardHoverRule[1], /outline\s*:/,
        "Hover must remain visible through an outline that does not change layout.");
    assert.doesNotMatch(cardHoverRule[1],
        /\b(?:top|left|right|bottom|margin(?:Top|Bottom|Left|Right)?|transform|border(?:Top|Right|Bottom|Left)?)\s*:/i,
        "Hovering a card must not move, scale, resize or reflow it.");
    const baseCardRule = css.match(/(?:^|\n)\.card\s*\{([^}]+)\}/);
    assert.ok(baseCardRule, "Base card styling must remain explicit.");
    assert.doesNotMatch(baseCardRule[1], /transition:\s*[^;]*\btop\b/i,
        "Base cards must not animate positional top offsets on click/hover.");
    const entryAnimation = css.match(/@keyframes onlineCardEnter\s*\{([\s\S]*?)\n\}/);
    assert.ok(entryAnimation, "New online cards must retain an entrance animation.");
    assert.doesNotMatch(entryAnimation[1], /scale\s*\(/,
        "An entering card must keep the same size as cards already on the board.");
    assert.ok(boot.includes("onlineGuestSetInspectableCard(container, card)"));
    assert.ok(boot.includes("onlineGuestSetInspectableCard(row, desired)"));
    assert.ok(boot.includes("function onlineGuestMarkLeaderCardsInspectable()"));
    assert.ok(boot.includes('player.leader.elem.classList.add("online-guest-inspectable")'));
    assert.ok(htmlCacheIsFresh(), "Both the online UI script and card-inspection stylesheet must bust the browser cache.");
    const boardPreviewRule = css.match(/main\s*>\s*\.card-preview\s*\{([^}]+)\}/);
    assert.ok(boardPreviewRule, "In-game card details must be positioned inside the rendered board.");
    assert.match(boardPreviewRule[1], /position\s*:\s*absolute\s*;/);
    assert.match(boardPreviewRule[1], /inset\s*:\s*0\s*;/);
    const boardPreviewArtRule = css.match(/main\s*>\s*\.card-preview\s*>\s*\.card-lg\s*\{([^}]+)\}/);
    assert.ok(boardPreviewArtRule, "The enlarged card must use board-relative coordinates.");
    assert.match(boardPreviewArtRule[1], /top\s*:\s*11\.95cqw\s*;/);
    assert.match(boardPreviewArtRule[1], /left\s*:\s*80\.3cqw\s*;/);
    const boardPreviewDescriptionRule = css.match(/main\s*>\s*\.card-preview\s*>\s*\.card-description\s*\{([^}]+)\}/);
    assert.ok(boardPreviewDescriptionRule, "The description must remain within the game board.");
    assert.match(boardPreviewDescriptionRule[1], /top\s*:\s*42\.9cqw\s*;/);
    assert.match(boardPreviewDescriptionRule[1], /left\s*:\s*67\.28cqw\s*;/);
    assert.match(boardPreviewDescriptionRule[1], /height\s*:\s*10\.8cqw\s*;/);
    assert.match(boardPreviewDescriptionRule[1], /width\s*:\s*29\.12cqw\s*;/);
    const titleRule = css.match(/main\s*>\s*\.card-preview\s*>\s*\.card-description\s*>\s*h1\s*\{([^}]+)\}/);
    const descriptionRule = css.match(/main\s*>\s*\.card-preview\s*>\s*\.card-description\s*>\s*p\s*\{([^}]+)\}/);
    assert.ok(titleRule && descriptionRule);
    assert.match(titleRule[1], /text-align\s*:\s*center\s*;/);
    assert.match(descriptionRule[1], /text-align\s*:\s*center\s*;/);
    assert.match(titleRule[1], /font-size\s*:\s*clamp\(14px,\s*1\.55cqw,\s*26px\)/);
    assert.match(descriptionRule[1], /font-size\s*:\s*clamp\(12px,\s*1\.35cqw,\s*21px\)/);

    console.log("Guest card order and online card detail tests passed.");
}).catch(error => {
    console.error(error);
    process.exitCode = 1;
});
