"use strict";

/**
 * Star Wars integration layer. Loaded after nightcity.js (reuses shared helpers).
 */

const starwars_default_decks = {};
const swIndices = { units: {}, leaders: {}, specials: {}, token: -1 };
const swFactionKeys = {
	rebels: "sw_rebels",
	empire: "sw_empire",
	clones: "sw_clones",
	hunters: "sw_hunters",
	droids: "sw_droids"
};
const swLeaderKeyMap = {
	playSpecial: "play_special",
	rowBuff: "row_buff",
	rowCleave: "row_cleave",
	tutor: "tutor",
	peekHand: "peek_hand"
};

const swUnitArt = {
	// Rebels
	"Luke Skywalker": "img/lg/sw_rebels_luke_skywalker.jpg",
	"Obi-Wan Kenobi": "img/lg/sw_rebels_obi_wan_kenobi.jpg",
	"Anakin Skywalker": "img/lg/sw_rebels_anakin_skywalker.jpg",
	"Padmé Amidala": "img/lg/sw_rebels_padme_amidala.jpg",
	"Lando Calrissian": "img/lg/sw_rebels_lando_calrissian.jpg",
	"Bail Organa": "img/lg/sw_rebels_bail_organa.jpg",
	"Jar Jar Binks": "img/lg/sw_rebels_jar_jar_binks.jpg",
	"2-1B Medical Droid": "img/lg/sw_rebels_21b_medical_droid.jpg",
	"Barriss Offee": "img/lg/sw_rebels_barriss_offee.jpg",
	"Logray": "img/lg/sw_rebels_logray.jpg",
	"Han Solo": "img/lg/sw_rebels_han_solo.jpg",
	"Chewbacca": "img/lg/sw_rebels_chewbacca.jpg",
	"Wedge Antilles": "img/lg/sw_rebels_wedge_antilles.jpg",
	"Biggs Darklighter": "img/lg/sw_rebels_biggs_darklighter.jpg",
	"Wicket W. Warrick": "img/lg/sw_rebels_wicket_w_warrick.jpg",
	"Admiral Ackbar": "img/lg/sw_rebels_admiral_ackbar.jpg",
	"Kit Fisto": "img/lg/sw_rebels_kit_fisto.jpg",
	"Qui-Gon Jinn": "img/lg/sw_rebels_qui_gon_jinn.jpg",
	"Ki-Adi-Mundi": "img/lg/sw_rebels_ki_adi_mundi.jpg",
	"Plo Koon": "img/lg/sw_rebels_plo_koon.jpg",
	"Red Squadron": "img/lg/sw_rebels_red_squadron.jpg",
	"Rogue Squadron": "img/lg/sw_rebels_rouge_squadron.jpg",
	// Empire
	"Darth Vader": "img/lg/sw_empire_darth_vader.jpg",
	"Darth Maul": "img/lg/sw_empire_darth_maul.jpg",
	"Count Dooku": "img/lg/sw_empire_count_dooku.jpg",
	"Asajj Ventress": "img/lg/sw_empire_asajj_ventress.jpg",
	"Nute Gunray": "img/lg/sw_empire_nute_gunray.jpg",
	"Moff Jerjerrod": "img/lg/sw_empire_moff_jerjerrod.jpg",
	"Viper Probe Droid": "img/lg/sw_empire_viper_probe_droid.jpg",
	"Mother Talzin": "img/lg/sw_empire_mother_talzin.jpg",
	"Cornelius Evazan": "img/lg/sw_empire_cornelius_evazan.jpg",
	"Seventh Sister": "img/lg/sw_empire_seventh_sister.jpg",
	"Stormtrooper": "img/lg/sw_empire_stormtrooper.jpg",
	"TIE Fighter": "img/lg/sw_empire_tie_fighter.jpg",
	"Admiral Ozzel": "img/lg/sw_empire_admiral_ozzel.jpg",
	"Captain Needa": "img/lg/sw_empire_captain_needa.jpg",
	"Admiral Motti": "img/lg/sw_empire_admiral_motti.jpg",
	"Biker Scout": "img/lg/sw_empire_biker_scout.jpg",
	"AT-ST Walker": "img/lg/sw_empire_at_st_walker.jpg",
	"Emperor's Royal Guard": "img/lg/sw_empire_emperors_royal_guard.jpg",
	"Snowtrooper": "img/lg/sw_empire_snowtrooper.jpg",
	// Clones
	"Captain Rex": "img/lg/sw_clones_captain_rex.jpg",
	"Commander Cody": "img/lg/sw_clones_commander_cody.jpg",
	"Fives": "img/lg/sw_clones_fives.jpg",
	"Kix": "img/lg/sw_clones_kix.jpg",
	"Echo": "img/lg/sw_clones_echo.jpg",
	"Commander Neyo": "img/lg/sw_clones_commander_neyo.jpg",
	"Commander Gregor": "img/lg/sw_clones_commander_gregor.jpg",
	"Ahsoka Tano": "img/lg/sw_clones_ahsoka_tano.jpg",
	"Nala Se": "img/lg/sw_clones_nala_se.jpg",
	"Tup": "img/lg/sw_clones_tup.jpg",
	"501st Trooper": "img/lg/sw_clones_501st_trooper.jpg",
	"212th Trooper": "img/lg/sw_clones_212th_trooper.jpg",
	"Wrecker": "img/lg/sw_clones_wrecker.jpg",
	"Jesse": "img/lg/sw_clones_jesse.jpg",
	"Hardcase": "img/lg/sw_clones_hardcase.jpg",
	"Hunter": "img/lg/sw_clones_hunter.jpg",
	"Tech": "img/lg/sw_clones_tech.jpg",
	"Crosshair": "img/lg/sw_clones_crosshair.jpg",
	// Hunters
	"Boba Fett": "img/lg/sw_hunters_boba_fett.jpg",
	"Din Djarin": "img/lg/sw_hunters_din_djarin.jpg",
	"Jango Fett": "img/lg/sw_hunters_jango_fett.jpg",
	"Cad Bane": "img/lg/sw_hunters_cad_bane.jpg",
	"Zam Wesell": "img/lg/sw_hunters_zam_wesell.jpg",
	"Greedo": "img/lg/sw_hunters_greedo.jpg",
	"Toro Calican": "img/lg/sw_hunters_toro_calican.jpg",
	"IG-11": "img/lg/sw_hunters_ig11.jpg",
	"Migs Mayfeld": "img/lg/sw_hunters_migs_mayfeld.jpg",
	"Cassie Cryar": "img/lg/sw_hunters_cassie_cryar.jpg",
	"Zuckuss": "img/lg/sw_hunters_zuckuss.jpg",
	"4-LOM": "img/lg/sw_hunters_4lom.jpg",
	"Greef Karga": "img/lg/sw_hunters_greef_karga.jpg",
	"Cara Dune": "img/lg/sw_hunters_cara_dune.jpg",
	"Embo": "img/lg/sw_hunters_embo.jpg",
	"Moralo Eval": "img/lg/sw_hunters_moralo_eval.jpg",
	"Latts Razzi": "img/lg/sw_hunters_latts_razzi.jpg",
	"Beilert Valance": "img/lg/sw_hunters_beilert_valance.jpg",
	"Aurra Sing": "img/lg/sw_hunters_aurra_sing.jpg",
	"Ketsu Onyo": "img/lg/sw_hunters_ketsu_onyo.jpg",
	"Durge": "img/lg/sw_hunters_durge.jpg",
	"Castas": "img/lg/sw_hunters_castas.jpg",
	// Droids
	"R2-D2": "img/lg/sw_droids_r2d2.jpg",
	"General Grievous": "img/lg/sw_droids_general_grievous.jpg",
	"Death Star": "img/lg/sw_droids_death_star.jpg",
	"FX-7 Medical Droid": "img/lg/sw_droids_fx7_medical_droid.jpg",
	"BB-8": "img/lg/sw_droids_bb8.jpg",
	"R5-D4": "img/lg/sw_droids_r5d4.jpg",
	"Pit Droid": "img/lg/sw_droids_pit_droid.jpg",
	"Chopper": "img/lg/sw_droids_chopper.jpg",
	"R4-P17": "img/lg/sw_droids_r4p17.jpg",
	"Gonk Droid": "img/lg/sw_droids_gonk_droid.jpg",
	"B1 Battle Droid": "img/lg/sw_droids_b1_battle_droid.jpg",
	"B2 Super Battle Droid": "img/lg/sw_droids_b2_battle_droid.jpg",
	"Destroyer Droid": "img/lg/sw_droids_destroyer_droid.jpg",
	"Mouse Droid": "img/lg/sw_droids_mouse_droid.jpg",
	"TC-14": "img/lg/sw_droids_tc14.jpg",
	"AT-RT": "img/lg/sw_droids_at_rt.jpg",
	"Hailfire Droid": "img/lg/sw_droids_hailfire_droid.jpg",
	"AAT Tank": "img/lg/sw_droids_aat_tank.jpg",
	"MTT Transport": "img/lg/sw_droids_mtt_transport.jpg",
	// Neutrals
	"Jabba the Hutt": "img/lg/sw_neutral_jabba_the_hutt.jpg",
	"Millennium Falcon": "img/lg/sw_neutral_millennium_falcon.jpg",
	"Rancor": "img/lg/sw_neutral_rancor.jpg",
	"Wampa": "img/lg/sw_neutral_wampa.jpg",
	"Dexter Jettster": "img/lg/sw_neutral_dexter_jettster.jpg",
	"Tauntaun": "img/lg/sw_neutral_tauntaun.jpg",
	"Dewback": "img/lg/sw_neutral_dewback.jpg",
	"Max Rebo Band": "img/lg/sw_neutral_max_rebo_band.jpg"
};

const swLeaderArt = {
	"Yoda": "img/lg/sw_rebels_yoda_lr.jpg",
	"Leia Organa": "img/lg/sw_rebels_leia_organa_lr.jpg",
	"Mace Windu": "img/lg/sw_rebels_mace_windu_lr.jpg",
	"Mon Mothma": "img/lg/sw_rebels_mon_mothma_lr.jpg",
	"Emperor Palpatine": "img/lg/sw_empire_emperor_palpatine_lr.jpg",
	"Grand Moff Tarkin": "img/lg/sw_empire_grand_moff_tarkin_lr.jpg",
	"Admiral Piett": "img/lg/sw_empire_admiral_piett_lr.jpg",
	"General Veers": "img/lg/sw_empire_general_veers_lr.jpg",
	"Commander Wolffe": "img/lg/sw_clones_commander_wolffe_lr.jpg",
	"Commander Gree": "img/lg/sw_clones_commander_gree_lr.jpg",
	"Commander Bly": "img/lg/sw_clones_commander_bly_lr.jpg",
	"Commander Fox": "img/lg/sw_clones_commander_fox_lr.jpg",
	"Bossk": "img/lg/sw_hunters_bossk_lr.jpg",
	"Dengar": "img/lg/sw_hunters_dengar_lr.jpg",
	"Fennec Shand": "img/lg/sw_hunters_fennec_shand_lr.jpg",
	"Jabba the Hutt": "img/lg/sw_hunters_jabba_the_hutt_lr.jpg",
	"C-3PO": "img/lg/sw_droids_C3PO_lr.jpg",
	"IG-88": "img/lg/sw_droids_IG88_lr.jpg",
	"K-2SO": "img/lg/sw_droids_K2SO_lr.jpg",
	"OOM-9": "img/lg/sw_droids_OOM9_lr.jpg"
};

const swSpecialArt = {
	"Mind Trick": "img/lg/sw_weather_mind_trick.jpg",
	"Rally Cry": "img/lg/sw_weather_rally_cry.jpg",
	"Superlaser": "img/lg/sw_weather_superlaser.jpg",
	"Sandstorm": "img/lg/sw_weather_sandstorm.jpg",
	"Asteroid Field": "img/lg/sw_weather_asteroid_field.jpg",
	"Ion Storm": "img/lg/sw_weather_ion_storm.jpg",
	"Clear Skies": "img/lg/sw_weather_clear_skies.jpg"
};

const swFactionAssets = {
	rebels: {
		emblem: "img/icons/deck_logo_sw_rebels.png",
		back: "img/icons/deck_back_sw_rebels.png",
		art: "img/icons/deck_back_sw_rebels.png"
	},
	empire: {
		emblem: "img/icons/deck_logo_sw_empire.png",
		back: "img/icons/deck_back_sw_empire.png",
		art: "img/icons/deck_back_sw_empire.png"
	},
	clones: {
		emblem: "img/icons/deck_logo_sw_clones.png",
		back: "img/icons/deck_back_sw_clones.png",
		art: "img/icons/deck_back_sw_clones.png"
	},
	hunters: {
		emblem: "img/icons/deck_logo_sw_hunters.png",
		back: "img/icons/deck_back_sw_hunters.png",
		art: "img/icons/deck_back_sw_hunters.png"
	},
	droids: {
		emblem: "img/icons/deck_logo_sw_droids.png",
		back: "img/icons/deck_back_sw_droids.png",
		art: "img/icons/deck_back_sw_droids.png"
	}
};

function swIsSW(card) {
	return !!card && !!card.tags && card.tags.includes("starwars");
}
function swModeActive(card) {
	const player = card && (card.holder || card.owner);
	return !!player && !!player.deck && factions[player.deck.faction]?.group === "starwars";
}
function swIsOrdinary(card) {
	return !!card && card.isResurrectableUnit && card.isResurrectableUnit() && !card.abilities.includes("spy");
}
function swSideRows(player) {
	return player === player_me ? board.row.slice(3) : board.row.slice(0, 3);
}
function swSideUnits(player, predicate = () => true) {
	return swSideRows(player).flatMap(row => row.cards.filter(card => predicate(card)));
}
function swGroupKey(card) {
	if (!swIsSW(card) && !swModeActive(card)) return null;
	if (card.swPairWith) return "swpair:" + [card.name, card.swPairWith].sort().join("|");
	return null;
}
function swBondCount(card) {
	const key = swGroupKey(card);
	if (!key) return 0;
	return swSideUnits(card.holder, c => swGroupKey(c) === key).length;
}
function swMoraleBonus(card, row) {
	if (!row) return 0;
	const moraleCards = row.cards.filter(c => c.abilities && c.abilities.includes("morale"));
	let bonus = 0;
	for (const c of moraleCards) {
		if (c === card) continue;
		bonus += (c.holder?.deck?.faction === "sw_rebels") ? 2 : 1;
	}
	return bonus;
}
function swScoreCard(card) {
	const base = Number(card.basePower) || 0;
	const damage = Number(card.damage) || 0;
	const dynamicBonus = Number(card.dynamicBonus) || 0;
	const abilities = card.abilities || [];
	let total = Math.max(0, base - damage);
	if (card.hero) return Math.max(0, total + dynamicBonus);
	const row = board.row.find(r => r.cards.includes(card));
	const weather = !!row && row.effects.weather && !row.effects.ignoreEffects;
	if (weather) {
		const floor2 = card.holder?.deck?.faction === "sw_empire";
		total = floor2 ? 2 : 1;
	}
	if (game.doubleSpyPower && abilities.includes("spy")) total *= 2;
	const pairCount = swBondCount(card);
	if (pairCount >= 2) total *= 2;
	if (abilities.includes("bond")) {
		const rowBond = row ? (row.effects.bond[`${card.id()}:${card.holder.tag}`] || 0) : 0;
		total *= Math.max(1, rowBond);
	}
	total += dynamicBonus;
	total += swMoraleBonus(card, row);
	if (row) {
		const horn = row.effects.horn - (abilities.includes("horn") ? 1 : 0);
		if (horn > 0) total *= 2;
	}
	return Math.max(0, total);
}
function swRefreshRow(row) {
	if (row) row.updateScore();
}
function swRefreshAll() {
	if (typeof board === "undefined") return;
	board.row.forEach(r => r.updateScore());
}

function swAddCard(data) {
	const filename = data.filename || (data.artwork ? data.artwork.replace("img/lg/", "img/sm/") : "");
	card_dict.push(Object.assign({
		strength: "0", row: "close", ability: "", filename, count: 1,
		tags: ["starwars"], collection: "starwars"
	}, data));
	return card_dict.length - 1;
}

function swRegisterAbility(key, name, description, effects = {}, icon) {
	const merged = Object.assign({}, effects);
	if (icon) merged.icon = icon;
	cyberRegisterAbility(key, name, description, merged);
}

async function swFinishSpecial(card, row) {
	if (!card || !row) return;
	if (row.cards.includes(card) || row.special === card) await board.toGrave(card, row);
}
async function swDestroy(cards) {
	await Promise.all(cards.map(async card => {
		await card.animate("scorch", true, false);
		const row = board.row.find(r => r.cards.includes(card));
		if (row) await board.toGrave(card, row);
	}));
}
function swPower(card) {
	return swScoreCard(card);
}
async function swChooseOwnRow(player, card) {
	const rows = swSideRows(player).filter(row => row.cards.some(c => swIsOrdinary(c)));
	if (rows.length === 0) return swSideRows(player)[0];
	if (player.controller instanceof ControllerAI) {
		return rows.reduce((best, row) => row.cards.length > best.cards.length ? row : best, rows[0]);
	}
	const chosen = await ui.waitForRowSelection(card);
	return rows.includes(chosen) ? chosen : rows[0];
}
async function swChooseSideUnit(player, title, predicate) {
	const wrapper = { cards: swSideUnits(player, predicate) };
	if (!wrapper.cards.length) return null;
	let chosen = null;
	await ui.queueCarousel(wrapper, 1, (container, index) => {
		chosen = container.cards[index];
	}, () => true, false, true, title);
	return chosen;
}
async function swDiscard(player, count) {
	for (let i = 0; i < count && player.hand.cards.length; i++) {
		await ui.queueCarousel(player.hand, 1, async (hand, index) => {
			const card = hand.cards[index];
			if (card) await board.toGrave(card, hand);
		}, () => true, false, true, "Discard a card");
	}
}
async function swDrawFromDeck(player, predicate, title) {
	let chosen = null;
	await ui.queueCarousel(player.deck, 1, (deck, index) => {
		chosen = deck.cards[index];
	}, predicate, false, true, title);
	if (chosen) await board.toHand(chosen, player.deck);
}
async function swReplayFromDeck(player, name) {
	let source = player.deck;
	let card = source.findCard(c => c.name === name);
	if (!card) { source = player.hand; card = source.findCard(c => c.name === name); }
	if (!card) { source = player.grave; card = source.findCard(c => c.name === name); }
	if (!card) { // Not in this deck (typical in Draft): the leader supplies the card.
		source = undefined;
		card = new Card(card_dict[swIndices.specials[name]], player); }
	const row = board.getRow(card, card.row === "agile" ? "close" : card.row, player);
	await board.moveTo(card, row, source);
}

/* Abilities */

swRegisterAbility("sw_pair", "Pair", "When both characters are on your side, each has x2 power.", {}, "bond");

swRegisterAbility("sw_cleaver", "Cleave",
	"On entry, if the opponent's ordinary units in this row total at least 10, destroy the strongest of them.",
	{ placed: async (card, row) => {
		const enemyRow = board.getRow(card, row.type, card.holder.opponent());
		const ordinary = enemyRow.cards.filter(c => c.isUnit() && !c.hero);
		const total = ordinary.reduce((sum, c) => sum + swPower(c), 0);
		if (total < 10 || !ordinary.length) return;
		const max = Math.max(...ordinary.map(swPower));
		await swDestroy(ordinary.filter(c => swPower(c) === max));
	} }, "scorch");

swRegisterAbility("sw_mind_trick", "Mind Trick",
	"Swap an ordinary unit on your side (including a Spy) back to your hand.",
	{ placed: async (card, row) => {
		const player = card.owner || card.holder;
		const target = await swChooseSideUnit(player, "Choose a unit to swap",
			c => (swIsOrdinary(c) || c.abilities.includes("spy")) && c !== card);
		if (!target) { await swFinishSpecial(card, row); return; }
		const targetRow = board.row.find(r => r.cards.includes(target));
		target.holder = player;
		target.owner = player;
		target.fromMedic = false;
		await board.toHand(target, targetRow);
		const token = new Card(card_dict[swIndices.token], player);
		await board.moveTo(token, targetRow);
		await swFinishSpecial(card, row);
	} }, "decoy");

swRegisterAbility("sw_rally_cry", "Rally Cry",
	"x2 to ordinary units in your row until the end of the round.",
	{ placed: async (card, row) => {
		const player = card.owner || card.holder;
		const target = swSideRows(player).includes(row) ? row : await swChooseOwnRow(player, card);
		if (target) {
			target.effects.horn++;
			target.updateScore();
			game.roundEnd.push(() => {
				target.effects.horn = Math.max(0, target.effects.horn - 1);
				target.updateScore();
				return true;
			});
		}
		await swFinishSpecial(card, row);
	} }, "horn");

swRegisterAbility("sw_superlaser", "Superlaser",
	"Destroy the strongest ordinary units on the entire board.",
	{ placed: async (card, row) => {
		const units = scorchUnits();
		if (units.length) {
			const max = Math.max(...units.map(c => c.power));
			await swDestroy(units.filter(c => c.power === max));
		}
		await swFinishSpecial(card, row);
	} }, "scorch");

const swWeatherAbilityMap = {
	sw_sandstorm: "frost",
	sw_asteroid_field: "fog",
	sw_ion_storm: "rain",
	sw_clear_skies: "clear"
};
function swWeatherAbilities(card) {
	return (card?.abilities || []).map(a => swWeatherAbilityMap[a] || a);
}

function swRegisterRowEffect(cardName, key, description, icon) {
	swRegisterAbility(key, cardName, description, { placed: async (card) => {
		// handled by Weather container through mapped abilities
	} }, icon);
}
swRegisterRowEffect("Sandstorm", "sw_sandstorm", "Ordinary units in Close Combat on both sides have 1 power.", "frost");
swRegisterRowEffect("Asteroid Field", "sw_asteroid_field", "Ordinary units in Ranged on both sides have 1 power.", "fog");
swRegisterRowEffect("Ion Storm", "sw_ion_storm", "Ordinary units in Siege on both sides have 1 power.", "rain");
swRegisterAbility("sw_clear_skies", "Clear Skies", "Remove weather effects.", { placed: async (card, row) => {
	await weather.clearWeather();
	await swFinishSpecial(card, row);
} }, "clear");

/* Power icons for weather / special cards (used by gwent.js createCardElem and description panel) */
const swIconMap = {
	sw_mind_trick: "decoy",
	sw_rally_cry: "horn",
	sw_superlaser: "scorch",
	sw_sandstorm: "frost",
	sw_asteroid_field: "fog",
	sw_ion_storm: "rain",
	sw_clear_skies: "clear"
};
function swPowerIcon(card) {
	const key = (card.abilities || [])[0];
	return swIconMap[key] || ability_dict[key]?.icon || key;
}
// Make sure ability_dict itself also carries the icon, even if cyberRegisterAbility drops it.
for (const [key, icon] of Object.entries(swIconMap)) {
	if (ability_dict[key]) ability_dict[key].icon = icon;
}

/* Leaders */

function swLeader(key, name, description, activated, icon = "morale") {
	swRegisterAbility(key, name, description, { activated }, icon);
}
swLeader("sw_leader_play_special", "Play Special Card",
	"Play the named special card from your deck.",
	async (leader, player) => await swReplayFromDeck(player, leader.swSpecial), "spy");
swLeader("sw_leader_row_buff", "Row Buff",
	"x2 to ordinary units in the chosen row until the end of the round.",
	async (leader, player) => {
		const row = board.getRow(leader, leader.swRow, player);
		await row.leaderHorn();
	}, "horn");
swLeader("sw_leader_row_cleave", "Cleave Row",
	"If the opponent's ordinary units in the chosen row total at least 10, destroy the strongest of them.",
	async (leader, player) => {
		const row = board.getRow(leader, leader.swRow, player.opponent());
		const units = row.cards.filter(c => c.isUnit() && !c.hero);
		const total = units.reduce((sum, c) => sum + swPower(c), 0);
		if (total < 10 || !units.length) return;
		const max = Math.max(...units.map(swPower));
		await swDestroy(units.filter(c => swPower(c) === max));
	}, "scorch");
swLeader("sw_leader_tutor", "Tutor",
	"Discard 2 cards, then take any 1 card from your deck and shuffle your deck.",
	async (leader, player) => {
		await swDiscard(player, 2);
		await swDrawFromDeck(player, () => true, "Take 1 card from your deck");
		const shuffled = cyberShuffle(player.deck.cards);
		player.deck.cards.splice(0, player.deck.cards.length, ...shuffled);
		player.deck.resize();
	}, "draw");
swLeader("sw_leader_peek_hand", "Peek Hand",
	"Look at 3 random cards in your opponent's hand.",
	async (leader, player) => {
		if (player.controller instanceof ControllerAI) return;
		const cards = player.opponent().hand.findCardsRandom(() => true, 3);
		await ui.popup("OK", () => {}, null, () => {}, "Opponent's hand",
			cards.length ? cards.map(c => c.name).join(", ") : "Your opponent has no cards in hand.");
	}, "spy");

/* Cards */

function swCardRow(row) {
	return row === "close|ranged" ? "agile" : row;
}

for (const [key, faction] of Object.entries(swFactions)) {
	swIndices.leaders[key] = [];
	for (const leader of faction.leaders) {
		const index = swAddCard({
			name: leader.name,
			deck: swFactionKeys[key],
			row: "leader",
			ability: "sw_leader_" + (swLeaderKeyMap[leader.key] || leader.key),
			artwork: swLeaderArt[leader.name] || "",
			count: 1,
			tags: ["starwars", "leader"],
			description: leader.description,
			swSpecial: leader.value,
			swRow: leader.value
		});
		swIndices.leaders[key].push(index);
	}
	swIndices.units[key] = [];
	for (const [name, power, row, abilityList, copies] of faction.units) {
		const abilities = String(abilityList).split(",").filter(Boolean);
		const ability = [];
		let pairWith = null;
		for (const raw of abilities) {
			if (raw.startsWith("pair:")) {
				pairWith = raw.substring(5);
				ability.push("sw_pair");
			} else if (raw === "scorch") {
				ability.push("sw_cleaver");
			} else if (raw === "agile") {
				// stored in row
			} else {
				ability.push(raw);
			}
		}
		const data = {
			name,
			deck: swFactionKeys[key],
			strength: String(power),
			row: swCardRow(row),
			ability: ability.join(" "),
			artwork: swUnitArt[name] || "",
			count: copies,
			tags: ["starwars"]
		};
		if (pairWith) data.swPairWith = pairWith;
		const index = swAddCard(data);
		for (let i = 0; i < copies; i++) swIndices.units[key].push(index);
	}
}

// Specials / weather
for (const [name, info] of Object.entries(swSpecialCards)) {
	const isWeather = !!info.row || name === "Clear Skies";
	const index = swAddCard({
		name,
		deck: isWeather ? "weather" : "special",
		strength: "0",
		row: isWeather ? "weather" : "special",
		ability: "sw_" + (name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")),
		artwork: swSpecialArt[name] || "",
		count: info.count,
		tags: ["starwars", isWeather ? "weather" : "special"]
	});
	swIndices.specials[name] = index;
}

// Neutral units
for (const [name, power, row, abilityList, copies] of swNeutralUnits) {
	const abilities = String(abilityList).split(",").filter(Boolean);
	const ability = [];
	for (const raw of abilities) {
		if (raw === "scorch") ability.push("sw_cleaver");
		else if (raw === "agile") { /* row */ }
		else ability.push(raw);
	}
	swAddCard({
		name,
		deck: "neutral",
		strength: String(power),
		row: swCardRow(row),
		ability: ability.join(" "),
		artwork: swUnitArt[name] || "",
		count: copies,
		tags: ["starwars", "neutral"]
	});
}

// Token for Mind Trick
swIndices.token = swAddCard({
	name: "Mind Trick Token",
	deck: "special",
	strength: "0",
	row: "close",
	ability: "",
	artwork: swSpecialArt["Mind Trick"] || "",
	count: 0,
	tags: ["starwars", "token"]
});

/* Factions */

function swEmblem(key) { return swFactionAssets[key].emblem; }
function swFactionArt(key) { return swFactionAssets[key].art; }
function swDeckBack(key) { return swFactionAssets[key].back; }

factions.sw_rebels = {
	name: swFactions.rebels.name,
	description: swFactions.rebels.perk + " " + swFactions.rebels.style,
	group: "starwars", initials: "R", emblem: swEmblem("rebels"),
	factionArt: swFactionArt("rebels"), deckBack: swDeckBack("rebels")
};

factions.sw_empire = {
	name: swFactions.empire.name,
	description: swFactions.empire.perk + " " + swFactions.empire.style,
	group: "starwars", initials: "E", emblem: swEmblem("empire"),
	factionArt: swFactionArt("empire"), deckBack: swDeckBack("empire")
};

factions.sw_clones = {
	name: swFactions.clones.name,
	description: swFactions.clones.perk + " " + swFactions.clones.style,
	group: "starwars", initials: "C", emblem: swEmblem("clones"),
	factionArt: swFactionArt("clones"), deckBack: swDeckBack("clones"),
	factionAbility: player => game.gameStart.push(async () => {
		player._swBrotherhoodUsed = false;
		return true;
	})
};

factions.sw_hunters = {
	name: swFactions.hunters.name,
	description: swFactions.hunters.perk + " " + swFactions.hunters.style,
	group: "starwars", initials: "H", emblem: swEmblem("hunters"),
	factionArt: swFactionArt("hunters"), deckBack: swDeckBack("hunters"),
	factionAbility: player => game.gameStart.push(async () => {
		player._swSpyContractUsed = false;
		return true;
	})
};

factions.sw_droids = {
	name: swFactions.droids.name,
	description: swFactions.droids.perk + " " + swFactions.droids.style,
	group: "starwars", initials: "D", emblem: swEmblem("droids"),
	factionArt: swFactionArt("droids"), deckBack: swDeckBack("droids"),
	factionAbility: player => game.roundStart.push(async () => {
		if (game.roundCount !== 2 && game.roundCount !== 3) return false;
		const currPlayer = game.currPlayer;
		game.currPlayer = player;
		await ui.notification("skellige-" + player.tag, 1200);
		const units = player.grave.findCardsRandom(c => c.isResurrectableUnit() && !c.abilities.includes("spy") && (Number(c.basePower) || 0) <= 3, 1);
		if (units.length) await board.toRow(units[0], player.grave);
		game.currPlayer = currPlayer;
		return true;
	})
};

/* Default decks */

for (const [key] of Object.entries(swFactions)) {
	const counts = {};
	for (const i of swIndices.units[key]) counts[i] = (counts[i] || 0) + 1;
	for (const [name, info] of Object.entries(swSpecialCards))
		counts[swIndices.specials[name]] = info.count;
	const cards = Object.entries(counts).map(([i, count]) => [Number(i), count]);
	const leader = swIndices.leaders[key][0];
	const deckJSON = JSON.stringify({ faction: swFactionKeys[key], leader, cards });
	premade_deck.push(deckJSON);
	starwars_default_decks[swFactionKeys[key]] = deckJSON;
	starwars_default_decks[key] = deckJSON;
}

/* AI helpers (used by ControllerAI in gwent.js) */

function swAIWeightWeather(card, weatherKey) {
	const controller = card.holder && card.holder.controller;
	if (controller && typeof controller.weightWeather === "function")
		return controller.weightWeather({ abilities: [weatherKey], row: "weather" });
	return 0;
}

function swAIWeightSpecial(card) {
	const key = (card.abilities || [])[0];
	const myRows = swSideRows(card.holder);
	switch (key) {
		case "sw_mind_trick":
			// Never burn the card when there is nothing to swap.
			return swSideUnits(card.holder,
				c => swIsOrdinary(c) || c.abilities.includes("spy")).length ? 25 : 0;
		case "sw_rally_cry":
			return myRows.some(r => r.cards.some(swIsOrdinary)) ? 18 : 0;
		case "sw_superlaser": {
			const units = board.row.flatMap(r => r.cards.filter(swIsOrdinary));
			return units.length ? 12 + Math.max(...units.map(swPower)) : 0;
		}
		case "sw_sandstorm":
			return swAIWeightWeather(card, "frost");
		case "sw_asteroid_field":
			return swAIWeightWeather(card, "fog");
		case "sw_ion_storm":
			return swAIWeightWeather(card, "rain");
		case "sw_clear_skies":
			return swAIWeightWeather(card, "clear");
		default:
			return 0;
	}
}
