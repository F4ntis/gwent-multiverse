"use strict";

/**
- Night City & Edgerunners (GDD v4) — integration layer between nightcity_data.js
- and the gwent-classic engine. Loaded before gwent.js (registers cards, abilities,
- factions and decks) but after cyberpunk.js (uses its helpers).
 */

const nightcity_default_decks = {};
const ncIndices = { units: {}, leaders: {}, specials: {}, token: -1 };
const ncFactionKeys = {
	crew: "nc_crew", edgerunners: "nc_edgerunners", corps: "nc_corps",
	gangs: "nc_gangs", legends: "nc_legends"
};
const ncLeaderKeyMap = {
	playSpecial: "play_special", rowBuff: "row_buff", rowCleave: "row_cleave",
	tutor: "tutor", reviveToHand: "revive_hand", peekHand: "peek_hand",
	peekDeck: "peek_deck", cancelLeader: "cancel"
};
// GDD row names → engine row names.
const ncRowMap = { street: "close", fire: "ranged", net: "siege", "street|fire": "agile" };

// Artwork supplied for the first finished faction (Crew).
const ncCrewArt = {
	"V": "img/lg/nc_crew_V.jpg",
	"Johnny Silverhand": "img/lg/nc_crew_johny_silverhand.jpg",
	"Panam Palmer": "img/lg/nc_crew_panam_palmer.jpg",
	"Judy Álvarez": "img/lg/nc_crew_judy_alvarez.jpg",
	"Evelyn Parker": "img/lg/nc_crew_evelyn_parker.jpg",
	"Nix": "img/lg/nc_crew_Nix.jpg",
	"T-Bug": "img/lg/nc_crew_tbug.jpg",
	"Viktor Vektor": "img/lg/nc_crew_viktor_vektor.jpg",
	"Mama Welles": "img/lg/nc_crew_mama_welles.jpg",
	"Misty Olszewski": "img/lg/nc_crew_misty_olszewski.jpg",
	"Mitch Anderson": "img/lg/nc_crew_mitch_anderson.jpg",
	"Cassidy": "img/lg/nc_crew_Cassidy.jpg",
	"Denny": "img/lg/nc_crew_Denny.jpg",
	"Henry": "img/lg/nc_crew_Henry.jpg",
	"Kerry Eurodyne": "img/lg/nc_crew_kerry_eurodyne.jpg",
	"Carol": "img/lg/nc_crew_Carol.jpg",
	"Claire Russell": "img/lg/nc_crew_claire_russell.jpg",
	"River Ward": "img/lg/nc_crew_river_ward.jpg",
	"Jackie Welles": "img/lg/nc_crew_jackie_welles.jpg",
	"Solomon Reed": "img/lg/nc_crew_solomon_reed.jpg",
	"Saul Bright": "img/lg/nc_crew_saul_bright.jpg",
	"Alex Xenakis": "img/lg/nc_crew_alex_xenakis.jpg"
};

function ncSlug(text) {
	return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}
function ncArt(name) {
	return "img/nightcity/" + ncSlug(name) + ".svg";
}
function ncArtFor(name, factionKey) {
	return factionKey === "crew" && ncCrewArt[name] ? ncCrewArt[name] : ncArt(name);
}
function ncIsNC(card) {
	return !!card && !!card.tags && card.tags.includes("nightcity");
}
// Neutral cards from the shared Cyberpunk pool also follow Night City scoring
// while they are played in a Night City deck.
function ncModeActive(card) {
	const player = card && (card.holder || card.owner);
	return !!player && !!player.deck && factions[player.deck.faction]?.group === "cyberpunk";
}
// Legacy Cyberpunk cards keep their old scoring only inside legacy decks.
function ncIsLegacyCyber(card) {
	if (!card || ncIsNC(card) || ncModeActive(card)) return false;
	const player = card.holder || card.owner;
	const group = player && player.deck ? factions[player.deck.faction]?.group : null;
	return group === "legacy-cyberpunk";
}
function ncIsOrdinary(card) {
	return !!card && card.isUnit() && !card.hero && !card.abilities.includes("spy");
}
function ncRowSide(row) {
	return board.row.indexOf(row) >= 3 ? player_me : player_op;
}
function ncSideRows(player) {
	return player === player_me ? board.row.slice(3) : board.row.slice(0, 3);
}
function ncSideUnits(player, predicate = () => true) {
	return ncSideRows(player).flatMap(row => row.cards.filter(card => predicate(card)));
}
const ncSpecialIconMap = {
	nc_take_control: "decoy", nc_adrenaline_converter: "horn", nc_cyberpsychosis: "scorch",
	nc_towerfall: "frost", nc_synapse_burnout: "rain", nc_memory_relapse: "fog",
	nc_peace_offering: "clear"
};
function ncPowerIcon(card) {
	return ncSpecialIconMap[card.abilities[0]] || "normal";
}
function ncGroupKey(card) {
	if (!ncIsNC(card) && !ncModeActive(card)) return null;
	if (card.pairWith) return "pair:" + [card.name, card.pairWith].sort().join("|");
	if (card.abilities.includes("bond")) return "bond:" + card.name;
	return null;
}
function ncBondCount(card) {
	const key = ncGroupKey(card);
	if (!key) return 0;
	return ncSideUnits(card.holder, c => ncGroupKey(c) === key).length;
}
function ncRegister(key, name, description, effects = {}, icon) {
	cyberRegisterAbility(key, name, description, Object.assign({ icon: icon || "morale" }, effects));
}
async function ncFinishSpecial(card, row) {
	if (card && row && row.cards.includes(card)) await board.toGrave(card, row);
}
async function ncDestroy(cards) {
	await Promise.all(cards.map(async card => {
		await card.animate("scorch", true, false);
		const row = board.row.find(r => r.cards.includes(card));
		if (row) await board.toGrave(card, row);
	}));
}
function ncPower(card) {
	if (typeof ncScoreCard !== "function") return card.power || 0;
	const row = board.row.find(r => r.cards.includes(card));
	return ncScoreCard(card, {
		rowEffect: !!row && row.effects.weather,
		bondCount: ncBondCount(card),
		morale: row ? Math.max(0, row.effects.morale - (card.abilities.includes("morale") ? 1 : 0)) : 0,
		horn: row ? Math.max(0, row.effects.horn - (card.abilities.includes("horn") ? 1 : 0)) : 0,
		doubleSpy: game.doubleSpyPower
	});
}
async function ncChooseOwnRow(player, card, title) {
	const rows = ncSideRows(player).filter(row => row.cards.some(c => ncIsOrdinary(c)));
	if (rows.length === 0) return ncSideRows(player)[0];
	if (player.controller instanceof ControllerAI) {
		return rows.reduce((best, row) => row.cards.length > best.cards.length ? row : best, rows[0]);
	}
	const chosen = await ui.waitForRowSelection(card);
	return rows.includes(chosen) ? chosen : rows[0];
}
async function ncChooseSideUnit(player, title, predicate) {
	const wrapper = { cards: ncSideUnits(player, predicate) };
	if (!wrapper.cards.length) return null;
	let chosen = null;
	await ui.queueCarousel(wrapper, 1, (container, index) => {
		chosen = container.cards[index];
	}, () => true, false, true, title);
	return chosen;
}
async function ncDiscard(player, count) {
	for (let i = 0; i < count && player.hand.cards.length; i++) {
		await ui.queueCarousel(player.hand, 1, async (hand, index) => {
			const card = hand.cards[index];
			if (card) await board.toGrave(card, hand);
		}, () => true, false, true, "Discard a card");
	}
}
async function ncDrawFromDeck(player, predicate, title) {
	let chosen = null;
	await ui.queueCarousel(player.deck, 1, (deck, index) => {
		chosen = deck.cards[index];
	}, predicate, false, true, title);
	if (chosen) await board.toHand(chosen, player.deck);
}
async function ncReplayFromDeck(player, name) {
	let source = player.deck;
	let card = source.findCard(c => c.name === name);
	if (!card) {
		source = player.hand;
		card = source.findCard(c => c.name === name);
	}
	if (!card) {
		source = player.grave;
		card = source.findCard(c => c.name === name);
	}
	if (!card) {
		await ui.notification("draw_round", 900);
		return;
	}
	const row = board.getRow(card, card.row === "agile" ? "close" : card.row, player);
	await board.moveTo(card, row, source);
}

/* ------------------------------------------------------------------ */
/* Card abilities                                                       */
/* ------------------------------------------------------------------ */

ncRegister("nc_pair", "Pair", "When both characters are on your side, each has ×2 power.", {}, "bond");

ncRegister("nc_cleaver", "Cleave",
	"On entry, if the opponent's ordinary units in this row total at least 10, destroy the strongest of them.",
	{ placed: async (card, row) => {
		const enemyRow = board.getRow(card, row.type, card.holder.opponent());
		const units = enemyRow.cards.filter(ncIsOrdinary);
		if (!units.length) return;
		const total = units.reduce((sum, c) => sum + ncPower(c), 0);
		if (total < 10) return;
		const max = Math.max(...units.map(ncPower));
		await ncDestroy(units.filter(c => ncPower(c) === max));
	} }, "scorch");

ncRegister("nc_take_control", "Take Control",
	"Swap an ordinary unit on your side (including a Spy) back to your hand. The replacement token has 0 power.",
	{ placed: async (card, row) => {
		const player = card.owner || card.holder;
		const target = await ncChooseSideUnit(player, "Choose a unit to swap",
			c => (ncIsOrdinary(c) || c.abilities.includes("spy")) && c !== card);
		if (!target) { await ncFinishSpecial(card, row); return; }
		const targetRow = board.row.find(r => r.cards.includes(target));
		target.holder = player;
		target.fromMedic = false;
		await board.toHand(target, targetRow);
		const token = new Card(card_dict[ncIndices.token], player);
		await board.moveTo(token, targetRow);
		await ncFinishSpecial(card, row);
	} }, "decoy");

ncRegister("nc_adrenaline_converter", "Adrenaline Converter",
	"×2 to ordinary units in your row until the end of the round.",
	{ placed: async (card, row) => {
		const player = card.owner || card.holder;
		const target = await ncChooseOwnRow(player, card, "Choose a row to buff");
		if (target) {
			target.effects.horn++;
			target.updateScore();
			game.roundEnd.push(() => {
				target.effects.horn = Math.max(0, target.effects.horn - 1);
				target.updateScore();
				return true;
			});
		}
		await ncFinishSpecial(card, row);
	} }, "horn");

ncRegister("nc_cyberpsychosis", "Cyberpsychosis",
	"Destroy the strongest ordinary units on the entire board.",
	{ placed: async (card, row) => {
		const units = board.row.flatMap(r => r.cards.filter(ncIsOrdinary));
		if (units.length) {
			const max = Math.max(...units.map(ncPower));
			await ncDestroy(units.filter(c => ncPower(c) === max));
		}
		await ncFinishSpecial(card, row);
	} }, "scorch");

function ncRegisterRowEffect(cardName, rowName, overlay, description) {
	ncRegister("nc_" + ncSlug(cardName), cardName, description, { placed: async (card, row) => {
		await ncFinishSpecial(card, row);
	} }, overlay);
}
ncRegisterRowEffect("Towerfall", "close", "frost", "Ordinary units in the Streets of both sides have 1 power.");
ncRegisterRowEffect("Synapse Burnout", "ranged", "rain", "Same for the Fire Zone.");
ncRegisterRowEffect("Memory Relapse", "siege", "fog", "Same for the Net & Gear row.");

ncRegister("nc_peace_offering", "Peace Offering", "Remove row effects.", { placed: async (card, row) => {
	await weather.clearWeather();
	for (const r of board.row) {
		if (!r.effects.weather) continue;
		r.effects.weather = false;
		const elem = r.elem_parent.getElementsByClassName("row-weather")[0];
		elem.classList.remove("frost", "fog", "rain");
		r.updateScore();
	}
	await ncFinishSpecial(card, row);
} }, "clear");

/* ------------------------------------------------------------------ */
/* Leader abilities                                                     */
/* ------------------------------------------------------------------ */

function ncLeader(key, name, description, activated, icon = "morale") {
	ncRegister(key, name, description, { activated }, icon);
}
ncLeader("nc_leader_play_special", "Play Special Card",
	"Play the named special card from your deck.",
	async (leader, player) => await ncReplayFromDeck(player, leader.ncSpecial), "spy");
ncLeader("nc_leader_row_buff", "Row Buff",
	"×2 to ordinary units in the chosen row until the end of the round.",
	async (leader, player) => {
		const row = board.getRow(leader, leader.ncRow, player);
		await row.leaderHorn();
	}, "horn");
ncLeader("nc_leader_row_cleave", "Cleave Row",
	"If the opponent's ordinary units in the chosen row total at least 10, destroy the strongest of them.",
	async (leader, player) => {
		const row = board.getRow(leader, leader.ncRow, player.opponent());
		const units = row.cards.filter(ncIsOrdinary);
		const total = units.reduce((sum, c) => sum + ncPower(c), 0);
		if (total < 10 || !units.length) return;
		const max = Math.max(...units.map(ncPower));
		await ncDestroy(units.filter(c => ncPower(c) === max));
	}, "scorch");
ncLeader("nc_leader_tutor", "Tutor",
	"Discard 2 cards, then take any 1 card from your deck and shuffle your deck.",
	async (leader, player) => {
		await ncDiscard(player, 2);
		await ncDrawFromDeck(player, () => true, "Take 1 card from your deck");
		const shuffled = cyberShuffle(player.deck.cards);
		player.deck.cards.splice(0, player.deck.cards.length, ...shuffled);
		player.deck.resize();
	}, "draw");
ncLeader("nc_leader_revive_hand", "Revive to Hand",
	"Return 1 ordinary unit (not a Spy) from your graveyard to your hand.",
	async (leader, player) => {
		await ui.queueCarousel(player.grave, 1, async (grave, index) => {
			const card = grave.cards[index];
			if (card && ncIsOrdinary(card)) await board.toHand(card, grave);
		}, ncIsOrdinary, false, true, "Take a unit from your graveyard");
	}, "medic");
ncLeader("nc_leader_peek_hand", "Peek Hand",
	"Look at 3 random cards in your opponent's hand.",
	async (leader, player) => {
		if (player.controller instanceof ControllerAI) return;
		const cards = player.opponent().hand.findCardsRandom(() => true, 3);
		await ui.popup("OK", () => {}, null, () => {}, "Opponent's hand",
			cards.length ? cards.map(c => c.name).join("<br>") : "Your opponent has no cards in hand.");
	}, "spy");
ncLeader("nc_leader_peek_deck", "Peek Deck",
	"Look at the top 3 cards of your deck, draw 1, and put the rest on the bottom.",
	async (leader, player) => {
		const top = player.deck.cards.slice(0, 3);
		top.forEach(c => c.ncPeek = true);
		let chosen = null;
		await ui.queueCarousel(player.deck, 1, (deck, index) => {
			chosen = deck.cards[index];
		}, c => c.ncPeek, false, true, "Choose 1 of the top 3 cards");
		top.forEach(c => delete c.ncPeek);
		if (chosen) await board.toHand(chosen, player.deck);
		for (const c of top) {
			if (c !== chosen && player.deck.cards.includes(c)) {
				const bottomCard = player.deck.removeCard(c);
				player.deck.cards.push(bottomCard);
				player.deck.addCardElement();
				player.deck.resize();
			}
		}
	}, "spy");
ncLeader("nc_leader_cancel", "Cancel Leader",
	"Cancel your opponent's unused leader ability.",
	async (leader, player) => {
		const op = player.opponent();
		op.leaderAvailable = false;
		op.leader.activated = [];
		op.leader.placed = [];
		if (op.controller !== undefined) op.disableLeader();
	}, "clear");

/* ------------------------------------------------------------------ */
/* Cards                                                                */
/* ------------------------------------------------------------------ */

function ncAddCard(data) {
	const filename = data.artwork ? data.artwork.replace("img/lg/", "img/sm/") : "";
	card_dict.push(Object.assign({
		strength: "0", row: "close", ability: "", filename, count: 1,
		tags: ["nightcity"], collection: "cyberpunk"
	}, data));
	return card_dict.length - 1;
}

for (const [key, faction] of Object.entries(ncFactions)) {
	ncIndices.leaders[key] = [];
	for (const leader of faction.leaders) {
		const index = ncAddCard({
			name: leader.name, deck: ncFactionKeys[key], row: "leader",
			ability: "nc_leader_" + (ncLeaderKeyMap[leader.key] || leader.key),
			artwork: ncArt(leader.name), count: 1,
			tags: ["nightcity", "leader"],
			ncSpecial: leader.value,
			ncRow: ncRowMap[leader.value] || leader.value
		});
		ncIndices.leaders[key].push(index);
	}
	ncIndices.units[key] = [];
	for (const [name, power, row, abilityList, copies] of faction.units) {
		const abilities = abilityList.split(",").filter(Boolean);
		const ability = [];
		let pairWith = null;
		for (const raw of abilities) {
			if (raw.startsWith("pair:")) {
				pairWith = raw.substring(5);
				ability.push("nc_pair");
			} else if (raw === "scorch") {
				ability.push("nc_cleaver");
			} else if (raw === "agile") {
				// The agile row is stored in the row field.
			} else {
				ability.push(raw);
			}
		}
		const data = {
			name, deck: ncFactionKeys[key], strength: String(power),
			row: ncRowMap[row] || row,
			ability: ability.join(" "), artwork: ncArtFor(name, key), count: copies,
			tags: ["nightcity"]
		};
		if (pairWith) data.pairWith = pairWith;
		const index = ncAddCard(data);
		for (let i = 0; i < copies; i++) ncIndices.units[key].push(index);
	}
}

const ncWeatherAbilityMap = {
	"Towerfall": "frost",
	"Synapse Burnout": "rain",
	"Memory Relapse": "fog"
};

for (const [name, info] of Object.entries(ncSpecialCards)) {
	const weatherAbi = ncWeatherAbilityMap[name];
	const index = ncAddCard({
		name,
		deck: weatherAbi ? "weather" : "special",
		strength: "0",
		row: weatherAbi ? "weather" : "close",
		ability: weatherAbi ? `${weatherAbi} nc_${ncSlug(name)}` : `nc_${ncSlug(name)}`,
		artwork: ncArt(name),
		count: info.count,
		tags: ["nightcity", weatherAbi ? "weather" : "special"]
	});
	ncIndices.specials[name] = index;
}
ncIndices.token = ncAddCard({
	name: "Take Control Token", deck: "special", strength: "0", row: "close",
	ability: "", artwork: ncArt("Take Control"), count: 0,
	tags: ["nightcity", "token"]
});

/* ------------------------------------------------------------------ */
/* Frakcje                                                             */
/* ------------------------------------------------------------------ */

// The older Cyberpunk module is not part of the GDD v4 faction list. Its
// factions stay in the engine but are hidden from the faction selector. Its
// neutral, special and weather cards remain in the shared Cyberpunk pool so
// they can be used by Night City decks.
for (const oldKey of Object.keys(cyberpunkFactionInfo)) {
	if (factions[oldKey]) factions[oldKey].group = "legacy-cyberpunk";
}
for (const card of card_dict) {
	if (card.collection === "cyberpunk" && cyberpunkFactionInfo[card.deck])
		card.collection = "legacy-cyberpunk";
}

function ncEmblem(key) {
	if (key === "crew") return "img/icons/deck_logo_nc_crew.png";
	return ncArt(ncFactions[key].name);
}
function ncFactionArt(key) {
	if (key === "crew") return "img/lg/faction_nc_crew.jpg";
	return ncArt(ncFactions[key].name);
}
function ncDeckBack(key) {
	return key === "crew" ? "img/icons/deck_back_nc_crew.png" : "";
}

factions.nc_crew = {
	name: ncFactions.crew.name,
	description: ncFactions.crew.perk + " " + ncFactions.crew.style,
	group: "cyberpunk", initials: "C", emblem: ncEmblem("crew"),
	factionArt: ncFactionArt("crew"), deckBack: ncDeckBack("crew"),
	factionAbility: player => game.roundStart.push(async () => {
		if (game.roundCount > 1 && game.roundHistory[game.roundCount - 2]?.winner === player) {
			player.deck.draw(player.hand);
			await ui.notification("north", 1200);
		}
		return false;
	})
};

factions.nc_edgerunners = {
	name: ncFactions.edgerunners.name,
	description: ncFactions.edgerunners.perk + " " + ncFactions.edgerunners.style,
	group: "cyberpunk", initials: "E", emblem: ncEmblem("edgerunners"),
	factionArt: ncFactionArt("edgerunners"), deckBack: ncDeckBack("edgerunners"),
	factionAbility: player => game.roundStart.push(async () => {
		if (game.roundCount !== 3) return false;
		const currPlayer = game.currPlayer;
		game.currPlayer = player;
		await ui.notification("skellige-" + player.tag, 1200);
		const revive = async () => {
			if (player.controller instanceof ControllerAI) {
				const units = player.grave.findCardsRandom(c => ncIsOrdinary(c), 1);
				if (units.length) await board.toRow(units[0], player.grave);
				return;
			}
			await ui.queueCarousel(player.grave, 1, async (grave, index) => {
				const card = grave.cards[index];
				if (card && ncIsOrdinary(card)) await board.toRow(card, grave);
			}, ncIsOrdinary, false, true, "Return to the board: ordinary unit (not a Spy)");
		};
		await revive();
		await revive();
		game.currPlayer = currPlayer;
		return true;
	})
};

factions.nc_corps = {
	name: ncFactions.corps.name,
	description: ncFactions.corps.perk + " " + ncFactions.corps.style,
	group: "cyberpunk", initials: "C", emblem: ncEmblem("corps"),
	factionArt: ncFactionArt("corps"), deckBack: ncDeckBack("corps"),
	winsTies: true
};

factions.nc_gangs = {
	name: ncFactions.gangs.name,
	description: ncFactions.gangs.perk + " " + ncFactions.gangs.style,
	group: "cyberpunk", initials: "G", emblem: ncEmblem("gangs"),
	factionArt: ncFactionArt("gangs"), deckBack: ncDeckBack("gangs"),
	factionAbility: player => game.roundEnd.push(() => {
		if (game.roundCount !== 1) return false;
		const units = ncSideUnits(player, ncIsOrdinary);
		if (!units.length) return false;
		const card = units[randomInt(units.length)];
		card.noRemove = true;
		game.roundStart.push(async () => {
			await ui.notification("monsters", 1200);
			delete card.noRemove;
			return true;
		});
		return true;
	})
};

factions.nc_legends = {
	name: ncFactions.legends.name,
	description: ncFactions.legends.perk + " " + ncFactions.legends.style,
	group: "cyberpunk", initials: "L", emblem: ncEmblem("legends"),
	factionArt: ncFactionArt("legends"), deckBack: ncDeckBack("legends"),
	factionAbility: player => game.gameStart.push(async () => {
		let notif = "";
		const chooseFirst = chosen => {
			game.firstPlayer = chosen;
			game.currPlayer = chosen;
		};
		if (player === player_me) {
			await ui.popup("I go first", () => chooseFirst(player),
				"Opponent goes first", () => chooseFirst(player.opponent()),
				"Who starts round 1?", "The Legends & Blackwall perk lets you choose the first player.", 0.55);
			notif = game.firstPlayer.tag + "-first";
		} else if (player.hand instanceof HandAI) {
			if (Math.random() < 0.5) {
				chooseFirst(player);
				notif = "scoiatael";
			} else {
				chooseFirst(player.opponent());
				notif = game.firstPlayer.tag + "-first";
			}
		}
		await ui.notification(notif || "round_start", 1200);
		return true;
	})
};

/* ------------------------------------------------------------------ */
/* Default decks                                                       */
/* ------------------------------------------------------------------ */

for (const [key] of Object.entries(ncFactions)) {
	// DeckMaker expects unique indices with a count, not repeated indices.
	const counts = {};
	for (const i of ncIndices.units[key]) counts[i] = (counts[i] || 0) + 1;
	for (const [name, info] of Object.entries(ncSpecialCards))
		counts[ncIndices.specials[name]] = info.count;
	const cards = Object.entries(counts).map(([i, count]) => [Number(i), count]);
	const leader = ncIndices.leaders[key][0];
	const deckJSON = JSON.stringify({ faction: ncFactionKeys[key], leader, cards });
	premade_deck.push(deckJSON);
	nightcity_default_decks[ncFactionKeys[key]] = deckJSON;
	nightcity_default_decks[key] = deckJSON;
}

/* ------------------------------------------------------------------ */
/* AI helpers (used by gwent.js)                                       */
/* ------------------------------------------------------------------ */

function ncAIWeightSpecial(card) {
	const key = card.abilities[0];
	const myRows = ncSideRows(card.holder);
	switch (key) {
		case "nc_take_control":
			return ncSideUnits(card.holder, c => ncIsOrdinary(c) || c.abilities.includes("spy")).length ? 25 : 12;
		case "nc_adrenaline_converter":
			return myRows.some(r => r.cards.some(ncIsOrdinary)) ? 18 : 0;
		case "nc_cyberpsychosis": {
			const units = board.row.flatMap(r => r.cards.filter(ncIsOrdinary));
			return units.length ? 12 + Math.max(...units.map(ncPower)) : 0;
		}
		case "nc_towerfall":
		case "nc_synapse_burnout":
		case "nc_memory_relapse": {
			const rowName = key === "nc_towerfall" ? "close" : key === "nc_synapse_burnout" ? "ranged" : "siege";
			const units = board.row.filter(r => r.type === rowName).flatMap(r => r.cards.filter(ncIsOrdinary));
			return units.length ? 10 + units.length : 2;
		}
		case "nc_peace_offering":
			return board.row.some(r => r.effects.weather) ? 12 : 0;
		default:
			return 1;
	}
}