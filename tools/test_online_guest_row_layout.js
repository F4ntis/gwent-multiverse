"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const boot = fs.readFileSync(path.join(root, "js", "gwent-boot.js"), "utf8");
const css = fs.readFileSync(path.join(root, "style.css"), "utf8");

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

console.log("Online guest row layout checks passed.");
