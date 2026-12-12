// =========================================================
// FACTION SELECT SCREEN
// =========================================================
const FactionSelectScreen = (() => {
	const WITCHER_FACTIONS = [
		{
			key: "realms",
			name: "Northern Realms",
			shield: "img/icons/deck_shield_realms.png",
			desc: "Draw a card at the start of a round won. Forge an army of humans with leader Foltest.",
			ability: "Draw on win"
		},
		{
			key: "nilfgaard",
			name: "Nilfgaard",
			shield: "img/icons/deck_shield_nilfgaard.png",
			desc: "Win the round if the score is tied. The Emperor's legions do not fail.",
			ability: "Wins draws"
		},
		{
			key: "monsters",
			name: "Monsters",
			shield: "img/icons/deck_shield_monsters.png",
			desc: "One random Monster card remains after each round. Overwhelming numbers.",
			ability: "Card stays"
		},
		{
			key: "scoiatael",
			name: "Scoia'tael",
			shield: "img/icons/deck_shield_scoiatael.png",
			desc: "Choose who goes first at the start of the game. Ambush tactics.",
			ability: "Goes first"
		},
		{
			key: "skellige",
			name: "Skellige",
			shield: "img/icons/deck_shield_skellige.png",
			desc: "Two discard pile cards return to the battlefield at round start. Viking resilience.",
			ability: "Resurrect 2"
		}
	];
	const WITCHER1_FACTIONS = [
		{
			key: "brothel",
			name: "Brothel",
			shield: "img/icons/deck_logo_brothel.png",
			desc: "After a lost round, draw a card. A standalone Witcher 1 deck using The Witcher 3 neutral, weather and special cards.",
			ability: "Draw on loss",
			group: "witcher1"
		}
	];

	const screen = document.getElementById("faction-select-screen");
	const witcherContainer = document.getElementById("fs-factions");
	const witcher1Container = document.getElementById("fs-witcher1-factions");
	const cyberpunkContainer = document.getElementById("fs-cyberpunk-factions");
	const starwarsContainer = document.getElementById("fs-starwars-factions");
	let returnTo = "menu";

	function factionCards() {
		const cyberpunk = Object.keys(factions)
			.filter(key => factions[key].group === "cyberpunk")
			.map(key => ({
				key,
				name: factions[key].name,
				desc: factions[key].description,
				ability: factions[key].description.split(".")[0],
				initials: factions[key].initials,
				emblem: factions[key].emblem,
				factionArt: factions[key].factionArt,
				group: "cyberpunk"
			}));
		const starwars = Object.keys(factions)
			.filter(key => factions[key].group === "starwars")
			.map(key => ({
				key,
				name: factions[key].name,
				desc: factions[key].description,
				ability: factions[key].description.split(".")[0],
				initials: factions[key].initials,
				emblem: factions[key].emblem,
				factionArt: factions[key].factionArt,
				group: "starwars"
			}));
		// Order: Witcher 3, Cyberpunk 2077, Star Wars, Witcher 1
		return WITCHER_FACTIONS
			.concat(cyberpunk)
			.concat(starwars)
			.concat(WITCHER1_FACTIONS);
	}

	function build() {
		witcherContainer.innerHTML = "";
		if (witcher1Container) witcher1Container.innerHTML = "";
		cyberpunkContainer.innerHTML = "";
		if (starwarsContainer) starwarsContainer.innerHTML = "";
		factionCards().forEach(f => {
			const card = document.createElement("button");
			card.type = "button";
			card.className = "fs-faction-card" + (dm.faction === f.key ? " is-current" : "");
			card.setAttribute("aria-pressed", String(dm.faction === f.key));
			if (f.factionArt && f.group !== "cyberpunk" && f.group !== "starwars") {
				card.classList.add("has-faction-art");
				card.style.setProperty("--faction-art", `url("${assetURL(f.factionArt)}")`);
			}
			const emblem = f.shield
				? `<img class="fs-faction-shield" src="${assetURL(f.shield)}" alt="">`
				: f.emblem
					? `<img class="fs-faction-shield fs-faction-logo" src="${assetURL(f.emblem)}" alt="">`
				: `<span class="fs-faction-shield fs-faction-initials" aria-hidden="true">${f.initials}</span>`;
			card.innerHTML = `
				${emblem}
				<span class="fs-faction-name">${f.name}</span>
				<span class="fs-faction-desc">${f.desc}</span>
				<span class="fs-faction-cta">${dm.faction === f.key ? "Current Deck · Open" : "Choose Deck"}</span>
			`;
			card.addEventListener("click", () => choose(f.key));
			const targetContainer = f.group === "cyberpunk"
				? cyberpunkContainer
				: f.group === "starwars" && starwarsContainer
					? starwarsContainer
					: f.group === "witcher1" && witcher1Container
						? witcher1Container
						: witcherContainer;
			targetContainer.appendChild(card);
		});
	}

	function choose(factionKey) {
		AudioManager.playSFX('menu_opening');
		// Tell DeckMaker to load this faction
		if (typeof dm !== "undefined" && dm.loadFaction) {
			dm.loadFaction(factionKey);
		}
		screen.classList.add("hide");
		const deckScreen = document.getElementById("deck-customization");
		deckScreen.classList.remove("hide");
		deckScreen.querySelector("#card-bank").scrollTop = 0;
		deckScreen.querySelector("#card-deck").scrollTop = 0;
		document.body.classList.remove("faction-select-open");
		document.body.classList.remove("menu-open", "start-open");
	}

	function show(destination = "menu") {
		returnTo = destination;
		if (destination === "deck")
			document.getElementById("deck-customization").classList.add("hide");
		build();
		screen.classList.remove("hide");
		document.body.classList.add("faction-select-open");
	}

	function hide() {
		screen.classList.add("hide");
		document.body.classList.remove("faction-select-open");
	}

	// Back button
	document.getElementById("fs-back-btn").addEventListener("click", () => {
		AudioManager.playSFX('menu_opening');
		hide();
		if (returnTo === "deck") {
			document.getElementById("deck-customization").classList.remove("hide");
		} else {
			document.getElementById("start-screen").classList.remove("hide");
			document.body.classList.add("menu-open", "start-open");
		}
	});

	return { show, hide };
})();

// =========================================================
// START MENU ART — randomized crests and hero cards
// =========================================================
const StartMenuArt = (() => {
	const WITCHER_CRESTS = [
		"img/icons/deck_shield_realms.png",
		"img/icons/deck_shield_nilfgaard.png",
		"img/icons/deck_shield_monsters.png",
		"img/icons/deck_shield_scoiatael.png",
		"img/icons/deck_shield_skellige.png"
	];
	const CYBERPUNK_CRESTS = [
		"img/icons/deck_logo_nc_crew.png",
		"img/icons/deck_logo_nc_edgerunners.png",
		"img/icons/deck_logo_nc_corpo.png",
		"img/icons/deck_logo_nc_gangs.png",
		"img/icons/deck_logo_nc_legends.png"
	];
	const STARWARS_CRESTS = [
		"img/icons/deck_logo_sw_rebels.png",
		"img/icons/deck_logo_sw_empire.png",
		"img/icons/deck_logo_sw_clones.png",
		"img/icons/deck_logo_sw_hunters.png",
		"img/icons/deck_logo_sw_droids.png"
	];

	// Hero art lives in img/lg for all franchises.
	const heroArtPath = card => {
		if (card.artwork && /^img\/lg\/[^/]+\.(jpg|png)$/.test(card.artwork))
			return card.artwork;
		if (card.filename && !card.filename.includes("/") && card.deck)
			return `img/lg/${card.deck}_${card.filename}.jpg`;
		return null;
	};
	const heroPool = franchise => card_dict
		.filter(card => {
			const abilities = (card.ability || "").split(" ");
			if (franchise === "cyberpunk") {
				// Include all Night City Hero units AND Night City Leaders for rich hover cycling.
				return /cyberpunk/i.test(card.collection || "") &&
					(abilities.includes("hero") || card.row === "leader");
			}
			if (franchise === "starwars") {
				return card.collection === "starwars" &&
					(abilities.includes("hero") || card.row === "leader");
			}
			return card.row !== "leader" && abilities.includes("hero") &&
				!/cyberpunk/i.test(card.collection || "") && card.collection !== "starwars";
		})
		.map(heroArtPath)
		.filter(Boolean);

	const slots = [
		{ id: "menu-crest-witcher", pool: WITCHER_CRESTS.map(assetURL) },
		{ id: "menu-crest-cyberpunk", pool: CYBERPUNK_CRESTS.map(assetURL) },
		{ id: "menu-crest-starwars", pool: STARWARS_CRESTS.map(assetURL) },
		{ id: "menu-hero-witcher", pool: [...new Set(heroPool("witcher"))].map(assetURL) },
		{ id: "menu-hero-cyberpunk", pool: [...new Set(heroPool("cyberpunk"))].map(assetURL) },
		{ id: "menu-hero-starwars", pool: [...new Set(heroPool("starwars"))].map(assetURL) }
	].map(slot => ({ ...slot, elem: document.getElementById(slot.id) }));

	function shufflePool(pool) {
		const shuffled = pool.slice();
		for (let i = shuffled.length - 1; i > 0; i--) {
			const j = randomInt(i + 1);
			[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
		}
		return shuffled;
	}
	function pickDifferent(slot, current) {
		if (!slot.pool.length) return current;
		if (!slot.bag || !slot.bag.length) {
			slot.bag = shufflePool(slot.pool);
			if (slot.bag.length > 1 && slot.bag[slot.bag.length - 1] === current) {
				[slot.bag[0], slot.bag[slot.bag.length - 1]] =
					[slot.bag[slot.bag.length - 1], slot.bag[0]];
			}
		}
		return slot.bag.pop();
	}

	// Continuous smooth cycling: a new image is shown every 650ms for as long
	// as the pointer stays on the mode card. Each swap gets a gentle pulse.
	const timers = new WeakMap();
	function startShuffle(slot) {
		stopShuffle(slot);
		const img = slot.elem;
		if (!img || !slot.pool.length) return;
		const cycle = () => {
			img.src = pickDifferent(slot, img.getAttribute("src"));
			img.classList.add("art-cycling");
			setTimeout(() => img.classList.remove("art-cycling"), 300);
		};
		cycle();
		timers.set(slot, setInterval(cycle, 650));
	}
	function stopShuffle(slot) {
		const timer = timers.get(slot);
		if (timer) clearInterval(timer);
		timers.delete(slot);
		slot.elem?.classList.remove("art-cycling");
	}

	// Initial picks (no animation), plus preloading so swaps never blink.
	slots.forEach(slot => {
		if (!slot.elem) return;
		if (slot.pool.length) {
			const initial = slot.pool[randomInt(slot.pool.length)];
			slot.elem.src = initial;
			slot.bag = shufflePool(slot.pool.filter(src => src !== initial));
		}
	});

	// Preloading every hero image at startup cost ~30 MB. Instead each pool is
	// loaded the first time the player hovers or taps its mode card, so the
	// shuffle never blinks but the first paint stays light.
	const preloaded = new WeakSet();
	function preloadSlots(list) {
		list.forEach(slot => {
			if (preloaded.has(slot)) return;
			preloaded.add(slot);
			slot.pool.forEach(src => { const preload = new Image(); preload.decoding = "async"; preload.src = src; });
		});
	}

	const classic = document.getElementById("mode-classic");
	const draft = document.getElementById("mode-draft");
	classic?.addEventListener("mouseenter", () => { preloadSlots(slots.slice(0, 3)); startShuffle(slots[0]); startShuffle(slots[1]); startShuffle(slots[2]); });
	classic?.addEventListener("mouseleave", () => { stopShuffle(slots[0]); stopShuffle(slots[1]); stopShuffle(slots[2]); });
	draft?.addEventListener("mouseenter", () => { preloadSlots(slots.slice(3)); startShuffle(slots[3]); startShuffle(slots[4]); startShuffle(slots[5]); });
	draft?.addEventListener("mouseleave", () => { stopShuffle(slots[3]); stopShuffle(slots[4]); stopShuffle(slots[5]); });

	return { startShuffle, stopShuffle, slots };
})();

function fitBoardToViewport() {
	const boardH = window.innerWidth * 1080 / 1920;
	const scale = boardH > window.innerHeight ? (window.innerHeight / boardH) : 1;
	const mainEl = document.querySelector("main");
	const deckEl = document.getElementById("deck-customization");
	const carouselEl = document.getElementById("carousel");
	// Phone landscape: CSS already sizes/centres <main> (16:9, translateX(-50%)),
	// a JS scale would double-shrink it and push it off-centre.
	const cssFitsMain = window.matchMedia("(max-width: 1100px) and (orientation: landscape)").matches;
	[mainEl, deckEl, carouselEl].forEach(el => {
		if (!el) return;
		if (el === mainEl && cssFitsMain) { el.style.transform = ""; el.style.transformOrigin = ""; return; }
		el.style.transformOrigin = "top center";
		el.style.transform = scale < 1 ? `scale(${scale})` : "";
	});
	// Re-align row scores after resize
	alignRowScores();
	alignGameSettings();
}

function alignGameSettings() {
	const main = document.querySelector("main");
	if (!main) return;
	const controls = ["toggle-notifications", "toggle-music", "toggle-sfx"]
		.map(id => document.getElementById(id))
		.filter(element => element && !element.classList.contains("deck-menu"));
	if (!controls.length) return;

	const mainRect = main.getBoundingClientRect();
	const bottom = Math.max(12, window.innerHeight - mainRect.bottom + 12);
	let left = Math.max(12, mainRect.left + 12);
	controls.forEach(element => {
		element.style.position = "fixed";
		element.style.top = "auto";
		element.style.right = "auto";
		element.style.bottom = bottom + "px";
		element.style.left = left + "px";
		left += element.getBoundingClientRect().width + 10;
	});
}

window.addEventListener("resize", fitBoardToViewport);
fitBoardToViewport();

/**
- alignRowScores() — pixel-perfect centering of row-score circles.
 *
- board.jpg (1920Ă—1080) has 6 circles at these Y-centers:
-   op-siege:  75px
-   op-ranged: 206px
-   op-close:  345px
-   me-close:  493px  (first row of me-field)
-   me-ranged: 626px
-   me-siege:  764px
- All circles are 54px tall â†’ radius 27px
 *
- Strategy: for each .field-row we get the row's bounding rect,
- compute where the circle center should be in px, then set
- the .row-score element's top so it is centered there.
 */
function alignRowScores() {
	const main = document.querySelector("main");
	if (!main) return;
	const mainRect = main.getBoundingClientRect();
	const boardH = mainRect.height;
	const localBoardH = main.offsetHeight;
	const scaleY = localBoardH ? boardH / localBoardH : 1;
	if (!scaleY) return;

	// Score circles are measured in the 1920Ă—1080 board image.
	const circleY = {
		"op-siege": 75,
		"op-ranged": 206,
		"op-close": 345,
		"me-close": 493,
		"me-ranged": 626,
		"me-siege": 764,
	};
	const circleCenterX = 537;
	const circleSize = 54;
	const scaleX = main.offsetWidth ? mainRect.width / main.offsetWidth : 1;
	const fitScoreNumber = (scoreEl, circleH) => {
		const digits = String(scoreEl.textContent || "0").trim().length;
		const ratio = digits >= 4 ? 0.47 : digits === 3 ? 0.68 : 0.9;
		const minRatio = digits >= 4 ? 0.5 : 0.68;
		const visibleFontSize = Math.max(Math.min(9, circleH * minRatio), Math.min(36, circleH * ratio));
		scoreEl.style.fontSize = (visibleFontSize / scaleY) + "px";
		scoreEl.classList.toggle("score-three-digits", digits >= 3);
	};

	const fieldOp = document.getElementById("field-op");
	const fieldMe = document.getElementById("field-me");
	if (!fieldOp || !fieldMe) return;

	// op rows: siege, ranged, close
	const opRows = fieldOp.querySelectorAll(".field-row");
	const opRowNames = ["siege", "ranged", "close"];
	opRows.forEach((row, i) => {
		const scoreEl = row.querySelector(".row-score");
		if (!scoreEl) return;
		const rowRect = row.getBoundingClientRect();
		const key = "op-" + opRowNames[i];
		// Circle center Y in page pixels
		const circleCenterY = mainRect.top + (circleY[key] / 1080) * boardH;
		const circleH = (circleSize / 1080) * boardH;
		const circleW = (circleSize / 1920) * mainRect.width;
		// Row top in page pixels
		const rowTop = rowRect.top;
		const scoreH = circleH / scaleY;
		const scoreTop = (circleCenterY - rowTop - circleH / 2) / scaleY - 1.5 / scaleY;
		const scoreLeft = (
			mainRect.left + (circleCenterX / 1920) * mainRect.width - rowRect.left - circleW / 2
		) / scaleX - 1.5 / scaleX;
		scoreEl.style.top = scoreTop + "px";
		scoreEl.style.height = scoreH + "px";
		scoreEl.style.left = scoreLeft + "px";
		scoreEl.style.width = circleW / scaleX + "px";
		fitScoreNumber(scoreEl, circleH);
	});

	// me rows: close, ranged, siege
	const meRows = fieldMe.querySelectorAll(".field-row");
	const meRowNames = ["close", "ranged", "siege"];
	meRows.forEach((row, i) => {
		const scoreEl = row.querySelector(".row-score");
		if (!scoreEl) return;
		const rowRect = row.getBoundingClientRect();
		const key = "me-" + meRowNames[i];
		const circleCenterY = mainRect.top + (circleY[key] / 1080) * boardH;
		const circleH = (circleSize / 1080) * boardH;
		const circleW = (circleSize / 1920) * mainRect.width;
		const rowTop = rowRect.top;
		const scoreH = circleH / scaleY;
		const scoreTop = (circleCenterY - rowTop - circleH / 2) / scaleY - 1.5 / scaleY;
		const scoreLeft = (
			mainRect.left + (circleCenterX / 1920) * mainRect.width - rowRect.left - circleW / 2
		) / scaleX - 1.5 / scaleX;
		scoreEl.style.top = scoreTop + "px";
		scoreEl.style.height = scoreH + "px";
		scoreEl.style.left = scoreLeft + "px";
		scoreEl.style.width = circleW / scaleX + "px";
		fitScoreNumber(scoreEl, circleH);
	});
}

// Coalesce repeated row-score layout work into one animation frame. A snapshot
// can update all six rows at once; measuring and writing each row synchronously
// causes avoidable layout thrashing.
let alignRowScoresFrame = 0;
function scheduleAlignRowScores() {
	if (alignRowScoresFrame) return;
	alignRowScoresFrame = requestAnimationFrame(() => {
		alignRowScoresFrame = 0;
		alignRowScores();
	});
}

// Run alignment at start and whenever game updates scores
window.addEventListener("load", () => setTimeout(() => {
	alignRowScores();
	alignGameSettings();
}, 150));
// MutationObserver to re-align whenever row-score content changes
(function setupScoreObserver() {
	const obs = new MutationObserver(() => scheduleAlignRowScores());
	document.querySelectorAll(".row-score").forEach(el =>
		obs.observe(el, { childList: true, characterData: true, subtree: true })
	);
	// Also observe field sections appearing
	const main = document.querySelector("main");
	if (main) obs.observe(main, { subtree: false, childList: true });
})();

function initStartBgAnimation() {
	const canvas = document.getElementById("start-bg-canvas");
	const startScreen = document.getElementById("start-screen");
	if (!canvas || !startScreen) return;
	const ctx = canvas.getContext("2d");
	const embers = [];
	const touchDevice = navigator.maxTouchPoints > 0
		|| window.matchMedia("(hover: none), (pointer: coarse)").matches;
	const COUNT = touchDevice ? 24 : 65;
	const frameInterval = touchDevice ? 1000 / 30 : 0;
	let frameRequest = null;
	let lastFrame = 0;
	let backgroundGradient;

	function resize() {
		canvas.width = window.innerWidth;
		canvas.height = window.innerHeight;
		const w = canvas.width, h = canvas.height;
		backgroundGradient = ctx.createRadialGradient(w * 0.5, h * 0.45, h * 0.05, w * 0.5, h * 0.5, w * 0.7);
		backgroundGradient.addColorStop(0, "rgba(38, 28, 16, 0.42)");
		backgroundGradient.addColorStop(0.5, "rgba(18, 14, 10, 0.25)");
		backgroundGradient.addColorStop(1, "rgba(3, 3, 3, 0.95)");
	}
	resize();
	window.addEventListener("resize", resize);

	for (let i = 0; i < COUNT; i++) {
		embers.push({
			x: Math.random() * canvas.width,
			y: Math.random() * canvas.height,
			r: 0.8 + Math.random() * 2.4,
			vy: -(0.3 + Math.random() * 0.9),
			vx: (Math.random() - 0.5) * 0.45,
			alpha: 0.2 + Math.random() * 0.7,
			phase: Math.random() * Math.PI * 2
		});
	}

	// Every roughly a minute, eight random card arts fly upward at random speeds.
	// Only URLs are kept; an image is requested when a card actually flies.
	const cardPool = [...new Set(StartMenuArt.slots.flatMap(s => s.pool))].filter(Boolean);
	const flyingImages = new Map();
	const flyingImage = src => {
		let image = flyingImages.get(src);
		if (!image) { image = new Image(); image.src = src; flyingImages.set(src, image); }
		return image;
	};
	const flyingCards = [];
	let nextCardBurst = performance.now() + 45000 + Math.random() * 30000;

	function spawnCardBurst(w, h) {
		for (let i = 0; i < 8 && cardPool.length; i++) {
			const image = flyingImage(cardPool[randomInt(cardPool.length)]);
			const width = 46 + Math.random() * 34;
			flyingCards.push({
				image,
				w: width,
				h: width * 1.45,
				x: Math.random() * w,
				y: h + width + Math.random() * h * 0.35,
				vy: -(1.7 + Math.random() * 2.4),
				vx: (Math.random() - 0.5) * 0.65,
				rotation: (Math.random() - 0.5) * 0.5,
				spin: (Math.random() - 0.5) * 0.004,
				alpha: 0.18 + Math.random() * 0.22
			});
		}
	}

	function isAnimationVisible() {
		return !document.hidden && !startScreen.classList.contains("hide");
	}

	function scheduleFrame() {
		if (!isAnimationVisible() || frameRequest !== null) return;
		frameRequest = requestAnimationFrame(tick);
	}

	function stopAnimation() {
		if (frameRequest !== null) cancelAnimationFrame(frameRequest);
		frameRequest = null;
	}

	function tick(t) {
		frameRequest = null;
		if (!isAnimationVisible()) return;
		if (frameInterval && t - lastFrame < frameInterval) {
			scheduleFrame();
			return;
		}
		lastFrame = t;
		const w = canvas.width, h = canvas.height;
		ctx.clearRect(0, 0, w, h);
		ctx.fillStyle = backgroundGradient;
		ctx.fillRect(0, 0, w, h);

		ctx.shadowBlur = touchDevice ? 0 : 10;
		ctx.shadowColor = "rgba(255, 165, 45, 0.85)";
		for (const e of embers) {
			e.y += e.vy;
			e.x += e.vx + Math.sin(t * 0.0012 + e.phase) * 0.22;
			if (e.y < -10) { e.y = h + 10; e.x = Math.random() * w; }
			if (e.x < -10) e.x = w + 10;
			if (e.x > w + 10) e.x = -10;

			const pulse = 0.65 + 0.35 * Math.sin(t * 0.003 + e.phase);
			const a = e.alpha * pulse;
			ctx.beginPath();
			ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
			ctx.fillStyle = `rgba(255, 190, 75, ${a})`;
			ctx.fill();
		}
		ctx.shadowBlur = 0;

		// Rare card flyover: 8 random cards, random position and speed.
		if (t >= nextCardBurst) {
			spawnCardBurst(w, h);
			nextCardBurst = t + 60000 + Math.random() * 30000;
		}
		for (let i = flyingCards.length - 1; i >= 0; i--) {
			const card = flyingCards[i];
			card.y += card.vy;
			card.x += card.vx;
			card.rotation += card.spin;
			if (card.y < -card.h) { flyingCards.splice(i, 1); continue; }
			if (!card.image.complete || !card.image.naturalWidth) continue;
			ctx.save();
			ctx.globalAlpha = card.alpha;
			ctx.translate(card.x, card.y);
			ctx.rotate(card.rotation);
			ctx.shadowBlur = 12;
			ctx.shadowColor = "rgba(255, 190, 75, 0.35)";
			ctx.drawImage(card.image, -card.w / 2, -card.h / 2, card.w, card.h);
			ctx.restore();
		}
		scheduleFrame();
	}

	const startScreenObserver = new MutationObserver(() => {
		if (isAnimationVisible()) scheduleFrame();
		else stopAnimation();
	});
	startScreenObserver.observe(startScreen, { attributes: true, attributeFilter: ["class"] });
	document.addEventListener("visibilitychange", () => {
		if (isAnimationVisible()) scheduleFrame();
		else stopAnimation();
	});
	scheduleFrame();
}
initStartBgAnimation();

document.addEventListener('click', () => userInteracted = true, { once: true });
