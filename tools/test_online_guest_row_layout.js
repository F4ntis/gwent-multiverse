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

const normalizer = boot.match(/function onlineGuestNormalizeRowLayout\(container\)\s*\{([\s\S]*?)\n\}/);
assert.ok(normalizer, "Online snapshot restore must normalize guest row layout.");
assert.match(normalizer[1], /container instanceof Row/);
assert.match(normalizer[1], /flexDirection\s*=\s*"row"/);
assert.match(normalizer[1], /flexWrap\s*=\s*"nowrap"/);
assert.match(normalizer[1], /card\.elem\.style\.position\s*=\s*"relative"/);
assert.match(boot, /if \(container instanceof Row\) onlineGuestNormalizeRowLayout\(container\);/);

console.log("Online guest row layout checks passed.");
