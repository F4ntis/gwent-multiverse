const eventManager = new EventManager(); 
let userInteracted = false;
var ui = new UI();
var board = new Board();
var weather = new Weather();
var game = new Game();
var player_me, player_op;

// ---- FIX 3c: online card cache + FLIP animations ----
// Cards arriving in a snapshot are keyed by their host uid. When a card
// reappears in a later snapshot we reuse its existing DOM element, so the
// browser can animate the position change with a FLIP transition instead of
// rebuilding the whole board and losing all visual continuity.
const ONLINE_CARD_CACHE = new Map();
const _restoreUsedUids = new Set();
let _oldRects = new Map();
// Snapshot restore can add several cards to one row. Defer animations until
// every container has its final contents and dimensions.
let _pendingOnlineCardAnimations = [];

function onlinePulseScore(elem) {
    if (!elem) return;
    elem.classList.remove("online-score-pop");
    void elem.offsetWidth;
    elem.classList.add("online-score-pop");
    setTimeout(() => elem.classList.remove("online-score-pop"), 420);
}

function onlineAnimateMove(elem, oldRect, uid) {
	// A predicted move is already visible on the guest. Suppress only the
	// matching card UID; broad pile-zone suppression also hid unrelated moves.
	if (window.GwentSkipFlipElem === elem) return;
	if (window.GwentSkipFlipUids instanceof Set && window.GwentSkipFlipUids.has(uid)) return;
	if (window.GwentSkipOpHandFlip && oldRect) {
		const hand = document.getElementById("hand-op");
		const hr = hand ? hand.getBoundingClientRect() : null;
		if (hr && oldRect.top < hr.bottom + 4 && oldRect.bottom > hr.top - 4 &&
			oldRect.left < hr.right + 4 && oldRect.right > hr.left - 4) return;
	}
	if (!oldRect || !elem || !elem.isConnected) return;
	const newRect = elem.getBoundingClientRect();
	const dx = oldRect.left - newRect.left;
	const dy = oldRect.top - newRect.top;
	if (dx === 0 && dy === 0) return;
	elem.style.transition = "none";
	elem.style.transform = "translate(" + dx + "px, " + dy + "px)";
	void elem.offsetWidth;
	requestAnimationFrame(() => {
		elem.style.transition = "";
		elem.classList.add("online-card-move");
		elem.style.transform = "";
		setTimeout(() => elem.classList.remove("online-card-move"), 400);
	});
}

function buildOnlineClassicDeck(selection) {
	const api = window.GwentOnlineClassic;
	if (!api || typeof api.buildDeck !== "function") {
		throw new Error("The Classic online deck validator is not loaded.");
	}
	return api.buildDeck(selection, card_dict, factions);
}

function onlineRestoreDeckFromSnapshot(options, userId) {
	const publicPlayer = (options.state.players || []).find(player => player && player.userId === userId);
	if (!publicPlayer || typeof publicPlayer.faction !== "string" || typeof publicPlayer.leader !== "string") {
		throw new Error("The saved match does not contain a deck for this player.");
	}
	const leaderIndex = card_dict.findIndex(card =>
		card.row === "leader" && card.deck === publicPlayer.faction && card.name === publicPlayer.leader);
	if (leaderIndex < 0) throw new Error("The saved match contains an unknown leader.");
	const names = [];
	const seatPrivate = onlineRestoreSeatPrivate(options.privateState, userId, options.room.userId);
	if (seatPrivate) {
		const handEntries = Array.isArray(seatPrivate.handCards) ? seatPrivate.handCards : seatPrivate.hand;
		const deckEntries = Array.isArray(seatPrivate.deckCards) ? seatPrivate.deckCards : seatPrivate.deckOrder;
		if (Array.isArray(handEntries))
			names.push(...handEntries.map(card => typeof card === "string" ? card : card && card.name).filter(Boolean));
		if (Array.isArray(deckEntries))
			names.push(...deckEntries.map(card => typeof card === "string" ? card : card && card.name).filter(Boolean));
	}
	(publicPlayer.graveyard || []).forEach(card => names.push(card.name));
	(options.state.rows || []).forEach(row => {
		if (row.special && row.special.ownerUserId === userId) names.push(row.special.name);
		(row.cards || []).forEach(card => {
			if (card.ownerUserId === userId) names.push(card.name);
		});
	});
	(options.state.weather || []).forEach(card => {
		if (card.ownerUserId === userId) names.push(card.name);
	});
	const counts = new Map();
	names.forEach(name => {
		let index = card_dict.findIndex(card => card.name === name && card.row !== "leader" &&
			(card.deck === publicPlayer.faction || ["neutral", "special", "weather"].includes(card.deck)));
		if (index < 0) index = card_dict.findIndex(card => card.name === name && card.row !== "leader");
		if (index < 0) throw new Error("The saved match contains an unknown card: " + name + ".");
		counts.set(index, (counts.get(index) || 0) + 1);
	});
	const cards = [];
	counts.forEach((count, index) => cards.push({ index: index, count: count }));
	if (!cards.length) throw new Error("The saved match does not contain a deck for this player.");
	return { faction: publicPlayer.faction, leader: card_dict[leaderIndex], cards: cards };
}

function onlineRestoreDeckForUser(options, userId) {
	try {
		if (options.state.mode === "draft") {
			const draftManager = window.GwentOnlineDraftManager;
			if (draftManager && typeof draftManager.deckForOnlineUser === "function") {
				return draftManager.deckForOnlineUser(userId);
			}
		} else {
			const selections = Array.isArray(options.selections) ? options.selections : [];
			const entry = selections.find(selection => selection && selection.userId === userId);
			const selection = entry && entry.selection ? entry.selection : entry;
			if (selection) return buildOnlineClassicDeck(selection);
		}
	} catch (error) {
		// A reload can lose the local draft object or a stale selection. The
		// committed public/private snapshot still has enough data to rebuild it.
	}
	return onlineRestoreDeckFromSnapshot(options, userId);
}

function onlineRestoreSeatPrivate(privateState, userId, localUserId) {
	if (!privateState) return null;
	if (privateState.seats && privateState.seats[userId]) return privateState.seats[userId];
	if (!privateState.seats && userId === localUserId) return privateState;
	return null;
}

// ---- FIX 3c: cache-aware card lookup ----
// Reuses the cached Card for the host's uid when possible so its DOM element
// survives between snapshots and can be animated via FLIP.
function onlineRestoreTakeCard(pool, serialized, fallbackFaction, ownerPlayer, playersByUserId) {
	// 1) Reuse cached card when the authoritative UID matches.
	if (serialized && serialized.uid !== undefined) {
		const cached = ONLINE_CARD_CACHE.get(serialized.uid);
		if (cached) {
			const faction = serialized.faction || fallbackFaction;
			let poolIndex = pool.findIndex(card =>
				card.name === serialized.name &&
				(!serialized.filename || card.filename === serialized.filename) &&
				(!faction || card.faction === faction)
			);
			if (poolIndex < 0) poolIndex = pool.findIndex(card =>
				card.name === serialized.name &&
				(!serialized.filename || card.filename === serialized.filename)
			);
			if (poolIndex >= 0) pool.splice(poolIndex, 1);
			if (typeof Card !== "undefined" && Number.isSafeInteger(serialized.uid))
				Card._uidCounter = Math.max(Number(Card._uidCounter) || 0, serialized.uid);
			if (serialized.ownerUserId && playersByUserId[serialized.ownerUserId])
				cached.owner = playersByUserId[serialized.ownerUserId];
			if (serialized.holderUserId && playersByUserId[serialized.holderUserId])
				cached.holder = playersByUserId[serialized.holderUserId];
			onlineRestoreCardState(cached, serialized, playersByUserId);
			return cached;
		}
	}

	// 2) Resolve a new local object by exact artwork first, then faction/owner.
	const preferredFaction = serialized.faction || fallbackFaction;
	const matches = pool.filter(card => card.name === serialized.name);
	let candidates = serialized.filename
		? matches.filter(card => card.filename === serialized.filename)
		: matches;
	let index = candidates.findIndex(card => !preferredFaction || card.faction === preferredFaction);
	if (index < 0 && candidates.length === 0) {
		candidates = matches;
		index = candidates.findIndex(card => !preferredFaction || card.faction === preferredFaction);
	}
	if (index < 0 && candidates.length === 1) index = 0;
	if (index < 0 && candidates.length > 1) {
		index = candidates.findIndex(card => card.owner === ownerPlayer || card.holder === ownerPlayer);
	}
	let card;
	if (index < 0) {
		// Fallback for summoned tokens (e.g. Take Control Token, Bovine Defense Force, Transformed Bear).
		const dictCard = (serialized.filename && card_dict.find(c =>
			c.name === serialized.name && c.row !== "leader" && c.filename === serialized.filename
		)) || card_dict.find(c => c.name === serialized.name && c.row !== "leader" &&
			(!preferredFaction || c.deck === preferredFaction)) ||
			card_dict.find(c => c.name === serialized.name && c.row !== "leader");
		if (!dictCard || !ownerPlayer) {
			throw new Error("The saved match contains an unknown card: " + serialized.name + ".");
		}
		card = new Card(dictCard, ownerPlayer);
	} else {
		const chosen = candidates[index];
		const poolIndex = pool.indexOf(chosen);
		card = pool.splice(poolIndex, 1)[0];
	}
	// 3) Adopt host uid + register in cache
	if (serialized && serialized.uid !== undefined) {
		card.uid = serialized.uid;
		if (typeof Card !== "undefined" && Number.isSafeInteger(serialized.uid))
			Card._uidCounter = Math.max(Number(Card._uidCounter) || 0, serialized.uid);
		ONLINE_CARD_CACHE.set(serialized.uid, card);
	}
	return card;
}

function onlineRestoreCardState(card, serialized, playersByUserId) {
	if (!card) return;
	// These fields are part of the authoritative card identity. Keeping the
	// same UID while restoring old artwork/row metadata can make the guest
	// display a different card than the host after control/swap effects.
	if (typeof serialized.filename === "string" && serialized.filename) card.filename = serialized.filename;
	if (typeof serialized.faction === "string" && serialized.faction) card.faction = serialized.faction;
	if (typeof serialized.row === "string" && serialized.row) card.row = serialized.row;
	if (typeof serialized.collection === "string") card.collection = serialized.collection;
	if (typeof serialized.artwork === "string") card.artwork = serialized.artwork;
	if (Number.isFinite(serialized.basePower)) card.basePower = serialized.basePower;
	if (Number.isFinite(serialized.damage)) card.damage = serialized.damage;
	if (Number.isFinite(serialized.dynamicBonus)) card.dynamicBonus = serialized.dynamicBonus;
	if (serialized.ownerUserId && playersByUserId[serialized.ownerUserId])
		card.owner = playersByUserId[serialized.ownerUserId];
	if (serialized.holderUserId && playersByUserId[serialized.holderUserId])
		card.holder = playersByUserId[serialized.holderUserId];

	// setPower() also updates the visible number. Do not assign card.power first:
	// setPower compares against the previous value and would skip the DOM update.
	if (Number.isFinite(serialized.power) && typeof card.setPower === "function") {
		card.setPower(serialized.power);
	} else if (Number.isFinite(serialized.power)) {
		card.power = serialized.power;
	}
}

// ---- FIX 3c: FLIP + enter animation when adding a card ----
function onlineRestoreResetRowCardLayout(card) {
	if (!card || !card.elem) return;
	if (typeof restoreOnlineRowFlightStyles === "function")
		restoreOnlineRowFlightStyles(card);
	const style = card.elem.style;
	// The flight transform is already at its destination. Disable transitions
	// before clearing it so it cannot animate back toward the source after the
	// snapshot reparents the element into its final row.
	style.transition = "none";
	style.position = "relative";
	style.left = "";
	style.right = "";
	style.top = "";
	style.bottom = "";
	style.transform = "";
	style.marginLeft = "";
	style.marginRight = "";
	style.marginTop = "";
	style.marginBottom = "";
	style.width = "";
	style.height = "";
	style.flex = "";
	style.minWidth = "";
	style.visibility = "";
	void card.elem.offsetWidth;
	style.transition = "";
	delete card._onlineMoveFlight;
}

function onlineQueueRestoredCardAnimation(card, oldRect) {
	if (!card || !card.elem) return;
	_pendingOnlineCardAnimations.push({
		elem: card.elem,
		uid: card.uid,
		oldRect: oldRect || null,
		enter: !oldRect && !(window.GwentSkipFlipUids instanceof Set &&
			window.GwentSkipFlipUids.has(card.uid))
	});
}

function onlineFlushRestoredCardAnimations() {
	const pending = _pendingOnlineCardAnimations;
	_pendingOnlineCardAnimations = [];
	pending.forEach(item => {
		const elem = item.elem;
		if (!elem || !elem.isConnected) return;
		if (item.oldRect) {
			onlineAnimateMove(elem, item.oldRect, item.uid);
		} else if (item.enter) {
			elem.classList.remove("online-card-enter");
			void elem.offsetWidth;
			elem.classList.add("online-card-enter");
			setTimeout(() => elem.classList.remove("online-card-enter"), 320);
		}
	});
}

function onlineGuestCardCanBeInspected(container) {
	return container instanceof Row || container === weather ||
		container === player_me.hand || container === player_me.grave ||
		container === player_op.grave;
}
function onlineGuestSetInspectableCard(container, card) {
	if (!card || !card.elem) return;
	card.elem.classList.toggle("online-guest-inspectable", onlineGuestCardCanBeInspected(container));
}
function onlineGuestMarkLeaderCardsInspectable() {
	[player_me, player_op].forEach(player => {
		if (player && player.leader && player.leader.elem)
			player.leader.elem.classList.add("online-guest-inspectable");
	});
}
function onlineRestoreAddCard(container, card, index) {
	if (!card) return;
	if (card.uid !== undefined) _restoreUsedUids.add(card.uid);
	const oldRect = _oldRects.get(card.uid) || null;
	if (container instanceof Row || card._onlineMoveFlight || card._onlineRowFlightStyles)
		onlineRestoreResetRowCardLayout(card);
	CardContainer.prototype.addCard.call(container, card, index);
	if (typeof container.resize === "function") container.resize();
	onlineGuestSetInspectableCard(container, card);
	// Measure destinations only after every card in this snapshot is placed.
	onlineQueueRestoredCardAnimation(card, oldRect);
}



function onlineGuestGetContainers() {
	return [
		player_me.hand, player_me.grave, player_me.deck,
		player_op.hand, player_op.grave, player_op.deck,
		weather, ...board.row
	];
}
function onlineGuestFindCardLocation(card, containers) {
	for (const row of board.row) {
		// A stale row.special reference is not proof that the card's DOM node
		// is still in that special slot. Only trust the slot when the element
		// actually belongs to its row-special container.
		if (row.special === card && card.elem &&
			card.elem.parentElement === row.elem_special) return { row: row, special: true };
	}
	for (const container of containers) {
		const index = container.cards.indexOf(card);
		if (index >= 0) return { container: container, index: index };
	}
	return null;
}
function onlineGuestDetachCard(card, containers) {
	const location = onlineGuestFindCardLocation(card, containers);
	if (!location) return;
	if (card.elem) card.elem.classList.remove("online-guest-inspectable");
	if (location.special) {
		location.row.special = null;
		if (card.elem && card.elem.parentElement === location.row.elem_special)
			location.row.elem_special.removeChild(card.elem);
		return;
	}
	CardContainer.prototype.removeCard.call(location.container, card);
}
function onlineGuestPlaceCard(container, card, index, containers) {
	const current = onlineGuestFindCardLocation(card, containers);
	if (current && current.container === container && current.index === index) {
		onlineGuestSetInspectableCard(container, card);
		return;
	}
	if (current) onlineGuestDetachCard(card, containers);
	if (container instanceof Grave && typeof container.setCardOffset === "function")
		container.setCardOffset(card, index);
	if (container === player_me.hand) card.elem.classList.remove("noclick");
	else card.elem.classList.add("noclick");
	onlineRestoreAddCard(container, card, index);
}
function onlineGuestResolveCard(serialized, fallbackFaction, ownerPlayer, available, used, playersByUserId) {
	if (typeof serialized === "string") serialized = { name: serialized };
	if (!serialized || !serialized.name) return null;
	let card = serialized.uid !== undefined ? ONLINE_CARD_CACHE.get(serialized.uid) : null;
	if (!card || !available.has(card) || used.has(card)) {
		const matches = Array.from(available).filter(candidate =>
			!used.has(candidate) && candidate.name === serialized.name
		);
		const filenameMatches = serialized.filename
			? matches.filter(candidate => candidate.filename === serialized.filename)
			: matches;
		const candidates = filenameMatches.length ? filenameMatches : matches;
		const faction = serialized.faction || fallbackFaction;
		card = candidates.find(candidate =>
			faction && candidate.faction === faction &&
			(candidate.owner === ownerPlayer || candidate.holder === ownerPlayer)
		) || candidates.find(candidate =>
			ownerPlayer && (candidate.owner === ownerPlayer || candidate.holder === ownerPlayer)
		) || candidates.find(candidate => faction && candidate.faction === faction) ||
			(candidates.length === 1 ? candidates[0] : null);
	}
	if (!card) {
		const faction = serialized.faction || fallbackFaction;
		const data = (serialized.filename && card_dict.find(candidate =>
			candidate.name === serialized.name && candidate.row !== "leader" &&
			candidate.filename === serialized.filename
		)) || card_dict.find(candidate =>
			candidate.name === serialized.name && candidate.row !== "leader" &&
			(!faction || candidate.deck === faction || ["neutral", "special", "weather"].includes(candidate.deck))
		) || card_dict.find(candidate => candidate.name === serialized.name && candidate.row !== "leader");
		if (!data) throw new Error("The saved match contains an unknown card: " + serialized.name + ".");
		card = new Card(data, ownerPlayer);
	}
	available.delete(card);
	used.add(card);
	if (serialized.uid !== undefined) {
		card.uid = serialized.uid;
		if (typeof Card !== "undefined" && Number.isSafeInteger(serialized.uid))
			Card._uidCounter = Math.max(Number(Card._uidCounter) || 0, serialized.uid);
		ONLINE_CARD_CACHE.set(serialized.uid, card);
		_restoreUsedUids.add(serialized.uid);
	} else if (card.uid !== undefined) {
		_restoreUsedUids.add(card.uid);
	}
	onlineRestoreCardState(card, serialized, playersByUserId);
	if (!serialized.ownerUserId && ownerPlayer) card.owner = ownerPlayer;
	if (!serialized.holderUserId && ownerPlayer) card.holder = ownerPlayer;
	return card;
}
function onlineGuestResolvePrivateCard(entry, ownerPlayer, preferredContainer, available, used, playersByUserId) {
	if (entry && typeof entry === "object")
		return onlineGuestResolveCard(entry, ownerPlayer.deck.faction, ownerPlayer, available, used, playersByUserId);
	if (typeof entry !== "string" || !entry) return null;
	let card = preferredContainer && preferredContainer.cards.find(candidate =>
		candidate && candidate.name === entry && available.has(candidate) && !used.has(candidate)
	);
	if (!card) {
		const candidates = Array.from(available).filter(candidate =>
			!used.has(candidate) && candidate.name === entry
		);
		card = candidates.find(candidate =>
			candidate.owner === ownerPlayer || candidate.holder === ownerPlayer
		) || candidates.find(candidate => candidate.faction === ownerPlayer.deck.faction) ||
			candidates[0] || null;
	}
	if (!card) {
		const faction = ownerPlayer.deck.faction;
		const data = card_dict.find(candidate =>
			candidate.name === entry && candidate.row !== "leader" &&
			(candidate.deck === faction || ["neutral", "special", "weather"].includes(candidate.deck))
		) || card_dict.find(candidate => candidate.name === entry && candidate.row !== "leader");
		if (!data) throw new Error("The saved match contains an unknown card: " + entry + ".");
		card = new Card(data, ownerPlayer);
	}
	available.delete(card);
	used.add(card);
	card.owner = ownerPlayer;
	card.holder = ownerPlayer;
	if (card.uid !== undefined) _restoreUsedUids.add(card.uid);
	return card;
}
function onlineGuestTakeUnassignedCard(available, used, ownerPlayer) {
	const candidates = Array.from(available).filter(card => !used.has(card));
	const card = candidates.find(candidate =>
		candidate.owner === ownerPlayer || candidate.holder === ownerPlayer
	) || candidates.find(candidate => candidate.faction === ownerPlayer.deck.faction) || candidates[0] || null;
	if (card) {
		available.delete(card);
		used.add(card);
		card.owner = ownerPlayer;
		card.holder = ownerPlayer;
		if (card.uid !== undefined) _restoreUsedUids.add(card.uid);
	}
	return card;
}
function onlineGuestHasPendingRowFlight(row) {
	const sync = window.GwentOnlineMatch;
	return Boolean(sync && typeof sync.hasPendingMoveFlightForRow === "function" &&
		sync.hasPendingMoveFlightForRow(row));
}

function onlineGuestNormalizeRowLayout(container) {
	if (!(container instanceof Row) || !container.elem ||
		onlineGuestHasPendingRowFlight(container)) return;
	if (typeof clearOnlineRowFlightPreview === "function")
		clearOnlineRowFlightPreview(container, false);
	// The model array is authoritative. A previous optimistic flight or an
	// interrupted restore can leave a stale card node in the row DOM even when
	// it is no longer present in container.cards. Rebuild the direct children
	// in the exact model order before measuring the row.
	const elem = container.elem;
	const expected = [];
	const seen = new Set();
	container.cards.forEach(card => {
		if (!card || !card.elem || seen.has(card.elem)) return;
		seen.add(card.elem);
		expected.push(card.elem);
	});
	expected.forEach((cardElem, index) => {
		const current = elem.children[index] || null;
		if (current !== cardElem) elem.insertBefore(cardElem, current);
	});
	while (elem.children.length > expected.length)
		elem.removeChild(elem.children[expected.length]);

	// Reassert horizontal layout and clear transient styles left by an
	// optimistic move, a graveyard stack, or an earlier row layout.
	elem.style.display = "flex";
	elem.style.flexDirection = "row";
	elem.style.flexWrap = "nowrap";
	elem.style.alignItems = "center";
	elem.style.justifyContent = "center";
	expected.forEach(cardElem => {
		const style = cardElem.style;
		style.position = "relative";
		style.left = "";
		style.right = "";
		style.top = "";
		style.bottom = "";
		style.transform = "";
		style.transition = "";
		style.marginLeft = "";
		style.marginRight = "";
		style.marginTop = "";
		style.marginBottom = "";
		style.width = "";
		style.height = "";
		style.flex = "";
		style.order = "";
		style.visibility = "";
	});
	// Recalculate spacing only after the row contains exactly the expected
	// cards, so the guest cannot retain gaps from a stale/duplicate DOM node.
	container.resize();
}

function onlineGuestReconcileContainer(container, desired, containers) {
	if (container instanceof Row && onlineGuestHasPendingRowFlight(container)) return;
	if (container instanceof Row && typeof clearOnlineRowFlightPreview === "function")
		clearOnlineRowFlightPreview(container, false);
	const wanted = new Set(desired);
	container.cards.slice().forEach(card => {
		if (!wanted.has(card)) onlineGuestDetachCard(card, containers);
	});
	desired.forEach((card, index) => {
		if (card) onlineGuestPlaceCard(container, card, index, containers);
	});
	if (container instanceof Grave && typeof container.setCardOffset === "function")
		container.cards.forEach((card, index) => container.setCardOffset(card, index));
	if (container instanceof Row) onlineGuestNormalizeRowLayout(container);
}
function onlineGuestNormalizeSpecialLayout(row) {
	if (!row || !row.elem_special) return;
	const elem = row.elem_special;
	const expected = row.special && row.special.elem ? row.special.elem : null;

	// row.special is the source of truth, just like Row.cards. Preserve exactly
	// one direct child in the special slot and move it back if an optimistic
	// animation or an earlier snapshot left it in another container.
	Array.from(elem.children).forEach(child => {
		if (child !== expected) elem.removeChild(child);
	});
	if (expected && (expected.parentElement !== elem || elem.children[0] !== expected))
		elem.appendChild(expected);

	elem.style.display = "flex";
	elem.style.flexDirection = "row";
	elem.style.flexWrap = "nowrap";
	elem.style.alignItems = "center";
	elem.style.justifyContent = "center";

	if (row.special) {
		// A special card can stay in the same model slot across many snapshots.
		// Reset it every time: the old early-return path preserved flight/stack
		// styles from the previous container.
		onlineRestoreResetRowCardLayout(row.special);
		row.special.elem.classList.add("noclick");
	}
}

function onlineGuestReconcileSpecial(row, desired, containers) {
	if (row.special !== desired) {
		if (row.special) onlineGuestDetachCard(row.special, containers);
		if (desired) {
			const oldRect = _oldRects.get(desired.uid) || null;
			onlineGuestDetachCard(desired, containers);
			onlineRestoreResetRowCardLayout(desired);
			row.special = desired;
			row.elem_special.appendChild(desired.elem);
			onlineQueueRestoredCardAnimation(desired, oldRect);
		}
	}
	if (desired) onlineGuestSetInspectableCard(row, desired);
	onlineGuestNormalizeSpecialLayout(row);
}
function onlineGuestCaptureCardPositions(containers) {
	_oldRects = new Map();
	containers.forEach(container => {
		if (!container || !container.cards) return;
		container.cards.forEach((card, index) => {
			// A move_hint already carried this exact UID to its destination.
			// Capturing its hidden source-hand rectangle would replay the same
			// flight a second time during snapshot reconciliation.
			if (window.GwentSkipFlipUids instanceof Set &&
				window.GwentSkipFlipUids.has(card.uid)) return;
			if (card.elem && card.elem.parentElement) {
				_oldRects.set(card.uid, card.elem.getBoundingClientRect());
				return;
			}
			if (container instanceof Deck && container.elem && container.elem.children[index])
				_oldRects.set(card.uid, container.elem.children[index].getBoundingClientRect());
		});
	});
	board.row.forEach(row => {
		if (row.special && row.special.elem && row.special.elem.parentElement &&
			!(window.GwentSkipFlipUids instanceof Set && window.GwentSkipFlipUids.has(row.special.uid)))
			_oldRects.set(row.special.uid, row.special.elem.getBoundingClientRect());
	});
}
function onlineGuestRestoreWeather(state) {
	Object.keys(weather.types).forEach(type => { weather.types[type].count = 0; });
	if (typeof ncWeatherEffectCounts !== "undefined")
		Object.keys(ncWeatherEffectCounts).forEach(key => delete ncWeatherEffectCounts[key]);

	weather.cards.forEach(card => {
		const isStarWars = (typeof swIsSW === "function" && swIsSW(card)) ||
			(typeof swModeActive === "function" && swModeActive(card));
		const abilities = isStarWars && typeof swWeatherAbilities === "function"
			? swWeatherAbilities(card)
			: typeof ncWeatherAbilities === "function" ? ncWeatherAbilities(card) : card.abilities;
		abilities.forEach(ability => {
			const type = weather.types[ability];
			if (type) type.count++;
		});
	});

	if (typeof ncSpecialCards !== "undefined" && typeof ncRowMap !== "undefined" &&
		typeof ncWeatherEffectCounts !== "undefined") {
		weather.cards.forEach(card => {
			const definition = ncSpecialCards[card.name];
			if (!definition || !definition.row) {
				delete card.ncEffectRow;
				return;
			}
			const rowName = ncRowMap[definition.row] || definition.row;
			card.ncEffectRow = rowName;
			ncWeatherEffectCounts[rowName] = (ncWeatherEffectCounts[rowName] || 0) + 1;
		});
	}

	// Re-apply only the active overlays. Do not hide/fade every row first:
	// snapshots arrive after card moves, and resetting opacity caused visible flicker.
	board.row.forEach((row, index) => {
		const stateRow = state.rows && state.rows[index];
		const stateWeather = Boolean(stateRow && stateRow.effects && stateRow.effects.weather);
		const ncWeather = typeof ncWeatherEffectCounts !== "undefined" &&
			(ncWeatherEffectCounts[row.type] || 0) > 0;
		let activeType = null;
		Object.keys(weather.types).forEach(typeName => {
			const type = weather.types[typeName];
			if (type.count && type.rows.includes(row)) activeType = typeName;
		});
		row.effects.weather = stateWeather || ncWeather || Boolean(activeType);
		const overlay = row.elem_parent?.getElementsByClassName("row-weather")[0];
		if (!overlay) return;
		if (activeType) {
			overlay.classList.remove("frost", "fog", "rain");
			overlay.classList.add(activeType);
			overlay.classList.remove("hide");
			overlay.style.opacity = "1";
		} else if (!row.effects.weather) {
			overlay.classList.remove("frost", "fog", "rain");
			overlay.classList.add("hide");
			overlay.style.opacity = "0";
		} else {
			// A Night City row-specific condition has no classic weather icon,
			// but must still remain active for score calculation.
			overlay.classList.remove("frost", "fog", "rain");
			overlay.classList.remove("hide");
			overlay.style.opacity = "1";
		}
	});

}

function onlineGuestCanReconcileSnapshot(room, state, hostDeck, guestDeck) {
	const context = game && game.onlineMatchContext;
	return Boolean(
		context && context.seatUsers && state.seatUsers && room.userId &&
		context.seatUsers.me === state.seatUsers.me &&
		context.seatUsers.op === state.seatUsers.op &&
		room.userId === state.seatUsers.me && player_me && player_op &&
		!(state.redraw && state.redraw.userId === room.userId) &&
		player_me.deck.faction === hostDeck.faction &&
		player_op.deck.faction === guestDeck.faction &&
		Array.isArray(state.rows) && state.rows.length === board.row.length
	);
}
function onlineGuestReconcileSnapshot(options, context) {
	_pendingOnlineCardAnimations = [];
	onlineGuestMarkLeaderCardsInspectable();
	const previousRowTotals = board.row.map(row => row.total || 0);
	const previousPlayerTotals = [Number(player_me.total) || 0, Number(player_op.total) || 0];
	const room = context.room;
	const state = context.state;
	const localUserId = context.hostUserId;
	const opponentUserId = context.guestUserId;
	const playersByUserId = { [localUserId]: player_me, [opponentUserId]: player_op };
	const publicByUserId = {};
	(state.players || []).forEach(publicPlayer => {
		if (publicPlayer && publicPlayer.userId) publicByUserId[publicPlayer.userId] = publicPlayer;
	});
	_restoreUsedUids.clear();
	const containers = onlineGuestGetContainers();
	onlineGuestCaptureCardPositions(containers);
	// Save visual positions first for FLIP, then remove stale flight/stacking
	// styles from cards that are already in rows. This also covers cards which
	// remain at the same logical index and therefore skip reinsertion.
	board.row.forEach(row => row.cards.forEach(onlineRestoreResetRowCardLayout));
	const allCards = new Set();
	containers.forEach(container => (container.cards || []).forEach(card => allCards.add(card)));
	board.row.forEach(row => { if (row.special) allCards.add(row.special); });
	ONLINE_CARD_CACHE.forEach(card => allCards.add(card));
	const available = new Set(allCards);
	const used = new Set();

	const desiredRows = board.row.map((row, index) => {
		const sideUserId = index < 3 ? opponentUserId : localUserId;
		const rowState = (state.rows || []).find(candidate =>
			candidate && candidate.sideUserId === sideUserId && candidate.rowType === row.type
		) || (state.rows && state.rows[index]) || null;
		const cards = (rowState && Array.isArray(rowState.cards) ? rowState.cards : []).map(serialized => {
			const ownerId = serialized.ownerUserId || rowState.sideUserId || localUserId;
			const owner = playersByUserId[ownerId] || player_me;
			return onlineGuestResolveCard(serialized, owner.deck.faction, owner, available, used, playersByUserId);
		}).filter(Boolean);
		let special = null;
		if (rowState && rowState.special) {
			const ownerId = rowState.special.ownerUserId || rowState.sideUserId || localUserId;
			const owner = playersByUserId[ownerId] || player_me;
			special = onlineGuestResolveCard(rowState.special, owner.deck.faction, owner, available, used, playersByUserId);
		}
		return { row: row, state: rowState || {}, cards: cards, special: special };
	});
	const desiredWeather = (state.weather || []).map(serialized => {
		const owner = playersByUserId[serialized.ownerUserId] || player_me;
		return onlineGuestResolveCard(serialized, owner.deck.faction, owner, available, used, playersByUserId);
	}).filter(Boolean);

	const desiredPlayers = [];
	[player_me, player_op].forEach(player => {
		const userId = player === player_me ? localUserId : opponentUserId;
		const publicPlayer = publicByUserId[userId] || {};
		const privatePlayer = onlineRestoreSeatPrivate(options.privateState, userId, room.userId);
		const grave = (publicPlayer.graveyard || []).map(serialized =>
			onlineGuestResolveCard(serialized, player.deck.faction, player, available, used, playersByUserId)
		).filter(Boolean);
		const handEntries = privatePlayer && Array.isArray(privatePlayer.handCards)
			? privatePlayer.handCards
			: privatePlayer && Array.isArray(privatePlayer.hand) ? privatePlayer.hand : [];
		const deckEntries = privatePlayer && Array.isArray(privatePlayer.deckCards)
			? privatePlayer.deckCards
			: privatePlayer && Array.isArray(privatePlayer.deckOrder) ? privatePlayer.deckOrder : [];
		const hand = handEntries.map(entry =>
			onlineGuestResolvePrivateCard(entry, player, player.hand, available, used, playersByUserId)
		).filter(Boolean);
		const deck = deckEntries.map(entry =>
			onlineGuestResolvePrivateCard(entry, player, player.deck, available, used, playersByUserId)
		).filter(Boolean);
		const handCount = Number.isInteger(publicPlayer.handCount) ? publicPlayer.handCount : hand.length;
		const deckCount = Number.isInteger(publicPlayer.deckCount) ? publicPlayer.deckCount : deck.length;
		while (hand.length < handCount) {
			const card = onlineGuestTakeUnassignedCard(available, used, player);
			if (!card) break;
			hand.push(card);
		}
		while (deck.length < deckCount) {
			const card = onlineGuestTakeUnassignedCard(available, used, player);
			if (!card) break;
			deck.push(card);
		}
		desiredPlayers.push({ player: player, publicPlayer: publicPlayer, grave: grave, hand: hand, deck: deck });
	});

	desiredRows.forEach(entry => onlineGuestReconcileContainer(entry.row, entry.cards, containers));
	onlineGuestReconcileContainer(weather, desiredWeather, containers);
	desiredRows.forEach(entry => onlineGuestReconcileSpecial(entry.row, entry.special, containers));
	desiredPlayers.forEach(entry => {
		onlineGuestReconcileContainer(entry.player.grave, entry.grave, containers);
		onlineGuestReconcileContainer(entry.player.hand, entry.hand, containers);
		onlineGuestReconcileContainer(entry.player.deck, entry.deck, containers);
	});

	desiredRows.forEach(entry => {
		const effects = entry.state.effects || {};
		entry.row.effects = {
			weather: Boolean(effects.weather),
			halfWeather: Boolean(effects.halfWeather),
			bond: effects.bond ? Object.assign({}, effects.bond) : {},
			morale: Number.isFinite(effects.morale) ? effects.morale : 0,
			horn: Number.isFinite(effects.horn) ? effects.horn : 0,
			mardroeme: Number.isFinite(effects.mardroeme) ? effects.mardroeme : 0
		};
		entry.row.total = 0;
	});
	desiredPlayers.forEach(entry => {
		const player = entry.player;
		const publicPlayer = entry.publicPlayer;
		player.health = Number.isFinite(publicPlayer.health) ? publicPlayer.health : 2;
		player.setPassed(Boolean(publicPlayer.passed));
		if (typeof publicPlayer.leaderAvailable === "boolean" &&
			publicPlayer.leaderAvailable !== player.leaderAvailable) {
			if (publicPlayer.leaderAvailable) player.enableLeader();
			else player.disableLeader();
		}
		player.total = 0;
		for (let gem = 1; gem <= 2; ++gem)
			document.getElementById("gem" + gem + "-" + player.tag).classList.toggle("gem-on", gem <= player.health);
	});

	onlineGuestRestoreWeather(state);
	board.row.forEach(row => row.updateScore());
	desiredPlayers.forEach(entry => {
		const publicTotal = Number.isFinite(entry.publicPlayer.total) ? entry.publicPlayer.total : entry.player.total;
		entry.player.total = publicTotal;
		const score = document.getElementById("score-total-" + entry.player.tag);
		if (score && score.children[0]) score.children[0].textContent = String(publicTotal);
	});
	board.row.forEach((row, index) => {
		if (row.total !== previousRowTotals[index])
			onlinePulseScore(row.elem_parent?.getElementsByClassName("row-score")[0]);
	});
	[player_me, player_op].forEach((player, index) => {
		if (player.total !== previousPlayerTotals[index])
			onlinePulseScore(document.getElementById("score-total-" + player.tag)?.children[0]);
	});
	board.updateLeader();

	game.roundHistory = Array.isArray(options.privateState.roundHistory)
		? options.privateState.roundHistory.map(round => ({
			winner: round.winnerUserId ? playersByUserId[round.winnerUserId] || null : null,
			score_me: Number.isFinite(round.scoreMe) ? round.scoreMe : 0,
			score_op: Number.isFinite(round.scoreOp) ? round.scoreOp : 0
		}))
		: [];
	game.lastRoundWinner = game.roundHistory.length ? game.roundHistory[game.roundHistory.length - 1].winner : null;
	game.roundCount = Number.isSafeInteger(state.round) ? state.round : 1;
	game.firstPlayer = playersByUserId[state.firstPlayerUserId] || null;
	game.currPlayer = playersByUserId[state.currentTurnUserId] || null;
	if (state.redraw && typeof state.redraw === "object") game.onlineRedraw = Object.assign({}, state.redraw);
	else delete game.onlineRedraw;
	if (state.choice && typeof state.choice === "object") game.onlineChoice = Object.assign({}, state.choice);
	else delete game.onlineChoice;
	const randomState = Number.isInteger(options.privateState.randomState)
		? options.privateState.randomState : state.randomState;
	if (Number.isInteger(randomState)) game.restoreRandomState(randomState);
	else game.randomGenerator = null;

	game.onlineMatchStarted = true;
	game.updateTurnStatus();
	ui.enablePlayer(game.currPlayer === player_me);
	const pass = document.getElementById("pass-button");
	if (pass) pass.classList.toggle("noclick", game.currPlayer !== player_me);
	["me", "op"].forEach(tag => {
		const player = tag === "me" ? player_me : player_op;
		document.getElementById("stats-" + tag)?.classList.toggle("current-turn", player === game.currPlayer);
	});

	ONLINE_CARD_CACHE.forEach((card, uid) => {
		if (_restoreUsedUids.has(uid)) return;
		const location = onlineGuestFindCardLocation(card, containers);
		if (location) onlineGuestDetachCard(card, containers);
		ONLINE_CARD_CACHE.delete(uid);
	});
	// All destination rows and containers are final; now calculate FLIP targets.
	onlineFlushRestoredCardAnimations();
	_oldRects.clear();
}

window.GwentRestoreOnlineMatch = async function (options) {
	if (!options || !options.room || !options.sync || !options.state || !options.privateState) {
		throw new Error("The online match cannot be restored.");
	}
	_pendingOnlineCardAnimations = [];
	const room = options.room;
	const state = options.state;
	if (state.mode !== "classic" && state.mode !== "draft") {
		throw new Error("The saved match has an unsupported mode.");
	}
	const hostUserId = state.seatUsers && state.seatUsers.me
		? state.seatUsers.me
		: room.hostUserId;
	const guestUserId = state.seatUsers && state.seatUsers.op
		? state.seatUsers.op
		: room.guestUserId;
	if (!hostUserId || !guestUserId || !room.userId ||
		![hostUserId, guestUserId].includes(room.userId)) {
		throw new Error("You are not a participant in this match.");
	}
	document.body.classList.toggle("online-guest-board", room.userId === guestUserId);
	const seatUsers = { me: hostUserId, op: guestUserId };
	const hostDeck = onlineRestoreDeckForUser(options, hostUserId);
	const guestDeck = onlineRestoreDeckForUser(options, guestUserId);

	if (onlineGuestCanReconcileSnapshot(room, state, hostDeck, guestDeck)) {
		try {
			onlineGuestReconcileSnapshot(options, {
				room: room,
				state: state,
				hostUserId: hostUserId,
				guestUserId: guestUserId
			});
			return;
		} catch (error) {
			// If an unusual token/card cannot be reconciled, recover from the
			// authoritative snapshot instead of leaving the guest half-updated.
			console.warn("Incremental guest restore failed; using full snapshot restore.", error);
		}
	}


	// ---- FIX 3c: snapshot old positions + reset per-restore tracking ----
	_restoreUsedUids.clear();
	_oldRects = new Map();
	ONLINE_CARD_CACHE.forEach((card, uid) => {
		if (window.GwentSkipFlipUids instanceof Set && window.GwentSkipFlipUids.has(uid))
			return;
		if (card.elem && card.elem.parentElement) {
			_oldRects.set(uid, card.elem.getBoundingClientRect());
		}
	});

	// Invalidate any game loop still running from before the reload without
	// clearing the online match context that has not been rebuilt yet.
	game.runId = (game.runId || 0) + 1;
	game.endingTurn = false;
	game.pendingEndTurn = false;
	game.placedEffectsActive = false;
	game.roundDamage = 0;
	const redrawOpen = typeof document !== "undefined" &&
		document.getElementById("initial-redraw") &&
		!document.getElementById("initial-redraw").classList.contains("hide");
	const previousRowTotals = board.row.map(row => row.total || 0);
	const previousPlayerTotals = [
		typeof player_me !== "undefined" && player_me ? (Number(player_me.total) || 0) : 0,
		typeof player_op !== "undefined" && player_op ? (Number(player_op.total) || 0) : 0
	];
	const previousWeatherRows = board.row.map(row => Boolean(row.effects && row.effects.weather));
	if (typeof ui !== "undefined" && typeof ui.cancelRedraw === "function" &&
		!(redrawOpen && state.redraw && state.redraw.userId === room.userId)) {
		ui.cancelRedraw();
	}
	weather.reset();
	board.row.forEach(row => row.reset());
	if (typeof player_me !== "undefined" && player_me) player_me.reset();
	if (typeof player_op !== "undefined" && player_op) player_op.reset();

	game.isDraftMode = state.mode === "draft";
	player_me = new Player(0, "Player 1", { faction: hostDeck.faction, leader: hostDeck.leader, cards: [] });
	player_op = new Player(1, "Player 2", { faction: guestDeck.faction, leader: guestDeck.leader, cards: [] });
	player_op.controller = new GwentRemoteController(player_op, guestUserId, game);
	onlineGuestMarkLeaderCardsInspectable();
	const playersByUserId = { [hostUserId]: player_me, [guestUserId]: player_op };
	const pools = {
		[hostUserId]: Card.getCardsFromIdCounts(hostDeck.cards, player_me),
		[guestUserId]: Card.getCardsFromIdCounts(guestDeck.cards, player_op)
	};

	const publicByUserId = {};
	(state.players || []).forEach(publicPlayer => {
		if (publicPlayer && publicPlayer.userId) publicByUserId[publicPlayer.userId] = publicPlayer;
	});
	[player_me, player_op].forEach(player => {
		const userId = player === player_me ? hostUserId : guestUserId;
		const publicPlayer = publicByUserId[userId];
		if (!publicPlayer) return;
		player.health = Number.isFinite(publicPlayer.health) ? publicPlayer.health : 2;
		player.total = Number.isFinite(publicPlayer.total) ? publicPlayer.total : 0;
		player.setPassed(Boolean(publicPlayer.passed));
		if (publicPlayer.leaderAvailable) {
			player.enableLeader();
		} else {
			player.disableLeader();
		}
		document.getElementById("score-total-" + player.tag).children[0].innerHTML = player.total;
		for (let gem = 1; gem <= 2; ++gem) {
			document.getElementById("gem" + gem + "-" + player.tag)
				.classList.toggle("gem-on", gem <= player.health);
		}
	});

	// Row scoring adds into the players' running totals; start from zero so the
	// snapshot can be rebuilt without double counting.
	player_me.total = 0;
	player_op.total = 0;
	board.row.forEach((row, index) => {
		const sideUserId = index < 3 ? guestUserId : hostUserId;
		const rowState = (state.rows || []).find(candidate =>
			candidate && candidate.sideUserId === sideUserId && candidate.rowType === row.type
		) || (state.rows && state.rows[index]) || null;
		if (!row || !rowState) return;
		row.total = 0;
		row.effects = {
			weather: Boolean(rowState.effects && rowState.effects.weather),
			halfWeather: Boolean(rowState.effects && rowState.effects.halfWeather),
			bond: rowState.effects && rowState.effects.bond ? Object.assign({}, rowState.effects.bond) : {},
			morale: rowState.effects && Number.isFinite(rowState.effects.morale) ? rowState.effects.morale : 0,
			horn: rowState.effects && Number.isFinite(rowState.effects.horn) ? rowState.effects.horn : 0,
			mardroeme: rowState.effects && Number.isFinite(rowState.effects.mardroeme) ? rowState.effects.mardroeme : 0
		};
		(rowState.cards || []).forEach((serialized, cardIndex) => {
			const ownerId = serialized.ownerUserId || rowState.sideUserId || hostUserId;
			const owner = playersByUserId[ownerId] || player_me;
			const card = onlineRestoreTakeCard(pools[ownerId] || pools[hostUserId], serialized, owner.deck.faction, owner, playersByUserId);
			onlineRestoreCardState(card, serialized, playersByUserId);
			card.elem.classList.add("noclick");
			onlineRestoreAddCard(row, card, cardIndex);
		});
		if (rowState.special) {
			const ownerId = rowState.special.ownerUserId || rowState.sideUserId || hostUserId;
			const owner = playersByUserId[ownerId] || player_me;
			const card = onlineRestoreTakeCard(pools[ownerId] || pools[hostUserId], rowState.special, owner.deck.faction, owner, playersByUserId);
			onlineRestoreCardState(card, rowState.special, playersByUserId);
			// Special cards are not in Row.cards, so they bypass the normal
			// onlineRestoreAddCard() style cleanup used by regular row cards.
			// Reset their deck/flight layout before placing them in row-special.
			onlineRestoreResetRowCardLayout(card);
			row.special = card;
			row.elem_special.appendChild(card.elem);
			card.elem.classList.add("noclick");
			onlineGuestSetInspectableCard(row, card);
		}
		onlineGuestNormalizeSpecialLayout(row);
		row.updateScore();
	});

	(state.weather || []).forEach((serialized, cardIndex) => {
		const owner = playersByUserId[serialized.ownerUserId] || player_me;
		const ownerId = owner === player_me ? hostUserId : guestUserId;
		const card = onlineRestoreTakeCard(pools[ownerId], serialized, owner.deck.faction, owner, playersByUserId);
		onlineRestoreCardState(card, serialized, playersByUserId);
		card.elem.classList.add("noclick");
		onlineRestoreAddCard(weather, card, cardIndex);
		if (typeof ncOnWeatherCardPlaced === "function") ncOnWeatherCardPlaced(card);
		const isStarWarsWeather = (typeof swIsSW === "function" && swIsSW(card)) ||
			(typeof swModeActive === "function" && swModeActive(card));
		const abilities = isStarWarsWeather && typeof swWeatherAbilities === "function"
			? swWeatherAbilities(card)
			: typeof ncWeatherAbilities === "function"
				? ncWeatherAbilities(card)
				: card.abilities;
		abilities.forEach(ability => {
			const type = weather.types[ability];
			if (!type) return;
			type.count++;
			// Always show the weather overlay on rows that have weather in the
			// snapshot. previousWeatherRows was captured before weather.reset()
			// cleared all effects, so it cannot be trusted to decide visibility.
			type.rows.forEach(row => {
				const index = board.row.indexOf(row);
				if (index >= 0) {
					row.effects.weather = true;
					const overlay = row.elem_parent?.getElementsByClassName("row-weather")[0];
					if (overlay) {
						overlay.classList.add(ability);
						overlay.classList.remove("hide");
						overlay.style.opacity = "1";
					}
					row.updateScore();
				}
			});
		});
	});

	[player_me, player_op].forEach(player => {
		const userId = player === player_me ? hostUserId : guestUserId;
		const publicPlayer = publicByUserId[userId] || {};
		const privatePlayer = onlineRestoreSeatPrivate(options.privateState, userId, room.userId);
		const pool = pools[userId];
		player.grave.reset();
		player.hand.reset();
		player.deck.reset();
		(publicPlayer.graveyard || []).forEach((serialized, cardIndex) => {
			const card = onlineRestoreTakeCard(pool, serialized, player.deck.faction, player, playersByUserId);
			onlineRestoreCardState(card, serialized, playersByUserId);
			card.elem.classList.add("noclick");
			onlineRestoreAddCard(player.grave, card, cardIndex);
		});
		const handEntries = privatePlayer && Array.isArray(privatePlayer.handCards)
			? privatePlayer.handCards
			: privatePlayer && Array.isArray(privatePlayer.hand) ? privatePlayer.hand : [];
		handEntries.forEach(entry => {
			const serialized = typeof entry === "string" ? { name: entry } : entry;
			if (!serialized || !serialized.name) return;
			const card = onlineRestoreTakeCard(pool, serialized, player.deck.faction, player, playersByUserId);
			onlineRestoreCardState(card, serialized, playersByUserId);
			onlineRestoreAddCard(player.hand, card, player.hand.cards.length);
		});
		const deckOrder = privatePlayer && Array.isArray(privatePlayer.deckCards)
			? privatePlayer.deckCards
			: privatePlayer && Array.isArray(privatePlayer.deckOrder)
				? privatePlayer.deckOrder
				: null;
		if (deckOrder) {
			deckOrder.forEach(entry => {
				const serialized = typeof entry === "string" ? { name: entry } : entry;
				if (!serialized || !serialized.name) return;
				const card = onlineRestoreTakeCard(pool, serialized, player.deck.faction, player, playersByUserId);
				onlineRestoreCardState(card, serialized, playersByUserId);
				onlineRestoreAddCard(player.deck, card, player.deck.cards.length);
			});
		}
		const handCount = Number.isInteger(publicPlayer.handCount) ? publicPlayer.handCount : player.hand.cards.length;
		const deckCount = Number.isInteger(publicPlayer.deckCount) ? publicPlayer.deckCount : player.deck.cards.length;
		while (player.hand.cards.length < handCount && pool.length) {
			onlineRestoreAddCard(player.hand, pool.shift(), player.hand.cards.length);
		}
		while (player.deck.cards.length < deckCount && pool.length) {
			onlineRestoreAddCard(player.deck, pool.shift(), player.deck.cards.length);
		}
		pool.forEach(card => onlineRestoreAddCard(player.deck, card, player.deck.cards.length));
	});

	const roundHistory = Array.isArray(options.privateState.roundHistory)
		? options.privateState.roundHistory.map(round => ({
			winner: round.winnerUserId ? playersByUserId[round.winnerUserId] || null : null,
			score_me: Number.isFinite(round.scoreMe) ? round.scoreMe : 0,
			score_op: Number.isFinite(round.scoreOp) ? round.scoreOp : 0
		}))
		: [];
	game.roundHistory = roundHistory;
	game.lastRoundWinner = roundHistory.length ? roundHistory[roundHistory.length - 1].winner : null;
	game.roundCount = Number.isSafeInteger(state.round) ? state.round : 1;
	game.firstPlayer = playersByUserId[state.firstPlayerUserId] || null;
	game.currPlayer = playersByUserId[state.currentTurnUserId] || null;
	if (state.redraw && typeof state.redraw === "object") {
		game.onlineRedraw = Object.assign({}, state.redraw);
	} else {
		delete game.onlineRedraw;
	}
	if (state.choice && typeof state.choice === "object") {
		game.onlineChoice = Object.assign({}, state.choice);
	} else {
		delete game.onlineChoice;
	}
	const restoredRandomState = Number.isInteger(options.privateState.randomState)
		? options.privateState.randomState
		: state.randomState;
	if (Number.isInteger(restoredRandomState)) {
		game.restoreRandomState(restoredRandomState);
	} else {
		game.randomGenerator = null;
	}
	board.updateLeader();
	[player_me, player_op].forEach(player => {
		player.total = 0;
	});
	board.row.forEach((row, index) => {
		const rowState = state.rows[index];
		if (!rowState) return;
		row.total = 0;
		row.updateScore();
	});
	[player_me, player_op].forEach(player => {
		const userId = player === player_me ? hostUserId : guestUserId;
		const publicPlayer = publicByUserId[userId];
		if (!publicPlayer || !Number.isFinite(publicPlayer.total)) return;
		player.total = publicPlayer.total;
		document.getElementById("score-total-" + player.tag).children[0].innerHTML = player.total;
	});

	// Animate score changes so the guest sees points move, not just snap.
	board.row.forEach((row, index) => {
		if (row.total === previousRowTotals[index]) return;
		onlinePulseScore(row.elem_parent?.getElementsByClassName("row-score")[0]);
	});
	[player_me, player_op].forEach((player, index) => {
		const previous = index === 0 ? previousPlayerTotals[0] : previousPlayerTotals[1];
		if (player.total === previous) return;
		onlinePulseScore(document.getElementById("score-total-" + player.tag)?.children[0]);
	});
	board.updateLeader();

	game.onlineMatchContext = {
		mode: state.mode,
		game: game,
		board: board,
		me: player_me,
		op: player_op,
		seatUsers: seatUsers,
		weather: weather
	};
	game.onlineMatchStarted = true;
	game.onlineStartActionId = null;
	game.activeOnlineActionId = null;
	try {
		options.sync.attachRemoteController(guestUserId, player_op.controller, game.onlineMatchContext);
	} catch (error) {
		if (!/already attached/i.test(error.message || "")) throw error;
	}
	if (game.onlineRedraw && game.onlineRedraw.userId === guestUserId &&
		room.userId === guestUserId && !player_op.controller.redrawWaiter) {
		player_op.controller.requestRedraw(
			player_op.hand.cards,
			Number.isInteger(game.onlineRedraw.limit) ? game.onlineRedraw.limit : 2
		).catch(error => window.GwentOnline && window.GwentOnline.reportError(error));
	}

	document.getElementById("deck-customization").classList.add("hide");
	document.getElementById("faction-select-screen")?.classList.add("hide");
	document.getElementById("start-screen").classList.add("hide");
	document.getElementById("draft-screen").classList.add("hide");
	document.getElementById("online-screen").classList.add("hide");
	document.body.classList.remove("menu-open", "start-open", "draft-open", "faction-select-open");
	ui.enablePlayer(room.userId === hostUserId && game.currPlayer === player_me);

	// ---- FIX 3c: animate out cards that disappeared from the new snapshot ----
	ONLINE_CARD_CACHE.forEach((card, uid) => {
		if (_restoreUsedUids.has(uid)) return;
		const rect = _oldRects.get(uid);
		if (rect && card.elem && card.elem.cloneNode) {
			// Ghost clone so the exit animation plays even if the original
			// element was removed by player_me/player_op.reset().
			const ghost = card.elem.cloneNode(true);
			ghost.classList.add("online-card-exit");
			ghost.style.position = "fixed";
			ghost.style.left = rect.left + "px";
			ghost.style.top = rect.top + "px";
			ghost.style.width = rect.width + "px";
			ghost.style.height = rect.height + "px";
			ghost.style.pointerEvents = "none";
			ghost.style.zIndex = "9999";
			document.body.appendChild(ghost);
			setTimeout(() => ghost.remove(), 240);
		}
		ONLINE_CARD_CACHE.delete(uid);
	});
	onlineFlushRestoredCardAnimations();
	_oldRects.clear();
};

window.GwentStartOnlineClassic = async function (options) {
	if (!options || !options.room || !options.sync ||
		options.room.game_mode !== "classic" ||
		options.room.host_user_id !== window.GwentOnline.getRoom().userId ||
		!options.room.guest_user_id ||
		options.sync !== window.GwentOnline.getMatchSync()) {
		throw new Error("The current user cannot start this Classic room.");
	}
	const selections = new Map(options.selections.map(selection => [selection.userId, selection.selection]));
	if (selections.size !== 2 || !selections.has(options.room.host_user_id) ||
		!selections.has(options.room.guest_user_id)) {
		throw new Error("Both room participants must submit a deck before the match starts.");
	}
	const hostDeck = buildOnlineClassicDeck(selections.get(options.room.host_user_id));
	const guestDeck = buildOnlineClassicDeck(selections.get(options.room.guest_user_id));

	game.reset();
	game.isDraftMode = false;
	player_me = new Player(0, "Player 1", hostDeck);
	player_op = new Player(1, "Player 2", guestDeck);
	player_op.controller = new GwentRemoteController(player_op, options.room.guest_user_id, game);
	game.onlineMatchContext = {
		mode: "classic",
		game: game,
		board: board,
		me: player_me,
		op: player_op,
		seatUsers: {
			me: options.room.host_user_id,
			op: options.room.guest_user_id
		},
		weather: weather
	};
	options.sync.attachRemoteController(
		options.room.guest_user_id,
		player_op.controller,
		game.onlineMatchContext
	);
	game.onlineMatchStarted = false;
	document.getElementById("deck-customization").classList.add("hide");
	document.getElementById("faction-select-screen")?.classList.add("hide");
	document.getElementById("start-screen").classList.add("hide");
	document.getElementById("online-screen").classList.add("hide");
	document.body.classList.remove("menu-open", "start-open", "draft-open", "faction-select-open");
	await game.startGame();
};

AudioManager.init();

ui.enablePlayer(false);
let dm = new DeckMaker();
let draftManager = new DraftManager();
window.GwentOnlineDraftManager = draftManager;

document.getElementById("mode-classic").addEventListener("click", () => {
	game.isDraftMode = false;
	AudioManager.playSFX('menu_opening');
	document.getElementById("start-screen").classList.add("hide");
	// Show faction select instead of going directly to deck-customization
	FactionSelectScreen.show();
	document.body.classList.remove("menu-open", "start-open", "draft-open");
});
document.getElementById("mode-classic").addEventListener("mouseenter", CLICK_EVENT_SFX);

document.getElementById("mode-draft").addEventListener("click", () => {
	AudioManager.playSFX('menu_opening');
	document.getElementById("start-screen").classList.add("hide");
	document.getElementById("draft-screen").classList.remove("hide");
	document.body.classList.add("menu-open", "draft-open");
	document.body.classList.remove("start-open");
	draftManager.startNewDraft();
});
document.getElementById("mode-draft").addEventListener("mouseenter", CLICK_EVENT_SFX);

document.getElementById("back-to-menu").addEventListener("click", () => {
	AudioManager.playSFX('menu_opening');
	document.getElementById("deck-customization").classList.add("hide");
	document.getElementById("start-screen").classList.remove("hide");
	document.body.classList.add("menu-open", "start-open");
	document.body.classList.remove("draft-open");
});
document.getElementById("back-to-menu").addEventListener("mouseenter", CLICK_EVENT_SFX);
