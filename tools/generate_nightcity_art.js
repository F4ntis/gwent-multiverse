"use strict";

// Generates local, stylized Night City card artwork (no external assets).
// Usage: node tools/generate_nightcity_art.js

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "img", "nightcity");
fs.mkdirSync(outDir, { recursive: true });

const { ncFactions, ncSpecialCards } = new Function(
	fs.readFileSync(path.join(root, "nightcity_data.js"), "utf8") +
	"; return { ncFactions, ncSpecialCards };"
)();

const palette = {
	crew: ["#ff2a6d", "#5a0033"],
	edgerunners: ["#ffcc00", "#5c3b00"],
	corps: ["#00d4ff", "#003a5c"],
	gangs: ["#b45cff", "#33004d"],
	legends: ["#39ff88", "#004d2a"],
	special: ["#f5f5f5", "#222831"]
};

function slug(text) {
	return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function initials(name) {
	return name.split(/\s+/).filter(w => /[a-z0-9]/i.test(w)).slice(0, 2)
		.map(w => w[0].toUpperCase()).join("");
}

function escapeXml(text) {
	return text.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
}

function makeArt(name, faction, subtitle) {
	const [accent, dark] = palette[faction] || palette.special;
	const id = slug(name);
	const seed = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
	const towers = Array.from({ length: 9 }, (_, i) => {
		const h = 90 + ((seed * (i + 3)) % 150);
		const x = i * 45 - 10;
		return `<rect x="${x}" y="${300 - h}" width="34" height="${h}" fill="${dark}" opacity="0.85"/>
			<rect x="${x + 6}" y="${300 - h + 12}" width="4" height="5" fill="${accent}" opacity="0.7"/>
			<rect x="${x + 18}" y="${300 - h + 28}" width="4" height="5" fill="${accent}" opacity="0.5"/>`;
	}).join("");
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="320" height="320">
	<defs>
		<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" stop-color="${dark}"/><stop offset="1" stop-color="#05060a"/>
		</linearGradient>
		<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="${accent}" stop-opacity="0.35"/>
			<stop offset="1" stop-color="${accent}" stop-opacity="0"/>
		</linearGradient>
	</defs>
	<rect width="320" height="320" fill="url(#bg)"/>
	<circle cx="${80 + seed % 160}" cy="90" r="95" fill="url(#fade)"/>
	${towers}
	<path d="M0 300 H320 V320 H0 Z" fill="#020306"/>
	<path d="M0 300 H320" stroke="${accent}" stroke-width="2" opacity="0.8"/>
	<text x="20" y="52" fill="${accent}" font-family="Arial, sans-serif" font-size="22" font-weight="bold" letter-spacing="4">${escapeXml(initials(name))}</text>
	<text x="20" y="292" fill="#e8f6ff" font-family="Arial, sans-serif" font-size="17" font-weight="bold" letter-spacing="1">${escapeXml(name)}</text>
	<text x="20" y="312" fill="${accent}" font-family="Arial, sans-serif" font-size="11" letter-spacing="2">${escapeXml(subtitle)}</text>
	<g stroke="${accent}" stroke-width="1" opacity="0.12">${Array.from({ length: 16 }, (_, i) => `<line x1="0" y1="${i * 20}" x2="320" y2="${i * 20}"/>`).join("")}</g>
</svg>`;
	fs.writeFileSync(path.join(outDir, id + ".svg"), svg, "utf8");
}

for (const [key, faction] of Object.entries(ncFactions)) {
	for (const [name] of faction.units) makeArt(name, key, faction.name);
	for (const leader of faction.leaders) makeArt(leader.name, key, "Leader · " + faction.name);
	makeArt(faction.name, key, "Faction");
}
for (const name of Object.keys(ncSpecialCards)) makeArt(name, "special", "Special card");

console.log("Generated SVG files in img/nightcity:");
console.log(fs.readdirSync(outDir).length);
