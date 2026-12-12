"use strict";

const cyberpunkFactionInfo = {
	arasaka: {
		name: "Arasaka",
		description: "Control, espionage and discipline. Wins tied rounds.",
		initials: "A",
		emblem: "",
		group: "cyberpunk",
		winsTies: true
	},
	militech: {
		name: "Militech",
		description: "Heavy firepower, armor and tactical pressure. Draws a card after a won round.",
		initials: "M",
		group: "cyberpunk"
	},
	edgerunners: {
		name: "Edgerunners",
		description: "Fast tempo and crew synergy. One random ordinary unit survives after round one.",
		initials: "E",
		group: "cyberpunk"
	},
	afterlife: {
		name: "Mercenaries & Afterlife",
		description: "Flexible crews and recovery. Choose who takes the first turn and redraw up to three cards.",
		initials: "A",
		group: "cyberpunk"
	},
	nightcity: {
		name: "Night City Gangs",
		description: "Crowds, brotherhood and chaos. Recover a random ordinary unit after a lost round.",
		initials: "N",
		group: "cyberpunk"
	},
	nomads: {
		name: "Nomads & Badlands",
		description: "Mobile units and row-to-row maneuvering. Draw an extra card at game start.",
		initials: "B",
		group: "cyberpunk"
	}
};

const cyberCardArtwork = {
	"Goro Takemura": "goro_takemura.jpg",
	"Anders Hellman": "andres_hellman.jpg",
	"Oda Sandayu": "oda_sandayu.jpg",
	"So Mi (Songbird)": "so_mi_songbird.jpg",
	"Arasaka Intelligence Agent": "agent_wywiadu_arasaki.jpg",
	"MaxTac Unit": "jednostka_maxtac.jpg",
	"Corporate Guard": "ochroniarz_korporacyjny.jpg",
	"Corporate Netrunner": "netrunner_korporacyjny.jpg",
	"Arasaka Technician": "technik_arasaki.jpg",
	"Arasaka Sharpshooter": "strzelec_wyborowy_arasaki.jpg"
};

function cyberRegisterAbility(key, name, description, effects) {
	const icon = key.includes("scorch") || key.includes("damage") ||
		key.includes("drain") || key.endsWith("_cost") || key === "cyber_militech_basilisk"
		? "scorch"
		: key.includes("medic") ? "medic"
		: key.includes("clear") ? "clear"
		: key.includes("summon") ? "muster"
		: key.includes("spy") ? "spy"
		: key.includes("bond") ? "bond"
		: key.includes("emp") ? "fog"
		: key.includes("network_failure") ? "rain"
		: key.includes("adrenaline") ? "horn"
		: "morale";
	ability_dict[key] = Object.assign({ name, description, icon }, effects);
}

function cyberOnBoard(card) {
	return board.row.some(row => row.cards.includes(card));
}

const cyberConditionEffects = new Set();
function cyberResetEffects() {
	cyberConditionEffects.clear();
}

function cyberRefreshConditions() {
	for (const effect of [...cyberConditionEffects]) effect();
}

function cyberRefreshCard(card) {
	const row = board.row.find(item => item.cards.includes(card));
	if (row) row.updateScore();
}

function cyberSetPower(card, power) {
	card.dynamicBonus = power - card.basePower;
	cyberRefreshCard(card);
}

function cyberAddBonus(card, amount) {
	card.dynamicBonus = (card.dynamicBonus || 0) + amount;
	cyberRefreshCard(card);
}

function cyberUnits(predicate = () => true) {
	return board.row.flatMap(row => row.cards.filter(card => card.isUnit() && predicate(card)));
}

function cyberBoardCards(predicate = () => true) {
	return board.row.flatMap(row => row.cards.filter(predicate));
}

function cyberIsOnOwnerSide(card) {
	return card.owner === card.holder;
}

function cyberIsCombatUnit(card) {
	return card.isUnit() || card.hero;
}

async function cyberReducePower(card, amount, countsAsDamage = false) {
	if (!card || !card.isUnit()) return;
	card.damage = (card.damage || 0) + amount;
	cyberRefreshCard(card);
	if (countsAsDamage)
		game.roundDamage = (game.roundDamage || 0) + amount;
	if (card.damage > 0 && card.basePower - card.damage <= 0) {
		const row = board.row.find(item => item.cards.includes(card));
		if (row) await board.toGrave(card, row);
	}
}

async function cyberDamage(card, amount) {
	return cyberReducePower(card, amount, true);
}

async function cyberDamageStrongest(source, rowName, amount, threshold = 0, random = false) {
	const row = board.getRow(source, rowName, source.holder.opponent());
	const scored = row.cards
		.filter(card => card.isUnit() && !card.hero &&
			(typeof card.isResurrectableUnit !== "function" || card.isResurrectableUnit()))
		.map(card => ({ card, power: typeof scorchPower === "function" ? scorchPower(card) : row.calcCardScore(card) }));
	if (!scored.length || scored.reduce((sum, entry) => sum + entry.power, 0) < threshold) return;
	if (random) {
		await cyberDamage(scored[gameRandomInt(scored.length)].card, amount);
		return;
	}
	const maximum = Math.max(...scored.map(entry => entry.power));
	const target = scored.find(entry => entry.power === maximum);
	if (target) await cyberDamage(target.card, amount);
}

async function cyberScorch(source) {
	const units = cyberUnits(card => !card.hero &&
		(typeof card.isResurrectableUnit !== "function" || card.isResurrectableUnit()));
	if (!units.length) return;
	const scored = units.map(card => ({
		card,
		power: typeof scorchPower === "function" ? scorchPower(card) :
			Math.max(0, Number(board.row.find(row => row.cards.includes(card))?.calcCardScore(card)) ||
				Number(card.power) || 0)
	}));
	const maximum = Math.max(...scored.map(entry => entry.power));
	const targets = scored.filter(entry => entry.power === maximum);
	if (targets.reduce((sum, entry) => sum + entry.power, 0) < 10) return;
	await Promise.all(targets.map(entry => entry.card.animate("scorch", true, false)));
	await Promise.all(targets.map(entry => {
		const row = board.row.find(item => item.cards.includes(entry.card));
		return row ? board.toGrave(entry.card, row) : Promise.resolve();
	}));
}

function cyberAddTurnEffect(card, effect) {
	const callback = async () => {
		if (!cyberOnBoard(card)) return true;
		await effect();
		return false;
	};
	game.turnEnd.push(callback);
	return callback;
}

function cyberConditionalPower(card, condition, bonus) {
	cyberTrackConditionalPower(card, () =>
		cyberSetPower(card, card.basePower + (condition() ? bonus() : 0)));
}

function cyberConditionalStrength(card, condition) {
	cyberTrackConditionalPower(card, () =>
		cyberSetPower(card, condition() ? card.basePower : 0));
}

function cyberTrackConditionalPower(card, update) {
	update();
	const refresh = async () => {
		if (!cyberOnBoard(card)) {
			cyberConditionEffects.delete(refresh);
			return true;
		}
		update();
		return false;
	};
	cyberConditionEffects.add(refresh);
	game.turnEnd.push(refresh);
	game.roundStart.push(refresh);
}

async function cyberMoveUnits(player, fromName, toName, count, title, bonus = 0) {
	const from = board.getRow(player.leader, fromName, player);
	const to = board.getRow(player.leader, toName, player);
	await ui.queueCarousel(from, count, async (container, index) => {
		const card = container.cards[index];
		if (card && card.isUnit()) {
			await board.moveTo(card, to, from);
			if (bonus) cyberAddBonus(card, bonus);
		}
	}, card => card.isUnit(), false, true, title);
}

async function cyberPlayFromDeck(player, predicate, action, title) {
	await ui.queueCarousel(player.deck, 1, async (deck, index) => {
		const card = deck.cards[index];
		if (card) await action(card);
	}, predicate, false, true, title);
}

async function cyberPlayClearWeather(player) {
	const card = player.deck.findCard(item => item.abilities.includes("clear"));
	if (card) {
		await weather.clearWeather();
		await board.toGrave(card, player.deck);
		return;
	}
	const graveCard = player.grave.findCard(item => item.abilities.includes("clear"));
	if (graveCard) await weather.clearWeather();
}

async function cyberPlaySystemOverload(player) {
	const card = player.deck.findCard(item => item.abilities.includes("cyber_scorch"));
	if (!card) return;
	await cyberScorch(card);
	await board.toGrave(card, player.deck);
}

async function cyberReturnOrdinary(player, owner = player) {
	const grave = owner.grave;
	if (!grave.findCards(card => card.isResurrectableUnit()).length) return;
	await ui.queueCarousel(grave, 1, async (container, index) => {
		const card = container.cards[index];
		if (card && card.isResurrectableUnit()) await board.toHand(card, grave);
	}, card => card.isResurrectableUnit(), true, true, "Choose an ordinary unit to return");
}

async function cyberSummon(player, predicate, rowName, title, suppressEntryEffects = false, allowMusterFromDeck = false) {
	if (!player.deck.findCards(predicate).length) return;
	await cyberPlayFromDeck(player, predicate, async card => {
		const placed = card.placed;
		if (suppressEntryEffects) card.placed = [];
		if (allowMusterFromDeck) card.allowMusterFromDeck = true;
		try {
			const row = board.getRow(card, rowName || card.row, player);
			await board.moveTo(card, row, player.deck);
		} finally {
			if (suppressEntryEffects) card.placed = placed;
			if (allowMusterFromDeck) delete card.allowMusterFromDeck;
		}
	}, title);
}

async function cyberDiscard(player, count) {
	for (let i = 0; i < count && player.hand.cards.length; i++) {
		await ui.queueCarousel(player.hand, 1, async (hand, index) => {
			const card = hand.cards[index];
			if (card) await board.toGrave(card, hand);
		}, () => true, false, true, "Choose a card to discard");
	}
}

async function cyberBuffOrdinary(player, amount) {
	const row = { cards: cyberUnits(card => card.holder === player) };
	if (!row.cards.length) return;
	await ui.queueCarousel(row, 1, async (container, index) => {
		const card = container.cards[index];
		if (card && card.isUnit()) cyberAddBonus(card, amount);
	}, card => card.isUnit(), false, true, "Choose an ordinary unit to strengthen");
}

function cyberLeader(key, name, description, activated) {
	cyberRegisterAbility(key, name, description, { activated });
}

async function cyberAfterPlay(player) {
	if (player.leader.name !== "David Martinez (Sandevistan)" || player.cyberDavidUsed) return;
	const canPlay = card => card.isUnit() && !card.abilities.includes("spy");
	if (!player.hand.cards.some(canPlay)) return;
	player.cyberDavidUsed = true;
	await ui.queueCarousel(player.hand, 1, async (hand, index) => {
		const card = hand.cards[index];
		if (!card || !canPlay(card)) return;
		cyberAddBonus(card, -2);
		await card.autoplay(hand);
	}, canPlay, false, true, "Play an additional unit with -2 strength");
}

function cyberLeaderHorn(key, name, description, rowName) {
	cyberLeader(key, name, description, async (card, player) => {
		await board.getRow(card, rowName, player).leaderHorn();
	});
}

function cyberLeaderScorch(key, name, description, rowName) {
	cyberLeader(key, name, description, async card => {
		await cyberScorchRow(card, rowName, card.holder.opponent());
	});
}

async function cyberScorchRow(source, rowName, player, threshold = 10) {
	const row = board.getRow(source, rowName, player);
	const units = row.cards.filter(card => card.isUnit());
	if (!units.length || units.reduce((sum, card) => sum + card.power, 0) < threshold) return;
	const maximum = Math.max(...units.map(card => card.power));
	const target = units.find(card => card.power === maximum);
	await target.animate("scorch", true, false);
	await board.toGrave(target, row);
}

async function cyberChooseRow(player, rows, title) {
	if (player.controller instanceof ControllerAI) {
		return rows.reduce((best, row) =>
			row.cards.filter(card => card.isUnit()).length >
				best.cards.filter(card => card.isUnit()).length ? row : best, rows[0]);
	}
	const labels = {close: "Close Combat", ranged: "Ranged Combat", siege: "Siege"};
	for (let i = 0; i < rows.length - 1; i++) {
		let selected = false;
		await ui.popup(labels[rows[i].type] || rows[i].type,
			() => { selected = true; },
			i === rows.length - 2 ? labels[rows[i + 1].type] || rows[i + 1].type : "More rows",
			() => {},
			title,
			"Choose which row this ability affects.");
		if (selected) return rows[i];
	}
	return rows[rows.length - 1] || null;
}

async function cyberChooseDamageTargets(player, rowName, count, amount, title) {
	const rows = rowName
		? [board.getRow(player.leader, rowName, player.opponent())]
		: ["close", "ranged", "siege"].map(name => board.getRow(player.leader, name, player.opponent()));
	const availableRows = rows.filter(row => row.cards.some(item => item.isUnit()));
	if (!availableRows.length) return;
	const row = availableRows.length === 1 ? availableRows[0] :
		await cyberChooseRow(player, availableRows, title);
	const damaged = new Set();
	await ui.queueCarousel(row, count, async (container, index) => {
		const target = container.cards[index];
		if (target && target.isUnit() && !damaged.has(target)) {
			damaged.add(target);
			await cyberDamage(target, amount);
		}
	}, item => item.isUnit() && !damaged.has(item), false, true, title);
}

cyberRegisterAbility("cyber_damage_max_close", "MaxTac strike", "Deals 2 damage to the opponent's strongest ordinary Close Combat unit.", {
	placed: async card => cyberDamageStrongest(card, "close", 2)
});
cyberRegisterAbility("cyber_damage_random_close", "Street fire", "Deals 2 damage to a random ordinary opposing Close Combat unit.", {
	placed: async card => cyberDamageStrongest(card, "close", 2, 0, true)
});
cyberRegisterAbility("cyber_river_summon", "Call for backup", "Plays one ordinary Ranged unit of strength 4 or less from your deck without triggering its entry effect.", {
	placed: async card => cyberSummon(card.holder, unit => unit.isUnit() &&
		!unit.abilities.includes("spy") && unit.row === "ranged" && unit.basePower <= 4,
		"ranged", "Choose a Ranged unit with strength 4 or less", true)
});
cyberRegisterAbility("cyber_scorch", "System Overload", "Destroys the strongest ordinary unit(s) on the board if their combined strength is at least 10.", {
	placed: cyberScorch
});
cyberRegisterAbility("cyber_brendan", "Street enforcer", "If the opponent's ordinary Close Combat units total at least 10 strength, destroys one strongest unit.", {
	icon: "scorch",
	placed: async card => cyberScorchRow(card, "close", card.holder.opponent())
});
cyberRegisterAbility("cyber_clear", "Clean Sky / Restart", "Removes all active weather effects.", {
	placed: async () => weather.clearWeather()
});
cyberRegisterAbility("cyber_emp", "EMP interference", "Sets all ordinary Ranged Combat units to 1 strength.", {
	name: "EMP interference"
});
cyberRegisterAbility("cyber_network_failure", "Network failure", "Sets all ordinary Siege Combat units to 1 strength.", {
	name: "Network failure"
});
cyberRegisterAbility("cyber_adrenaline", "Adrenaline Booster", "Doubles ordinary units in the chosen row.", {
	name: "Adrenaline Booster"
});
cyberRegisterAbility("cyber_spy_one", "Delamain's single draw", "Draws one card when played as a spy.", {
	icon: "spy"
});
cyberRegisterAbility("cyber_drone_operator", "Drone support", "Gains 2 strength while a Militech Combat Drone is on your side.", {
	placed: async card => cyberConditionalPower(card,
		() => cyberUnits(item => item !== card && item.holder === card.holder &&
			item.name === "Militech Combat Drone").length > 0,
		() => 2)
});
cyberRegisterAbility("cyber_pilar", "Rebecca's backup", "Gains 4 strength while Rebecca is on your side.", {
	placed: async card => cyberConditionalPower(card,
		() => cyberUnits(item => item !== card && item.holder === card.holder && item.name === "Rebecca").length > 0,
		() => 4)
});
cyberRegisterAbility("cyber_dorio", "Maine's crew", "Gains 2 strength while a Maine card is on your side.", {
	placed: async card => cyberConditionalPower(card,
		() => board.row.some(row => row.cards.some(item => item !== card &&
			item.holder === card.holder && item.name === "Maine")),
		() => 2)
});

cyberLeader("cyber_saburo", "Saburo Arasaka", "Disables the opponent's leader ability for the rest of the game.", async (card, player) => {
	player.opponent().disableLeader();
});
cyberLeader("cyber_hanako", "Hanako Arasaka", "Reveal 3 random cards in the opponent's hand, then optionally discard a card to draw one.", async (card, player) => {
	const cards = player.opponent().hand.findCardsRandom(() => true, 3);
	if (cards.length) {
		const container = new CardContainer();
		container.cards = cards.map(source => {
			const abilities = source.abilities.slice();
			if (source.hero) abilities.unshift("hero");
			return new Card({
				name: source.name, strength: source.basePower, deck: source.faction, row: source.row,
				ability: abilities.join(" "), filename: "", tags: source.tags || []
			}, player);
		});
		await ui.queueCarousel(container, cards.length, () => {}, () => true, false, true, "Opponent's revealed cards");
	}
	if (!player.hand.cards.length || !player.deck.cards.length) return;
	if (player.controller instanceof ControllerAI) {
		if (player.hand.cards.length > 4) {
			await cyberDiscard(player, 1);
			await player.deck.draw(player.hand);
		}
		return;
	}
	await ui.popup("Discard and draw", async () => {
		await cyberDiscard(player, 1);
		await player.deck.draw(player.hand);
	}, "Keep hand", () => {}, "Hanako's exchange",
		"Discard one card from your hand to draw one card.", 0.8);
});
cyberLeader("cyber_yorinobu", "Yorinobu Arasaka", "Take one ordinary non-spy unit from the opponent's discard pile into your hand.", async (card, player) => {
	const grave = player.opponent().grave;
	const ordinary = item => item.isResurrectableUnit();
	if (!grave.findCards(ordinary).length) return;
	await ui.queueCarousel(grave, 1, async (container, index) => {
		const target = container.cards[index];
		if (target && ordinary(target)) {
			target.holder = player;
			target.owner = player;
		await board.toHand(target, grave);
		}
	}, ordinary, true, true, "Choose an enemy unit to recover");
});
cyberLeader("cyber_michiko", "Michiko Arasaka", "Play one ordinary Korpo unit with strength 5 or less from your deck.", async (card, player) => {
	await cyberSummon(player, item => item.isUnit() && !item.abilities.includes("spy") &&
		item.tags.includes("Korpo") && item.basePower <= 5, null, "Choose a Korpo unit");
});
cyberLeader("cyber_rosalind", "Rosalind Myers", "Play Clean Sky / Restart from your deck or discard pile.", async (card, player) => cyberPlayClearWeather(player));
cyberLeaderHorn("cyber_general_militech", "General of Militech", "Doubles ordinary units in Net & Gear.", "siege");
cyberLeader("cyber_militech_commander", "Operational Commander", "Deal 2 damage to up to 2 ordinary units in one opposing row.", async (card, player) => {
	await cyberChooseDamageTargets(player, null, 2, 2, "Choose up to two units to damage");
});
cyberLeader("cyber_militech_officer", "Tactical Officer", "Move up to 2 ordinary units from Ranged to Siege; each gains 2 strength.", async (card, player) => {
	await cyberMoveUnits(player, "ranged", "siege", 2, "Move ordinary units from Ranged to Siege", 2);
});
cyberRegisterAbility("cyber_david_leader", "David Martinez (Sandevistan)", "After you play a card, play one ordinary non-spy unit from your hand with -2 strength.", {});
cyberLeader("cyber_lucy_leader", "Lucy (Moon Netrunner)", "Play one ordinary non-spy unit of strength 6 or less from your discard pile.", async (card, player) => {
	const grave = player.grave;
	const ordinary = item => item.isResurrectableUnit() && item.basePower <= 6;
	if (!grave.findCards(ordinary).length) return;
	await ui.queueCarousel(grave, 1, async (container, index) => {
		const target = container.cards[index];
		if (target && ordinary(target)) await board.toRow(target, grave);
	}, ordinary, true, true, "Choose an ordinary unit to revive");
});
cyberLeader("cyber_maine_leader", "Maine", "Deals 3 damage to the strongest ordinary opposing Ranged unit.", async card => cyberDamageStrongest(card, "ranged", 3));
cyberLeader("cyber_falka_leader", "Falka (Season 2)", "Discard a card, draw one, then strengthen an ordinary unit by 2.", async (card, player) => {
	if (!player.hand.cards.length || !player.deck.cards.length) return;
	await cyberDiscard(player, 1);
	await player.deck.draw(player.hand);
	await cyberBuffOrdinary(player, 2);
});
cyberLeader("cyber_rogue_leader", "Rogue Amendiares", "Return one opposing ordinary non-spy unit with strength 6 or less to its owner's hand.", async (card, player) => {
	const units = cyberUnits(unit => unit.holder === player.opponent() &&
		!unit.abilities.includes("spy") && unit.basePower <= 6);
	if (!units.length) return;
	await ui.queueCarousel({cards: units}, 1, async (container, index) => {
		const target = container.cards[index];
		const row = target && board.row.find(item => item.cards.includes(target));
		if (row) await board.toHand(target, row);
	}, unit => unit.isUnit() && !unit.abilities.includes("spy") && unit.basePower <= 6,
	false, true, "Choose an opposing unit to return");
});
cyberLeaderScorch("cyber_johnny_leader", "Johnny Silverhand", "Destroys the strongest ordinary opposing Siege unit if the row's total strength is at least 10.", "siege");
cyberLeader("cyber_v_leader", "V — Afterlife Legend", "Play System Overload from your deck.", async (card, player) => cyberPlaySystemOverload(player));
cyberLeader("cyber_dexter_leader", "Dexter DeShawn", "Play a weather effect or Adrenaline Booster from your deck.", async (card, player) => {
	const rows = ["close", "ranged", "siege"]
		.map(name => board.getRow(card, name, player))
		.filter(row => row.special === null);
	const isRowEffect = item => item.faction === "weather" ||
		item.name === "Adrenaline Booster" && rows.length > 0;
	if (!player.deck.findCards(isRowEffect).length) return;
	await cyberPlayFromDeck(player, isRowEffect, async item => {
		if (item.faction === "weather") {
			if (item.abilities.includes("clear")) {
				await weather.clearWeather();
				await board.toGrave(item, player.deck);
			} else {
				await board.toWeather(item, player.deck);
			}
			return;
		}
		const row = await cyberChooseRow(player, rows, "Choose a row for Adrenaline Booster");
		if (row) await board.moveTo(item, row, player.deck);
	}, "Choose a row effect");
});
cyberLeader("cyber_brigitte_leader", "Brigitte", "Take 1 of the top 3 cards from your deck; put the others on the bottom.", async (card, player) => {
	const shown = player.deck.cards.slice(0, 3);
	if (!shown.length) return;
	const container = {cards: shown};
	await ui.queueCarousel(container, 1, async (source, index) => {
		const selected = source.cards[index];
		if (!selected) return;
		await board.toHand(selected, player.deck);
	}, () => true, false, true, "Choose one of the top three cards");
	for (const item of shown) {
		if (player.deck.cards.includes(item)) {
			const bottomCard = player.deck.removeCard(item);
			player.deck.cards.push(bottomCard);
			player.deck.addCardElement();
			player.deck.resize();
		}
	}
});
cyberLeader("cyber_sasquatch_leader", "Sasquatch", "Return one ordinary unit from your discard pile to your hand.", async (card, player) => cyberReturnOrdinary(player));
cyberLeader("cyber_royce_leader", "Royce", "Discard 1 card, then draw 1 card.", async (card, player) => {
	if (!player.hand.cards.length || !player.deck.cards.length) return;
	await cyberDiscard(player, 1);
	await player.deck.draw(player.hand);
});
cyberLeader("cyber_kurt_leader", "Kurt Hansen", "Play one ordinary Gang unit of strength 5 or less from your deck; its Muster ability triggers.", async (card, player) => {
	await cyberSummon(player, item => item.isUnit() && !item.abilities.includes("spy") &&
		item.tags.includes("Gang") && item.basePower <= 5, null, "Choose a Gang unit", false, true);
});
cyberLeader("cyber_saul_leader", "Saul Bright", "Choose one of your rows to ignore row effects until the end of the round.", async (card, player) => {
	const rows = ["close", "ranged", "siege"].map(name => board.getRow(card, name, player));
	const row = await cyberChooseRow(player, rows, "Choose a row to protect from row effects");
	row.effects.ignoreEffects = true;
	game.roundEnd.push(() => {
		row.effects.ignoreEffects = false;
		return true;
	});
	row.updateScore();
});
cyberLeaderScorch("cyber_panam_leader", "Panam Palmer", "Destroys the strongest ordinary opposing Ranged unit if its row's strength is at least 10.", "ranged");
cyberLeader("cyber_dakota_leader", "Dakota Smith", "Remove one row effect, then draw and discard one card.", async (card, player) => {
	const rowEffects = weather.cards.filter(item =>
		item.abilities.some(key => weather.types[key]?.count > 0));
	for (const row of board.row) {
		if (row.special && row.special.abilities.includes("horn"))
			rowEffects.push(row.special);
	}
	if (rowEffects.length) {
		await ui.queueCarousel({cards: rowEffects}, 1, async (container, index) => {
			const target = container.cards[index];
			if (weather.cards.includes(target)) {
				await board.toGrave(target, weather);
				return;
			}
			const row = board.row.find(item => item.special === target);
			if (row) await board.toGrave(target, row);
		}, item => rowEffects.includes(item), false, true, "Choose one active row effect to clear");
	}
	if (player.deck.cards.length) await player.deck.draw(player.hand);
	if (player.hand.cards.length) await cyberDiscard(player, 1);
});
cyberLeader("cyber_mitch_leader", "Mitch Anderson", "Move up to 3 ordinary units from Close to Ranged; each gains 1 strength.", async (card, player) => {
	await cyberMoveUnits(player, "close", "ranged", 3, "Move ordinary units from Close to Ranged", 1);
});

cyberLeaderHorn("cyber_david", "David Martinez (Sandevistan)", "Doubles ordinary units in Close Combat.", "close");
cyberLeader("cyber_lucy", "Lucy (Netrunner from the Moon)", "Hero.", async () => {});

const cyberSuperUnits = new Set([
	"Adam Smasher", "Arasaka Assault Tank", "Basilisk (Heavy Variant)",
	"Militech Artillery Battery", "David Martinez — Cybernetic Exoskeleton",
	"Edgerunner Crew (S1 + S2)", "Alt Cunningham (Beyond the Blackwall)",
	"Assault on Arasaka Tower", "Cyberpsychopath", "Dogtown Fortress (Barghest)",
	"Aldecaldos Basilisk", "Badlands Convoy", "Rache Bartmoss", "Relic Prototype"
]);

function cyberAddCard(deck, name, strength, row, ability = "", tags = [], copies = 1) {
	const image = cyberCardArtwork[name];
	const data = {
		name, strength, row, deck, ability, filename: "",
		artwork: image ? `img/sm/${image}` : "",
		count: copies, tags, collection: "cyberpunk",
		superUnit: cyberSuperUnits.has(name)
	};
	card_dict.push(data);
	return data;
}

function cyberAddFactionCard(faction, name, strength, row, ability = "", tags = [], hero = false, copies = 3) {
	const cardTags = [...new Set([cyberpunkFactionInfo[faction].name, ...tags])];
	const abilities = [];
	if (hero) abilities.push("hero");
	if (ability) abilities.push(...ability.split(" "));
	return cyberAddCard(faction, name, strength, row, abilities.join(" "), cardTags, hero ? 1 : copies);
}

const cyberLeaders = {
	arasaka: [
		["Saburo Arasaka", "cyber_saburo"], ["Hanako Arasaka", "cyber_hanako"],
		["Yorinobu Arasaka", "cyber_yorinobu"], ["Michiko Arasaka", "cyber_michiko"]
	],
	militech: [
		["Rosalind Myers", "cyber_rosalind"], ["General of Militech", "cyber_general_militech"],
		["Operational Commander", "cyber_militech_commander"], ["Tactical Officer", "cyber_militech_officer"]
	],
	edgerunners: [
		["David Martinez (Sandevistan)", "cyber_david_leader"], ["Lucy (Moon Netrunner)", "cyber_lucy_leader"],
		["Maine", "cyber_maine_leader"], ["Falka (Season 2)", "cyber_falka_leader"]
	],
	afterlife: [
		["Rogue Amendiares", "cyber_rogue_leader"], ["Johnny Silverhand", "cyber_johnny_leader"],
		["V — Afterlife Legend", "cyber_v_leader"], ["Dexter DeShawn", "cyber_dexter_leader"]
	],
	nightcity: [
		["Brigitte", "cyber_brigitte_leader"], ["Sasquatch", "cyber_sasquatch_leader"],
		["Royce", "cyber_royce_leader"], ["Kurt Hansen", "cyber_kurt_leader"]
	],
	nomads: [
		["Saul Bright", "cyber_saul_leader"], ["Panam Palmer", "cyber_panam_leader"],
		["Dakota Smith", "cyber_dakota_leader"], ["Mitch Anderson", "cyber_mitch_leader"]
	]
};

Object.keys(cyberpunkFactionInfo).forEach(faction => {
	factions[faction] = Object.assign({}, cyberpunkFactionInfo[faction], {
		factionAbility: player => {
			switch (faction) {
				case "arasaka":
					break;
				case "militech":
					factions.realms.factionAbility(player);
					break;
				case "edgerunners":
					game.roundEnd.push(() => {
						if (game.roundCount !== 1) return true;
						const survivors = cyberUnits(card => card.holder === player &&
							!card.abilities.includes("spy") && card.basePower <= 7);
						const survivor = survivors.length ? survivors[gameRandomInt(survivors.length)] : null;
						if (survivor) {
							survivor.noRemove = true;
							game.roundStart.push(async () => {
								delete survivor.noRemove;
								return true;
							});
						}
						return true;
					});
					break;
				case "nightcity":
					game.roundPostClear.push(async () => {
						if (game.lastRoundWinner !== player) return false;
						const cards = player.grave.findCards(card =>
							card.isResurrectableUnit());
						if (cards.length) await board.toHand(cards[gameRandomInt(cards.length)], player.grave);
						return false;
					});
					break;
				case "afterlife":
					if (player.opponent().deck.faction === "afterlife") break;
					game.gameStart.push(async () => {
						let notification;
						if (player === player_me) {
							await ui.popup("Go First", () => game.firstPlayer = player,
								"Let Opponent Start", () => game.firstPlayer = player.opponent(),
								"Would you like to go first?",
								"The Mercenaries & Afterlife faction perk allows you to choose who takes the first turn.", 0.55);
							notification = game.firstPlayer.tag + "-first";
						} else if (player.controller instanceof ControllerAI) {
							game.firstPlayer = gameRandom() < 0.5 ? player : player.opponent();
							notification = game.firstPlayer.tag + "-first";
						}
						if (notification) await ui.notification(notification, 1200);
						return true;
					});
					break;
				case "nomads":
					game.gameStart.push(async () => {
						if (player.deck.cards.length) await player.deck.draw(player.hand);
						return true;
					});
					break;
			}
		}
	});
});

cyberLeaders && Object.keys(cyberLeaders).forEach(faction => {
	cyberLeaders[faction].forEach(([name, ability]) => {
		cyberAddCard(faction, name, "", "leader", ability, [], 1);
	});
});

function addFactionUnits(faction, entries) {
	entries.forEach(([name, strength, row, ability, tags, hero, copies]) => {
		cyberAddFactionCard(faction, name, strength, row, ability || "", tags || [], !!hero, copies || 3);
	});
}

addFactionUnits("arasaka", [
	["Goro Takemura", 4, "close", "spy", ["Arasaka", "Korpo"], false, 1],
	["Anders Hellman", 6, "ranged", "spy", ["Korpo"], false, 1],
	["Oda Sandayu", 10, "close", "", ["Arasaka"], true],
	["So Mi (Songbird)", 7, "siege", "medic", [], true],
	["Arasaka Intelligence Agent", 4, "ranged", "bond", ["Arasaka", "Korpo"], false, 3],
	["MaxTac Unit", 6, "close", "cyber_damage_max_close", [], false, 2],
	["Corporate Guard", 4, "close", "bond", ["Arasaka", "Korpo"], false, 3],
	["Corporate Netrunner", 6, "siege", "", ["Arasaka", "Korpo"], false, 3],
	["Arasaka Technician", 3, "siege", "medic", ["Arasaka"], false, 2],
	["Arasaka Sharpshooter", 5, "ranged", "", ["Arasaka"], false, 3],
	["Adam Smasher", 13, "close", "cyber_adam_cost", ["Arasaka"], true],
	["Arasaka Assault Tank", 9, "siege", "cyber_arasaka_tank", ["Arasaka"], true]
]);
addFactionUnits("militech", [
	["Meredith Stout", 6, "close", "spy", ["Militech", "Korpo"], false, 1],
	["Anthony Gilchrist", 5, "ranged", "spy", ["Militech", "Korpo"], false, 1],
	["Assault Squad Captain", 10, "close", "", ["Militech"], true],
	["Heavy Weapons Specialist", 5, "ranged", "bond", ["Militech"], false, 3],
	["Mechanized Infantry", 4, "close", "bond", ["Militech"], false, 3],
	["Militech Combat Drone", 3, "siege", "muster", ["Militech", "militech-drone"], false, 3],
	["Drone Operator", 6, "siege", "cyber_drone_operator", ["Militech"], false, 3],
	["Militech Field Medic", 4, "ranged", "medic", ["Militech"], false, 2],
	["Assault Gunner", 6, "ranged", "", ["Militech"], false, 3],
	["Field Engineer", 3, "siege", "medic", ["Militech"], false, 2],
	["Basilisk (Heavy Variant)", 13, "siege", "cyber_militech_basilisk", ["Militech"], true],
	["Militech Artillery Battery", 9, "ranged", "cyber_militech_battery", ["Militech"], true]
]);
addFactionUnits("edgerunners", [
	["Lucy", 10, "siege", "", ["Edgerunner S1"], true],
	["Maine", 10, "close", "", ["Edgerunner S1"], true],
	["Rebecca", 6, "ranged", "cyber_damage_random_close", ["Edgerunner S1"], false, 1],
	["Kiwi", 5, "siege", "spy", ["Edgerunner S1"], false, 1],
	["Pilar", 5, "close", "cyber_pilar", ["Edgerunner S1"], false, 1],
	["Dorio", 7, "ranged", "cyber_dorio", ["Edgerunner S1"], false, 1],
	["Gloria Martinez", 3, "siege", "medic", ["Edgerunner S1"], false, 1],
	["Underground Ripperdoc", 4, "ranged", "medic", ["Edgerunner S1"], false, 3],
	["Season 2 Lead", 10, "close", "", ["Edgerunner S2"], true],
	["Season 2 Ally", 8, "ranged", "", ["Edgerunner S2"], true],
	["Season 2 Specialist", 6, "siege", "spy", ["Edgerunner S2"], false, 1],
	["Season 2 Support Team", 5, "ranged", "bond", ["Edgerunner S2"], false, 4],
	["Season 2 Street Medic", 3, "siege", "medic", ["Edgerunner S2"], false, 2],
	["David Martinez — Cybernetic Exoskeleton", 16, "close", "cyber_turn_drain", ["Edgerunner S1"], true],
	["Edgerunner Crew (S1 + S2)", 9, "ranged", "cyber_edgerunner_crew", ["Edgerunner S1", "Edgerunner S2"], true]
]);
addFactionUnits("afterlife", [
	["V", 12, "close", "", ["Mercenary", "Afterlife"], true],
	["Johnny Silverhand", 10, "ranged", "", ["Afterlife"], true],
	["Jackie Welles", 10, "close", "", ["Mercenary", "Afterlife"], true],
	["Judy Álvarez", 6, "siege", "medic", [], true],
	["Misty Olszewski", 4, "ranged", "spy", [], false, 1],
	["Nix", 5, "siege", "spy", ["Afterlife"], false, 1],
	["Regina Jones", 6, "close", "spy", ["Mercenary"], false, 1],
	["Afterlife Mercenary", 4, "close", "bond", ["Mercenary", "Afterlife"], false, 5],
	["Kabuki Netrunner", 4, "ranged", "bond", ["Mercenary"], false, 4],
	["Viktor Vektor", 5, "siege", "medic", [], false, 1],
	["Kerry Eurodyne", 3, "close", "horn", [], false, 1],
	["Alt Cunningham (Beyond the Blackwall)", 13, "siege", "cyber_alt_cost", ["Mercenary", "Afterlife"], true],
	["Assault on Arasaka Tower", 7, "close", "cyber_tower_condition", ["Mercenary", "Afterlife"], true]
]);
addFactionUnits("nightcity", [
	["Placide", 10, "siege", "", ["Gang"], true],
	["Ozob Bozo", 10, "ranged", "", [], true],
	["Maelstrom", 4, "close", "muster", ["Gang"], false, 3],
	["Tyger Claws", 4, "close", "muster", ["Gang"], false, 3],
	["Valentinos", 5, "ranged", "muster", ["Gang"], false, 3],
	["Animals", 6, "close", "muster", ["Gang"], false, 3],
	["Scavengers", 2, "close", "muster", ["Gang"], false, 2],
	["Voodoo Boys", 5, "siege", "spy", ["Gang"], false, 2],
	["Mox", 3, "ranged", "medic", ["Gang"], false, 2],
	["Cyberpsychopath", 14, "close", "cyber_psycho_cost", ["Gang"], true],
	["Dogtown Fortress (Barghest)", 10, "ranged", "cyber_dogtown", ["Gang"], true]
]);
addFactionUnits("nomads", [
	["Panam Palmer", 10, "ranged", "", ["Nomad"], true],
	["Saul Bright", 10, "close", "", ["Nomad"], true],
	["Mitch Anderson", 5, "ranged", "medic", ["Nomad"], false, 1],
	["Dakota Smith", 5, "siege", "spy", ["Nomad"], false, 1],
	["Carol", 4, "ranged", "spy", ["Nomad"], false, 1],
	["Cassidy", 3, "close", "medic", ["Nomad"], false, 1],
	["Aldecaldos Scout", 7, "agile", "", ["Nomad"], false, 4],
	["Badlands Shooter", 4, "agile", "bond", ["Nomad"], false, 4],
	["Wraiths", 3, "close", "muster", [], false, 3],
	["Aldecaldos Basilisk", 10, "siege", "cyber_nomad_basilisk", ["Nomad"], true],
	["Badlands Convoy", 11, "ranged", "cyber_convoy", ["Nomad"], true]
]);

const cyberNeutralUnits = [
	["Morgan Blackhand", 12, "close", "", true],
	["Mr. Hands", 7, "ranged", "", true],
	["Wakako Okada", 6, "siege", "medic", true],
	["Delamain", 0, "siege", "spy cyber_spy_one", false, 1],
	["Brendan", 5, "close", "cyber_brendan", false],
	["River Ward", 4, "ranged", "cyber_river_summon", false],
	["Rache Bartmoss", 12, "siege", "cyber_rache_cost", true],
	["Relic Prototype", 14, "close", "cyber_relic_cost", true]
];
cyberNeutralUnits.forEach(([name, strength, row, ability, hero]) => {
	const abilities = [hero ? "hero" : "", ability].filter(Boolean).join(" ");
	const copies = ["Brendan", "River Ward"].includes(name) ? 2 : 1;
	cyberAddCard("neutral", name, strength, row, abilities, [], copies);
});

cyberAddCard("special", "Decoy / Hologram", "", "", "decoy", [], 3);
cyberAddCard("special", "Adrenaline Booster", "", "", "horn", [], 2);
cyberAddCard("special", "System Overload", "", "", "cyber_scorch", [], 2);
cyberAddCard("weather", "Smog / Acid Rain", "", "weather", "frost", [], 2);
cyberAddCard("weather", "EMP Interference", "", "weather", "fog", [], 2);
cyberAddCard("weather", "Network Failure", "", "weather", "rain", [], 2);
cyberAddCard("weather", "Clear Sky / Restart", "", "weather", "clear", [], 2);

cyberRegisterAbility("cyber_adam_cost", "Overloaded system", "On entry, deals 3 damage to the strongest ordinary opposing Close Combat unit. If it survives, discard your weakest ordinary Close Combat unit at round end.", {
	placed: async card => {
		const enemyRow = board.getRow(card, "close", card.holder.opponent());
		const targets = enemyRow.cards.filter(item => item.isUnit());
		if (!targets.length) return;
		const strongest = Math.max(...targets.map(item => item.power));
		const target = targets.find(item => item.power === strongest);
		await cyberDamage(target, 3);
		if (!cyberOnBoard(target)) return;
		game.roundEnd.push(async () => {
			const row = board.getRow(card, "close", card.holder);
			const units = row.cards.filter(item => item !== card && item.isUnit());
			if (units.length) {
				const weakest = Math.min(...units.map(item => item.power));
				await board.toGrave(units.find(item => item.power === weakest), row);
			}
			return true;
		});
	}
});
cyberRegisterAbility("cyber_arasaka_tank", "Arasaka coordination", "Gains 2 strength for each other Arasaka unit on your side, up to 6.", {
	placed: async card => cyberConditionalPower(card,
		() => cyberBoardCards(item => item !== card && item.holder === card.holder &&
			cyberIsOnOwnerSide(item) &&
			cyberIsCombatUnit(item) && item.tags.includes("Arasaka")).length > 0,
		() => Math.min(6, cyberBoardCards(item => item !== card && item.holder === card.holder &&
			cyberIsOnOwnerSide(item) &&
			cyberIsCombatUnit(item) && item.tags.includes("Arasaka")).length * 2))
});
cyberRegisterAbility("cyber_militech_basilisk", "Heavy armor", "Reduces one ordinary unit in each other row by 2; for each empty row, this card loses 2 strength.", {
	placed: async card => {
		for (const name of ["close", "ranged"]) {
			const row = board.getRow(card, name, card.holder);
			const target = row.findCardsRandom(item => item.isUnit(), 1)[0];
			if (target) await cyberReducePower(target, 2);
			else cyberAddBonus(card, -2);
		}
	}
});
cyberRegisterAbility("cyber_militech_battery", "Armed for war", "Gains 5 strength if at least 3 other Militech cards are on your side.", {
	placed: async card => cyberConditionalPower(card,
		() => cyberBoardCards(item => item !== card && item.holder === card.holder &&
			cyberIsOnOwnerSide(item) &&
			item.tags.includes("Militech")).length >= 3, () => 5)
});
cyberRegisterAbility("cyber_edgerunner_crew", "Crew synergy", "Gains 2 strength for each other Edgerunner card on your side, up to 6.", {
	placed: async card => cyberConditionalPower(card,
		() => cyberBoardCards(item => item !== card && item.holder === card.holder &&
			cyberIsOnOwnerSide(item) &&
			item.tags.some(tag => tag.startsWith("Edgerunner S"))).length > 0,
		() => Math.min(6, cyberBoardCards(item => item !== card && item.holder === card.holder &&
			cyberIsOnOwnerSide(item) &&
			item.tags.some(tag => tag.startsWith("Edgerunner S"))).length * 2))
});
cyberRegisterAbility("cyber_turn_drain", "Cyberware overload", "After the turn it enters, loses 2 strength at the end of each of your turns, to a minimum of 8. Passing stops the cost.", {
	placed: async card => {
		let skipEntryTurn = true;
		game.turnEnd.push(async () => {
			if (!cyberOnBoard(card) || card.holder.passed) return true;
			if (game.currPlayer !== card.holder) return false;
			if (skipEntryTurn) {
				skipEntryTurn = false;
				return false;
			}
			if (card.power > 8) cyberAddBonus(card, -Math.min(2, card.power - 8));
			return false;
		});
	}
});
cyberRegisterAbility("cyber_alt_cost", "Blackwall disruption", "On entry, one random ordinary unit in each player's Streets and Ranged rows loses 2 strength.", {
	placed: async card => {
		for (const player of [player_me, player_op]) {
			for (const rowName of ["close", "ranged"]) {
				const row = board.getRow(card, rowName, player);
				const units = row.cards.filter(item => item.isUnit());
				if (units.length) await cyberReducePower(units[gameRandomInt(units.length)], 2);
			}
		}
	}
});
cyberRegisterAbility("cyber_tower_condition", "Mercenary assault", "Gains 7 strength while at least 2 other Mercenary or Afterlife cards are on your side.", {
	placed: async card => cyberConditionalPower(card,
		() => cyberBoardCards(item => item !== card && item.holder === card.holder &&
			cyberIsOnOwnerSide(item) &&
			item.tags.some(tag => tag === "Mercenary" || tag === "Afterlife")).length >= 2,
		() => 7)
});
cyberRegisterAbility("cyber_psycho_cost", "Cyberpsychopath rampage", "After the turn it enters, deals 1 damage to 2 random ordinary units at the end of each of your turns. Passing stops the effect.", {
	placed: async card => {
		let skipEntryTurn = true;
		game.turnEnd.push(async () => {
			if (!cyberOnBoard(card) || card.holder.passed) return true;
			if (game.currPlayer !== card.holder) return false;
			if (skipEntryTurn) {
				skipEntryTurn = false;
				return false;
			}
			const targets = cyberShuffle(cyberUnits()).slice(0, 2);
			for (const target of targets) await cyberDamage(target, 1);
			return false;
		});
	}
});
cyberRegisterAbility("cyber_dogtown", "Barghest formation", "Gains 4 strength if your Close Combat row has at least 3 units.", {
	placed: async card => cyberConditionalPower(card,
		() => board.getRow(card, "close", card.holder).cards.filter(cyberIsCombatUnit).length >= 3,
		() => 4)
});
cyberRegisterAbility("cyber_nomad_basilisk", "Aldecaldos bond", "Gains 4 strength if Panam Palmer or Saul Bright is on your side.", {
	placed: async card => cyberConditionalPower(card,
		() => cyberBoardCards(item => item.holder === card.holder &&
			(item.name === "Panam Palmer" || item.name === "Saul Bright")).length > 0,
		() => 4)
});
cyberRegisterAbility("cyber_convoy", "Convoy supply", "Discard one card; if it is a unit, this card gains 3 strength. If no card can be discarded, it loses 3 strength.", {
	placed: async card => {
		const player = card.holder;
		if (!player.hand.cards.length) {
			cyberAddBonus(card, -3);
			return;
		}
		await ui.queueCarousel(player.hand, 1, async (hand, index) => {
			const discarded = hand.cards[index];
			if (!discarded) return;
			const unit = cyberIsCombatUnit(discarded);
			await board.toGrave(discarded, hand);
			if (unit) cyberAddBonus(card, 3);
		}, () => true, false, true, "Choose a card to discard");
	}
});
cyberRegisterAbility("cyber_rache_cost", "Blackwall reset", "Clears all weather and reduces each ordinary Siege unit by 2.", {
	placed: async card => {
		await weather.clearWeather();
		for (const row of board.row) {
			row.effects.ignoreEffects = false;
			if (row.special && row.special.abilities.includes("horn")) {
				const horn = row.special;
				await row.removeCard(horn);
			}
			row.updateScore();
		}
		for (const unit of cyberUnits()) {
			const row = board.row.find(item => item.cards.includes(unit));
			if (row && row.type === "siege") await cyberReducePower(unit, 2);
		}
	}
});
cyberRegisterAbility("cyber_relic_cost", "Unstable relic", "Loses 4 strength while there are at least 4 other units on your Streets side.", {
	placed: async card => cyberConditionalPower(card,
		() => board.getRow(card, "close", card.holder).cards.filter(item =>
			item !== card && cyberIsCombatUnit(item)).length >= 4,
		() => -4)
});

function cyberShuffle(cards) {
	const shuffled = cards.slice();
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = gameRandomInt(i + 1);
		[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
	}
	return shuffled;
}

const cyberpunkSampleDecks = {
	arasaka: [
		["Adam Smasher", 1], ["Arasaka Assault Tank", 1], ["Goro Takemura", 1],
		["Anders Hellman", 1], ["Oda Sandayu", 1], ["So Mi (Songbird)", 1],
		["Arasaka Intelligence Agent", 3], ["MaxTac Unit", 2], ["Corporate Guard", 3],
		["Corporate Netrunner", 3], ["Arasaka Technician", 2], ["Arasaka Sharpshooter", 3]
	],
	militech: [
		["Basilisk (Heavy Variant)", 1], ["Militech Artillery Battery", 1],
		["Meredith Stout", 1], ["Anthony Gilchrist", 1], ["Assault Squad Captain", 1],
		["Heavy Weapons Specialist", 2], ["Mechanized Infantry", 3], ["Militech Combat Drone", 3],
		["Drone Operator", 3], ["Militech Field Medic", 1], ["Assault Gunner", 3],
		["Field Engineer", 1], ["Morgan Blackhand", 1]
	],
	edgerunners: [
		["David Martinez — Cybernetic Exoskeleton", 1], ["Edgerunner Crew (S1 + S2)", 1],
		["Lucy", 1], ["Maine", 1], ["Rebecca", 1], ["Kiwi", 1], ["Pilar", 1], ["Dorio", 1],
		["Gloria Martinez", 1], ["Underground Ripperdoc", 2], ["Season 2 Specialist", 1],
		["Season 2 Support Team", 4], ["Season 2 Street Medic", 1], ["Delamain", 1],
		["Brendan", 2], ["River Ward", 2]
	],
	afterlife: [
		["Alt Cunningham (Beyond the Blackwall)", 1], ["Assault on Arasaka Tower", 1],
		["V", 1], ["Jackie Welles", 1], ["Misty Olszewski", 1], ["Nix", 1],
		["Regina Jones", 1], ["Afterlife Mercenary", 5], ["Kabuki Netrunner", 4],
		["Viktor Vektor", 1], ["Kerry Eurodyne", 1], ["Brendan", 2], ["River Ward", 2]
	],
	nightcity: [
		["Cyberpsychopath", 1], ["Dogtown Fortress (Barghest)", 1], ["Placide", 1],
		["Ozob Bozo", 1], ["Maelstrom", 3], ["Tyger Claws", 3], ["Valentinos", 3],
		["Animals", 3], ["Scavengers", 2], ["Voodoo Boys", 2], ["Mox", 2]
	],
	nomads: [
		["Aldecaldos Basilisk", 1], ["Badlands Convoy", 1], ["Panam Palmer", 1],
		["Saul Bright", 1], ["Mitch Anderson", 1], ["Dakota Smith", 1], ["Carol", 1],
		["Cassidy", 1], ["Aldecaldos Scout", 4], ["Badlands Shooter", 4],
		["Wraiths", 3], ["Brendan", 2], ["River Ward", 1]
	]
};
const cyberpunkSpecialPackage = [
	["Decoy / Hologram", 2], ["Adrenaline Booster", 1], ["System Overload", 1],
	["Smog / Acid Rain", 1], ["EMP Interference", 1], ["Network Failure", 1],
	["Clear Sky / Restart", 1]
];
const cyberpunk_default_decks = {};
Object.keys(cyberpunkFactionInfo).forEach(faction => {
	const leader = card_dict.findIndex(card => card.deck === faction && card.row === "leader");
	const cards = cyberpunkSampleDecks[faction].concat(cyberpunkSpecialPackage)
		.map(([name, count]) => {
			const index = card_dict.findIndex(card => card.name === name &&
				card.row !== "leader" &&
				(card.deck === faction || ["neutral", "special", "weather"].includes(card.deck)));
			if (index < 0) throw new Error(`Missing card "${name}" in ${faction} sample deck`);
			return [index, count];
		});
	const deck = { faction, leader, cards };
	cyberpunk_default_decks[faction] = JSON.stringify(deck);
	premade_deck.push(cyberpunk_default_decks[faction]);
});
