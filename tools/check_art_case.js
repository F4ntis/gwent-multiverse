"use strict";

// GitHub Pages serves files case-sensitively, while Windows does not. This
// guard verifies that every literal img/ reference in the client sources
// matches the exact on-disk file name, so a reference such as
// "img/lg/nc_crew_Cassidy.jpg" cannot silently fall back to a 404 "no-art"
// card on the published site.
//
// Run: node tools/check_art_case.js

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const sources = [
	"index.html",
	"README.md",
	"style.css",
	...fs.readdirSync(path.join(root, "js"))
		.filter(name => name.endsWith(".js"))
		.map(name => path.join("js", name))
];

// Map lower-case relative path -> exact on-disk relative path.
const onDisk = new Map();
(function walk(rel) {
	const dir = path.join(root, "img", rel);
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const relPath = rel ? rel + "/" + entry.name : entry.name;
		if (entry.isDirectory()) walk(relPath);
		else onDisk.set(relPath.toLowerCase(), relPath);
	}
})("");

const refPattern = /img\/([A-Za-z0-9_./-]+\.(?:jpe?g|png|webp|gif|avif))/g;
const checked = new Set();
const missing = [];
const wrongCase = [];

for (const source of sources) {
	let text = fs.readFileSync(path.join(root, source), "utf8");
	if (source.endsWith(".css")) text = text.replace(/\/\*[\s\S]*?\*\//g, "");
	let match;
	while ((match = refPattern.exec(text))) {
		const ref = match[1];
		if (checked.has(ref)) continue;
		checked.add(ref);
		const actual = onDisk.get(ref.toLowerCase());
		if (!actual) missing.push(`${ref}  (${source})`);
		else if (actual !== ref) wrongCase.push(`${ref}  ->  ${actual}  (${source})`);
	}
}

console.log(`Checked ${checked.size} literal image references.`);
if (wrongCase.length) {
	console.error(`\nWrong file-name case (${wrongCase.length}):\n${wrongCase.join("\n")}`);
}
if (missing.length) {
	console.error(`\nMissing files (${missing.length}):\n${missing.join("\n")}`);
}
if (wrongCase.length || missing.length) process.exitCode = 1;
else console.log("All image references match exact on-disk file names.");
