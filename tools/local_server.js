"use strict";

// Minimal static server for Gwent Multiverse.
// Optional: the game and its local MP3 soundtrack also work from file://.

const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const PORT = Number(process.env.GC_PORT) || 8123;

const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".png": "image/png",
	".svg": "image/svg+xml",
	".mp3": "audio/mpeg",
	".wav": "audio/wav",
	".txt": "text/plain; charset=utf-8",
	".xml": "application/xml; charset=utf-8"
};

http.createServer((req, res) => {
	let pathname;
	try {
		pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
	} catch (e) {
		res.writeHead(400);
		return res.end("Bad request");
	}
	if (pathname === "/") pathname = "/index.html";

	const file = path.resolve(ROOT, "." + pathname);
	if (!file.startsWith(ROOT + path.sep) && file !== ROOT) {
		res.writeHead(403);
		return res.end("Forbidden");
	}

	fs.readFile(file, (err, data) => {
		if (err) {
			res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
			return res.end("404 — " + pathname);
		}
		res.writeHead(200, {
			"Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
			"Cache-Control": "no-cache, no-store, must-revalidate"
		});
		res.end(data);
	});
}).listen(PORT, "127.0.0.1", () => {
	console.log(`Gwent Multiverse running at http://localhost:${PORT}/`);
	console.log("Keep this window open while playing. Press Ctrl+C to stop.");
});
