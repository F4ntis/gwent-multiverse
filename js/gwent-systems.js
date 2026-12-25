class AudioManager
{
	static source = {};
	// Every sound instance that has been played, cached or one-shot, is kept
	// here so the slider can change its volume even while it is playing.
	static active = new Set();
	static known = new WeakSet();

	static init()
	{
		[
			'turn_me', 'turn_op', "ui_card", 'ui_card_bank', 'open', 'draw',
			'clear', 'fog', 'frost', 'rain', 
			'horn', 'spy', 'medic', 'morale', 'scorch', 'bond', 'decoy', "mardroeme",
			'hero', 'common_close', 'common_ranged', 'common_siege'
		].forEach(s => AudioManager.source[s] = getAudio(s));
		AudioManager.applyVolume();
	}

	// Applies the saved volume to cached sounds and to sounds already playing.
	static applyVolume()
	{
		const volume = Settings.sfxVolume.get() / 100;
		const apply = a => {
			if (a && typeof a.volume === "number") a.volume = volume;
		};
		Object.values(AudioManager.source).forEach(apply);
		AudioManager.active.forEach(apply);
	}

	// Registers an Audio instance so later slider changes affect it too.
	static track(audio)
	{
		if (!audio || typeof audio.volume !== "number") return audio;
		AudioManager.active.add(audio);
		audio.volume = Settings.sfxVolume.get() / 100;
		if (!AudioManager.known.has(audio)) {
			AudioManager.known.add(audio);
			audio.addEventListener("ended", () => AudioManager.active.delete(audio), { once: true });
		}
		return audio;
	}

	// Used when the sound toggle is switched off: silence sounds already playing.
	static stopAll()
	{
		AudioManager.active.forEach(a => {
			try { a.pause(); a.currentTime = 0; } catch (e) { /* not loaded */ }
		});
		AudioManager.active.clear();
		Object.values(AudioManager.source).forEach(a => {
			try { a.pause(); a.currentTime = 0; } catch (e) { /* not loaded */ }
		});
	}

	static async play(key, waitTime = -1, forceWait = false)
	{
		if (AudioManager.source[key])
		{
			const audio = AudioManager.track(AudioManager.source[key]);
			if (!audio)
				return;
			if (audio instanceof Audio)
			{
				const isPlaying = audio.currentTime > 0 && !audio.paused && !audio.ended 
				if (isPlaying)
				{
					audio.pause();
					audio.currentTime = 0;
				}
				if (waitTime === -1 || (!forceWait && waitTime >= audio.duration * 1000))
					return await asyncAudio(audio);
				else
				{
					audio.play();
					return await sleep(waitTime);
				}
			}
		}
		else
		{
			return await playAudio(key)
		}
	}

	static async playSFX(key, waitTime = -1, forceWait = false)
	{
		if (Settings.soundEffects.isEnabled())
		{
			return await AudioManager.play(key, waitTime, forceWait);
		}
	}
}

class AudioCycle
{
	constructor(...paths)
	{
		this.sources = [];
		this.index = 0;
		for (let i = 0; i < paths.length; ++i)
		{
			this.sources.push(AudioManager.track(getAudio(paths[i])));
		}
	}

	play()
	{
		const audio = this.sources[this.index];
		AudioManager.track(audio);
		audio.play().then(() => {
			audio.pause();
			audio.currentTime = 0;
		});
		this.index = (this.index + 1) % this.sources.length;
	}

	pause()
	{
		this.sources.forEach(a => a.pause());
	}
}

// localStorage can throw (private mode, blocked site data) or hold damaged values.
// Every saved setting goes through these helpers so the game still starts.
const SafeStorage = {
	get(key) {
		try { return window.localStorage ? window.localStorage.getItem(key) : null; }
		catch (e) { return null; }
	},
	set(key, value) {
		try { if (window.localStorage) window.localStorage.setItem(key, value); }
		catch (e) { /* storage unavailable or full: keep the value in memory only */ }
	},
	remove(key) {
		try { if (window.localStorage) window.localStorage.removeItem(key); }
		catch (e) { /* ignore */ }
	}
};

class ToggleOption
{
	constructor(key, enableByDefault = true, action = ()=>{})
	{
		this.key = key;
		const saved = SafeStorage.get(this.key);
		this.enabled = (saved !== null && saved !== undefined) ? saved==="true" : enableByDefault;
		this.action = action;
	}
	isEnabled() { return this.enabled; }
	setEnabled(enable)
	{
		if (this.enabled === enable)
		{
			return;
		}
		this.enabled = enable;
		SafeStorage.set(this.key, this.enabled);
		this.action(this.enabled);
	}
	enable() { this.setEnabled(true); }
	disable() { this.setEnabled(false); }
	toggle() { this.setEnabled(!this.enabled); }
}

class SavedObject
{
	constructor(key, defaultValue = {}, action = ()=>{})
	{
		this.key = key;
		const saved = SafeStorage.get(this.key);
		if (typeof defaultValue === "string" || defaultValue instanceof String)
			defaultValue = JSON.parse(defaultValue);
		this.obj = defaultValue;
		if (saved !== null && saved !== undefined)
		{
			try
			{
				const parsed = JSON.parse(saved);
				if (parsed && typeof parsed === "object")
					this.obj = parsed;
			}
			catch (e)
			{
				// Damaged save: fall back to the default instead of blocking startup.
				SafeStorage.remove(this.key);
			}
		}
		this.action = action;
	}
	get()
	{
		return this.obj;
	}
	set(newObj)
	{
		if (!this.key)
		{
			return;
		}
		if (newObj === null || newObj === undefined)
		{
			newObj = {};
		}
		SafeStorage.set(this.key, JSON.stringify(newObj));
		if (this.action)
			this.action(this.obj);
	}
	clear()
	{
		this.obj = {};
		SafeStorage.remove(this.key);
	}
}

class SavedDeck extends SavedObject
{
	constructor(key, defaultValue = {}, action = ()=>{})
	{
		super(key, defaultValue, action);
	}
	get()
	{
		const temp_deck = {...super.get()};
		if (Array.isArray(temp_deck.cards))
		{
			temp_deck.cards = temp_deck.cards.map(c => ({index: c[0], count: c[1]}) );
		}
		return temp_deck;
	}
	set(newObj)
	{
		const temp_deck = {...newObj};
		temp_deck.cards = newObj.cards.map(c => [c.index, c.count]);
		super.set(temp_deck);
	}
	setCards(cards)
	{
		const deck = super.get();
		deck.cards = cards.map(c => [c.index, c.count]);
		super.set(deck);
	}
	setLeader(leader)
	{
		const deck = super.get();
		deck.leader = leader.index;
		super.set(deck);
	}
}

class SavedString
{
	constructor(key, defaultValue = "", action = ()=>{})
	{
		this.key = key;
		let saved = SafeStorage.get(this.key);
		if (saved === null || saved === undefined)
			saved = defaultValue;
		this.value = saved;
		this.action = action;
	}
	get() { return this.value; }
	set(newValue)
	{
		if (this.value === newValue)
			return;
		this.value = newValue;
		SafeStorage.set(this.key, newValue);
		if (this.action)
			this.action(this.value);
	}
}

class SavedNumber
{
	constructor(key, defaultValue = 0, action = ()=>{})
	{
		this.key = key;
		this.action = action;
		const saved = SafeStorage.get(key);
		const parsed = saved === null || saved === undefined ? NaN : Number(saved);
		this.value = Number.isFinite(parsed) ? parsed : defaultValue;
	}
	get() { return this.value; }
	set(newValue)
	{
		const number = clamp(0, 100, Math.round(Number(newValue) || 0));
		if (this.value === number) return;
		this.value = number;
		SafeStorage.set(this.key, String(number));
		this.action(number);
	}
}

class Settings
{
	static music = new ToggleOption("gc-music", true);
	static notifications = new ToggleOption("gc-notifications", true);
	static soundEffects = new ToggleOption("gc-sound-effects", true);
	static musicVolume = new SavedNumber("gc-music-volume", 70);
	static sfxVolume = new SavedNumber("gc-sound-volume", 80);
	static lastFaction = new SavedString("gc-last-faction", "realms"); 
	static realmsDeck = new SavedDeck("gc-deck-realms", premade_deck[0]);
	static nilfgaardDeck = new SavedDeck("gc-deck-nilfgaard", premade_deck[2]);
	static monstersDeck = new SavedDeck("gc-deck-monsters", premade_deck[4]);
	static scoiataelDeck = new SavedDeck("gc-deck-scoiatael", premade_deck[6]);
	static skelligesDeck = new SavedDeck("gc-deck-skellige", premade_deck[8]);
	static arasakaDeck = new SavedDeck("gc-deck-arasaka", cyberpunk_default_decks.arasaka);
	static militechDeck = new SavedDeck("gc-deck-militech", cyberpunk_default_decks.militech);
	static edgerunnersDeck = new SavedDeck("gc-deck-edgerunners", cyberpunk_default_decks.edgerunners);
	static afterlifeDeck = new SavedDeck("gc-deck-afterlife", cyberpunk_default_decks.afterlife);
	static nightcityDeck = new SavedDeck("gc-deck-nightcity", cyberpunk_default_decks.nightcity);
	static nomadsDeck = new SavedDeck("gc-deck-nomads", cyberpunk_default_decks.nomads);
	static ncCrewDeck = new SavedDeck("gc-deck-nc-crew-v3", nightcity_default_decks.nc_crew);
	static ncEdgerunnersDeck = new SavedDeck("gc-deck-nc-edgerunners-v2", nightcity_default_decks.nc_edgerunners);
	static ncCorpsDeck = new SavedDeck("gc-deck-nc-corps-v2", nightcity_default_decks.nc_corps);
	static ncGangsDeck = new SavedDeck("gc-deck-nc-gangs-v2", nightcity_default_decks.nc_gangs);
	static ncLegendsDeck = new SavedDeck("gc-deck-nc-legends-v2", nightcity_default_decks.nc_legends);
	static swRebelsDeck = new SavedDeck("gc-deck-sw-rebels-v1", starwars_default_decks.sw_rebels);
	static swEmpireDeck = new SavedDeck("gc-deck-sw-empire-v1", starwars_default_decks.sw_empire);
	static swClonesDeck = new SavedDeck("gc-deck-sw-clones-v1", starwars_default_decks.sw_clones);
	static swHuntersDeck = new SavedDeck("gc-deck-sw-hunters-v1", starwars_default_decks.sw_hunters);
	static swDroidsDeck = new SavedDeck("gc-deck-sw-droids-v1", starwars_default_decks.sw_droids);
	static brothelDeck = new SavedDeck("gc-deck-brothel-v1", nightcity_default_decks.brothel);
	static opponentDeckCustom = new SavedDeck("gc-deck-opponent-custom");
	
	static getFactionSettings(factionName)
	{
		switch(factionName) {
			case "realms":
				return Settings.realmsDeck;
			case "nilfgaard":
				return Settings.nilfgaardDeck;
			case "monsters":
				return Settings.monstersDeck;
			case "scoiatael":
				return Settings.scoiataelDeck;
			case "skellige":
				return Settings.skelligesDeck;
			case "arasaka":
				return Settings.arasakaDeck;
			case "militech":
				return Settings.militechDeck;
			case "edgerunners":
				return Settings.edgerunnersDeck;
			case "afterlife":
				return Settings.afterlifeDeck;
			case "nightcity":
				return Settings.nightcityDeck;
			case "nomads":
				return Settings.nomadsDeck;
			case "nc_crew":
				return Settings.ncCrewDeck;
			case "nc_edgerunners":
				return Settings.ncEdgerunnersDeck;
			case "nc_corps":
				return Settings.ncCorpsDeck;
			case "nc_gangs":
				return Settings.ncGangsDeck;
			case "nc_legends":
				return Settings.ncLegendsDeck;
			case "sw_rebels":
				return Settings.swRebelsDeck;
			case "sw_empire":
				return Settings.swEmpireDeck;
			case "sw_clones":
				return Settings.swClonesDeck;
			case "sw_hunters":
				return Settings.swHuntersDeck;
			case "sw_droids":
				return Settings.swDroidsDeck;
			case "brothel":
				return Settings.brothelDeck;
		}
		return null;
	}
}

class GameEvent
{
	constructor(id, signature)
	{
		this.id = id;
		this.signature = signature;
		if (!signature)
		{
			throw "Must pass in a signature as an array of param names";
		}
	}
	bind(listenter)
	{
		window.addEventListener(this.id, listenter);
	}
	unbind(listenter)
	{
		window.removeEventListener(this.id, listenter);
	}
	dispatch(...params)
	{
		const detail = {};
		for (let i = 0; i < params.length && i < this.signature.length; i++)
		{
			detail[this.signature[i]] = params[i];
		}
		window.dispatchEvent(new CustomEvent(this.id, {detail: detail}));
	}
}

class EventManager 
{
	static rowSelected;
	static previewCancelled;

	constructor()
	{
		EventManager.rowSelected = new GameEvent("row-selected", ['row', 'player'])
		EventManager.previewCancelled = new GameEvent("preview-cancelled", []);
		EventManager.gameOpened = new GameEvent("game-opened", []);
		EventManager.customizationOpened = new GameEvent('customize-opened', []);
		EventManager.roundPassed = new GameEvent('round-passed', ['player', 'round']);
		EventManager.roundStarted = new GameEvent('round-started', ['round', 'starting-player']);
		EventManager.roundEnded = new GameEvent('round-started', ['round', 'points-me', 'points-op']);
		EventManager.gameStateChanged = new GameEvent('game-state-changed', ['oldState', 'newState']);
	}
}

// Translates a card between two containers
function onlineRowFlightMargin(count) {
	return count < 10
		? "0.09cqw"
		: "calc((100% - (4.45cqw * " + count + ")) / (2*" + count + ") - (0.00275cqw * " + count + "))";
}

function clearOnlineRowFlightPreview(row, restore = true) {
	const preview = row && row._onlineRowFlightPreview;
	if (!preview) return;
	if (preview.placeholders) {
		preview.placeholders.forEach(slot => {
			if (slot && slot.parentElement) slot.parentElement.removeChild(slot);
		});
	}
	if (restore && preview.savedMargins) {
		preview.savedMargins.forEach((saved, card) => {
			if (!card || !card.elem) return;
			card.elem.style.marginLeft = saved.ml;
			card.elem.style.marginRight = saved.mr;
		});
	}
	if (row.elem && row.elem.classList)
		row.elem.classList.remove("online-row-preview");
	delete row._onlineRowFlightPreview;
}

function prepareOnlineRowFlightLayout(card, row) {
	if (!card || !card.elem || !row || !row.elem) return null;
	const board = document.querySelector("main");
	const boardWidth = board && board.getBoundingClientRect().width ||
		(document.getElementById("dimensions") && document.getElementById("dimensions").offsetWidth) ||
		window.innerWidth;
	const rowContainer = card.isSpecial() ? row.elem_special : row.elem;
	if (!rowContainer || !(boardWidth > 0)) return null;

	const containerRect = rowContainer.getBoundingClientRect();
	if (!(containerRect.width > 0) || !(containerRect.height > 0)) return null;

	// Match the battlefield's board-relative dimensions before measuring the
	// flight element. Hand cards normally use viewport-relative dimensions.
	const cardWidth = boardWidth * 0.0445;
	const cardHeight = cardWidth * 444 / 309;
	const style = card.elem.style;
	if (!card._onlineRowFlightStyles) {
		card._onlineRowFlightStyles = {
			width: style.width,
			height: style.height,
			flex: style.flex,
			minWidth: style.minWidth
		};
	}
	style.width = cardWidth + "px";
	style.height = cardHeight + "px";
	style.flex = "0 0 " + cardWidth + "px";
	style.minWidth = "0px";

	if (card.isSpecial()) {
		return {
			left: containerRect.left + (containerRect.width - cardWidth) / 2,
			top: containerRect.top + (containerRect.height - cardHeight) / 2,
			width: cardWidth,
			height: cardHeight
		};
	}

	// Keep an invisible slot in the battlefield for the incoming card. Without
	// it, the flight targets the future position while existing cards remain
	// centered as if the row still had its old card count.
	let preview = row._onlineRowFlightPreview;
	if (!preview) {
		preview = {
			cards: [],
			placeholders: new Map(),
			savedMargins: new Map()
		};
		row._onlineRowFlightPreview = preview;
	}
	if (!preview.cards.includes(card)) preview.cards.push(card);

	preview.placeholders.forEach(slot => {
		if (slot && slot.parentElement) slot.parentElement.removeChild(slot);
	});
	preview.placeholders.clear();

	const currentCards = (row.cards || []).filter(item => item && item.elem);
	const projectedCards = currentCards.slice();
	preview.cards.forEach(item => {
		if (item && item.elem && !projectedCards.includes(item))
			projectedCards.push(item);
	});
	projectedCards.sort((a, b) => Card.compare(a, b));

	currentCards.forEach(item => {
		if (!preview.savedMargins.has(item)) {
			preview.savedMargins.set(item, {
				ml: item.elem.style.marginLeft,
				mr: item.elem.style.marginRight
			});
		}
	});

	const oldRects = new Map(currentCards.map(item => [item, item.elem.getBoundingClientRect()]));
	const previewCards = new Set(preview.cards.filter(item => !currentCards.includes(item)));
	const nodes = [];
	projectedCards.forEach(item => {
		if (previewCards.has(item)) {
			const slot = document.createElement("div");
			slot.className = "card online-row-flight-slot";
			slot.style.position = "relative";
			slot.style.width = cardWidth + "px";
			slot.style.height = cardHeight + "px";
			slot.style.flex = "0 1 " + cardWidth + "px";
			slot.style.minWidth = boardWidth * 0.018 + "px";
			slot.style.aspectRatio = "309 / 444";
			slot.style.visibility = "hidden";
			slot.style.opacity = "0";
			slot.style.pointerEvents = "none";
			slot.style.marginLeft = "";
			slot.style.marginRight = "";
			preview.placeholders.set(item, slot);
			nodes.push(slot);
		} else {
			nodes.push(item.elem);
		}
	});
	if (row.elem.classList) row.elem.classList.add("online-row-preview");
	nodes.forEach(node => row.elem.appendChild(node));

	// Row.resize includes the pending slot and uses the same formula as the
	// committed row. The placeholder stays until snapshot reconciliation.
	if (typeof row.resize === "function") row.resize();
	void row.elem.offsetWidth;

	// FLIP existing cards into the newly reserved layout while the incoming
	// card flies toward its placeholder.
	currentCards.forEach(item => {
		const before = oldRects.get(item);
		const after = item.elem.getBoundingClientRect();
		if (!before || !after || typeof item.elem.animate !== "function") return;
		const dx = before.left - after.left;
		const dy = before.top - after.top;
		if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
		try {
			item.elem.animate([
				{ transform: "translate(" + dx + "px, " + dy + "px)" },
				{ transform: "translate(0, 0)" }
			], { duration: 280, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" });
		} catch (error) { /* layout remains correct without Web Animations */ }
	});

	const targetSlot = preview.placeholders.get(card);
	const targetRect = targetSlot ? targetSlot.getBoundingClientRect() : null;
	if (!targetRect || !(targetRect.width > 0)) return null;

	style.width = targetRect.width + "px";
	style.height = targetRect.height + "px";
	style.flex = "0 0 " + targetRect.width + "px";
	style.minWidth = "0px";
	return {
		left: targetRect.left,
		top: targetRect.top,
		width: targetRect.width,
		height: targetRect.height
	};
}

function restoreOnlineRowFlightStyles(card) {
	if (!card || !card.elem || !card._onlineRowFlightStyles) return;
	const style = card.elem.style;
	const saved = card._onlineRowFlightStyles;
	style.width = saved.width;
	style.height = saved.height;
	style.flex = saved.flex;
	style.minWidth = saved.minWidth;
	delete card._onlineRowFlightStyles;
}

async function translateTo(card, container_source, container_dest, hold){
	if (!container_dest || !container_source)
		return;
	if (container_dest === player_op.hand && container_source === player_op.deck)
		return;

	let elem = card.elem;
	let source = !container_source ? card.elem : getSourceElem(card, container_source, container_dest);
	if (!isInDocument(elem))
		source.appendChild(elem);

	let x, y;
	let rowFlight = null;
	if (container_dest instanceof Row) {
		rowFlight = prepareOnlineRowFlightLayout(card, container_dest);
	}
	if (rowFlight) {
		const currentRect = elem.getBoundingClientRect();
		x = rowFlight.left - currentRect.left;
		y = rowFlight.top - currentRect.top;
	} else {
		const dest = getDestinationElem(card, container_source, container_dest);
		x = trueOffsetLeft(dest) - trueOffsetLeft(elem) + dest.offsetWidth/2 - elem.offsetWidth;
		y = trueOffsetTop(dest) - trueOffsetTop(elem) + dest.offsetHeight/2 - elem.offsetHeight/2;
		if (container_dest instanceof Row && container_dest.cards.length !== 0 && !card.isSpecial()){
			x += (container_dest.getSortedIndex(card) === container_dest.cards.length) ? elem.offsetWidth/2 : -elem.offsetWidth/2;
		}
		// Online stand-ins for non-row destinations behave like AI cards (same hidden pile geometry).
		if (!(container_dest instanceof Row) &&
			(card.holder.controller instanceof ControllerAI || card.onlineStandIn))
			x += elem.offsetWidth/2;
		if (container_source instanceof Row && container_dest instanceof Grave && !card.isSpecial()) {
			let mid = trueOffset(container_source.elem, true) + container_source.elem.offsetWidth/2;
			x += trueOffset(elem, true) - mid;
		}
	}
	if (container_source instanceof Row && container_dest === player_me.hand)
		y *= 7/8;

	try {
		await translate(elem, x, y, hold);
	} finally {
		// A held online prediction retains the battlefield dimensions until its
		// authoritative snapshot commits or rejects the move. Normal local/host
		// moves restore the source dimensions before the engine inserts the card.
		if (!hold) restoreOnlineRowFlightStyles(card);
	}

	function isInDocument(elem){
		return elem.getBoundingClientRect().width !== 0;
	}
	function trueOffset(elem, left){
		let total = 0;
		let curr = elem;
		while (curr){
			total += (left ? curr.offsetLeft : curr.offsetTop);
			curr = curr.parentElement;
		}
		return total;
	}
	function trueOffsetLeft(elem) { return trueOffset(elem, true); }
	function trueOffsetTop(elem) { return trueOffset(elem, false); }

	function getSourceElem(card, source, dest){
		if (source instanceof HandAI)
			return source.hidden_elem;
		if (source instanceof Deck)
			return source.elem.children[source.elem.children.length-2];
		return source.elem;
	}

	function getDestinationElem(card, source, dest){
		if (dest instanceof HandAI)
			return dest.hidden_elem;
		if (card.isSpecial() && dest instanceof Row)
			return dest.elem_special;
		if (dest instanceof Row || dest instanceof Hand || dest instanceof Weather){
			if (dest.cards.length === 0)
				return dest.elem;
			let index = dest.getSortedIndex(card);
			let dcard = dest.cards[index === dest.cards.length ? index-1 : index];
			return dcard.elem;
		}
		return dest.elem;
	}
}

// Translates an element by x from the left and y from the top
async function translate(elem, x, y, hold){
	const dimensions = document.getElementById("dimensions");
	if (!elem || !dimensions || !(dimensions.offsetWidth > 0)) return;
	const vw100 = 100 / dimensions.offsetWidth;
	const targetTransform = "translate(" + (x * vw100) + "vw, " + (y * vw100) + "vw)";
	const margin = elem.style.marginLeft;
	const targetMarginRight = -elem.offsetWidth * vw100 + "vw";

	// Establish a clean source frame before starting the flight. Setting the
	// transition after the transform (as the old code did) made the browser
	// use the card's default 500ms transition on some frames.
	const fast = Boolean(typeof game !== "undefined" && game && game.onlineMatchContext);
	const flightMs = fast ? 250 : 499;
	elem.style.transition = "none";
	elem.style.transform = "";
	void elem.offsetWidth;

	// Transform and spacing changes now begin in the same rendered frame on
	// both host and guest. The guest follows the same 240ms online flight.
	elem.style.transition = fast
		? "margin-bottom .05s, margin-left .15s, margin-right .15s, transform " + ((flightMs - 10) / 1000) + "s ease"
		: "";
	elem.style.marginRight = targetMarginRight;
	elem.style.marginLeft = "";
	elem.style.transform = targetTransform;
	await sleep(flightMs);

	// Never animate the transform back to the source after the card has
	// reached its destination. The host reparents immediately; the guest keeps
	// the destination frame until its snapshot commits the same DOM move.
	elem.style.transition = "none";
	if (hold) {
		void elem.offsetWidth;
		return;
	}
	elem.style.transform = "";
	elem.style.position = "";
	elem.style.marginLeft = margin;
	elem.style.marginRight = margin;
	void elem.offsetWidth;
	elem.style.transition = "";
}

// Fades out an element until hidden over the duration
async function fadeOut(elem, duration) {
	await fade(false, elem, duration);
}

// Fades in an element until opaque over the duration
async function fadeIn(elem, duration){
	await fade(true, elem, duration);
}

// Fades an element over a duration 
async function fade(fadeIn, elem, dur){
	if (!elem)
		return;
	return new Promise(res => {
		const startingOpacity = toInteger(elem.style.opacity);
		const endOpacity = fadeIn ? 1 : 0;
		const startTime = Date.now();
		const endTime = startTime + dur;
		if (fadeIn)
			elem.classList.remove('hide');
		const timer = setInterval(() => {
			const currTime = Date.now();
			const op = clamp(startingOpacity, endOpacity, map(startTime, endTime, startingOpacity, endOpacity, currTime));
			elem.style.opacity = op;
			if (op === endOpacity)
			{
				clearInterval(timer);
				if (!fadeIn)
					elem.classList.add('hide');
				res();
			}
		}, DUR_FADE_STEP);
	});
}

//      Get Image paths   
// Appends a version to local images so cache-busting follows every asset.
function assetURL(path) {
	if (!path || !String(path).startsWith("img/")) return path;
	return path + (String(path).includes("?") ? "&" : "?") + "v=" + GC_ASSET_VERSION;
}
function iconURL(name, ext = "png"){
	return imgURL("icons/" + name, ext);
}
function largeURL(name, ext="jpg"){
	return imgURL("lg/" + name, ext) 
}
function smallURL(name, ext="jpg"){
	return imgURL("sm/" + name, ext);
}
function imgURL(path, ext) {
	return "url('" + assetURL("img/" + path + "." + ext) + "')";
}

// Cache artwork probes by resolved URL. Large duplicate card sets often reuse
// the same art, so one image request and one result can serve every card element.
const CARD_ARTWORK_PROBES = new Map();

function probeCardArtwork(artPath) {
	const cached = CARD_ARTWORK_PROBES.get(artPath);
	if (cached) return cached.promise;

	let resolveProbe;
	const promise = new Promise(resolve => { resolveProbe = resolve; });
	const entry = { status: "loading", promise: promise };
	CARD_ARTWORK_PROBES.set(artPath, entry);

	const image = new Image();
	const finish = loaded => {
		entry.status = loaded ? "loaded" : "failed";
		resolveProbe(loaded);
	};
	image.onload = () => finish(true);
	image.onerror = () => finish(false);
	image.src = artPath;
	if (image.complete) finish(image.naturalWidth > 0);
	return promise;
}

function setCardArtwork(elem, card, size = "large") {
	if (!elem || !card) return;
	// Invalidate an older asynchronous result when this element is reused.
	const token = String(Number(elem.dataset.artToken || 0) + 1);
	elem.dataset.artToken = token;
	if (card.artwork) {
		// Night City cards may need an explicit small derivative when the large
		// and small folders use different file-name casing on case-sensitive hosts.
		const smallArt = (card.filename && String(card.filename).includes("/"))
			? card.filename
			: card.artwork.replace("img/lg/", "img/sm/");
		const artPath = assetURL(size === "small" ? smallArt : card.artwork);
		elem.style.backgroundImage = `url("${artPath}")`;
		elem.classList.add("cyber-card-art");
		elem.classList.remove("no-art");
		elem.removeAttribute("data-title");

		probeCardArtwork(artPath).then(loaded => {
			if (loaded || elem.dataset.artToken !== token) return;
			elem.classList.remove("cyber-card-art");
			elem.style.removeProperty("background-image");
			elem.classList.add("no-art");
			elem.setAttribute("data-title", card.name);
		});
	} else if (card.filename) {
		elem.classList.remove("cyber-card-art");
		const faction = card.faction || card.deck;
		elem.style.backgroundImage = (size === "small" ? smallURL : largeURL)(faction + "_" + card.filename);
		elem.classList.remove("no-art");
		elem.removeAttribute("data-title");
	} else {
		elem.classList.remove("cyber-card-art");
		elem.style.removeProperty("background-image");
		elem.classList.add("no-art");
		elem.setAttribute("data-title", card.name);
	}
}

// get sound effect path
function audioURL(name, ext = "mp3") {
	if (typeof name === "string" || name instanceof String)
	{
		if (name.includes('.'))
		{
			return "sfx/" + name; 
		}
	}
	else if (name['name'])
	{
		if (name['ext'])
		{
			ext = name['ext'];
		}
		name = name['name'];
	}
	return "sfx/" + name + "." + ext;
}

// Get audio instance. The volume is set immediately so one-shot sounds obey
// the slider from their very first frame (previously they played at 100%).
function getAudio(name, ext = "mp3")
{
	const audio = new Audio(audioURL(name, ext));
	audio.volume = Settings.sfxVolume.get() / 100;
	return audio;
}
// Play sound effect
async function playAudio(name, ext = "mp3")
{
	return await asyncAudio(AudioManager.track(getAudio(name, ext)));
}

function asyncAudio(audio)
{
	if (!userInteracted || !audio)
		return
	AudioManager.track(audio);
	return new Promise(r => {
		audio.play();
		audio.onended = () => {
			AudioManager.active.delete(audio);
			r();
		};
	});
}

// Pauses execution until the passed number of milliseconds as expired
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Suspends execution until the predicate condition is met, checking every ms milliseconds
function sleepUntil(predicate, ms) {
	// A 0 ms interval pegs the CPU and can make the UI feel frozen.
	ms = ms || 30;
	return new Promise(resolve => {
		let timer = setInterval( function () {
			if (predicate()) {
				clearInterval(timer);
				resolve();
			}
		}, ms)
	});
}

/*----------------------------------------------------*/


