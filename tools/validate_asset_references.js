"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const scanFiles = ["index.html", "style.css"];

for (const name of fs.readdirSync(root)) {
	if (name.endsWith(".js")) scanFiles.push(name);
}
for (const name of fs.readdirSync(path.join(root, "js"))) {
	if (name.endsWith(".js")) scanFiles.push(path.join("js", name));
}
for (const name of fs.readdirSync(path.join(root, "tools"))) {
	// check_art_case.js only mentions an example path in a message.
	if (name.endsWith(".js") && name !== "check_art_case.js") scanFiles.push(path.join("tools", name));
}

const missing = new Set();
const checked = new Set();

function checkLiteral(literal, source) {
	if (!literal || /^[a-z]+:\/\//i.test(literal) || literal.startsWith("data:")) return;
	if (literal.includes("$") || literal.includes("${")) return;
	literal = literal.split(/[?#]/)[0];
	if (!/\.(jpg|jpeg|png|gif|svg|mp3|wav|css|js|html|xml|txt)$/i.test(literal)) return;
	if (!/^(img|svg|sfx|music|tools|js)\//.test(literal) &&
		!["style.css", "index.html"].includes(literal)) return;
	const candidate = path.resolve(root, literal);
	if (!candidate.startsWith(root + path.sep) && candidate !== root) return;
	if (checked.has(candidate)) return;
	checked.add(candidate);
	if (!fs.existsSync(candidate)) missing.add(`${source}: ${literal}`);
}

for (const relative of scanFiles) {
	const file = path.join(root, relative);
	if (!fs.existsSync(file)) continue;
	let text = fs.readFileSync(file, "utf8");
	if (relative.endsWith(".css"))
		text = text.replace(/\/\*[\s\S]*?\*\//g, "");
	const patterns = [
		/(?:src|href)\s*=\s*["']([^"']+)["']/gi,
		/url\(\s*["']?([^"'")]+)["']?\s*\)/gi,
		/["'`]((?:img|svg|sfx|music)\/[^"'`]+)["'`]/gi
	];
	for (const pattern of patterns) {
		let match;
		while ((match = pattern.exec(text)) !== null) checkLiteral(match[1], relative);
	}
}

if (missing.size) {
	console.error("Missing local asset references:");
	for (const item of [...missing].sort()) console.error(`- ${item}`);
	process.exit(1);
}

console.log(`Validated ${checked.size} literal local asset/script references; none missing.`);
