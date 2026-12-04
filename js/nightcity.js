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
	peekDeck: "peek_deck", cancelLeader: "cancel",
	weatherOrClear: "weather_or_clear", reviveRandom: "revive_random"
};
// GDD row names → engine row names.
const ncRowMap = { street: "close", fire: "ranged", net: "siege", "street|fire": "agile" };

// Artwork supplied for the first finished faction (Crew).
// Large art uses lower-case file names as published in img/lg; the six small
// derivatives in img/sm kept the original upper-case names. Both paths are
// listed explicitly so case-sensitive hosts (GitHub Pages) resolve them.
const ncCrewArt = {
	"V": "img/lg/nc_crew_v.jpg",
	"Johnny Silverhand": "img/lg/nc_crew_johnny_silverhand.jpg",
	"Panam Palmer": "img/lg/nc_crew_panam_palmer.jpg",
	"Judy Álvarez": "img/lg/nc_crew_judy_alvarez.jpg",
	"Evelyn Parker": "img/lg/nc_crew_evelyn_parker.jpg",
	"Nix": "img/lg/nc_crew_nix.jpg",
	"T-Bug": "img/lg/nc_crew_tbug.jpg",
	"Viktor Vektor": "img/lg/nc_crew_viktor_vektor.jpg",
	"Mama Welles": "img/lg/nc_crew_mama_welles.jpg",
	"Misty Olszewski": "img/lg/nc_crew_misty_olszewski.jpg",
	"Mitch Anderson": "img/lg/nc_crew_mitch_anderson.jpg",
	"Cassidy": "img/lg/nc_crew_cassidy.jpg",
	"Denny": "img/lg/nc_crew_denny.jpg",
	"Henry": "img/lg/nc_crew_henry.jpg",
	"Kerry Eurodyne": "img/lg/nc_crew_kerry_eurodyne.jpg",
	"Carol": "img/lg/nc_crew_carol.jpg",
	"Claire Russell": "img/lg/nc_crew_claire_russell.jpg",
	"River Ward": "img/lg/nc_crew_river_ward.jpg",
	"Jackie Welles": "img/lg/nc_crew_jackie_welles.jpg",
	"Solomon Reed": "img/lg/nc_crew_solomon_reed.jpg",
	"Saul Bright": "img/lg/nc_crew_saul_bright.jpg",
	"Alex Xenakis": "img/lg/nc_crew_alex_xenakis.jpg"
};
const ncCrewArtSmall = {
	"V": "img/sm/nc_crew_V.jpg",
	"Nix": "img/sm/nc_crew_Nix.jpg",
	"Cassidy": "img/sm/nc_crew_Cassidy.jpg",
	"Denny": "img/sm/nc_crew_Denny.jpg",
	"Henry": "img/sm/nc_crew_Henry.jpg",
	"Carol": "img/sm/nc_crew_Carol.jpg"
};

// Artwork supplied for the Edgerunners faction.
const ncEdgerunnersArt = {
	"David Martinez": "img/lg/nc_edgerunners_david_martinez.jpg",
	"Lucy": "img/lg/nc_edgerunners_lucy.jpg",
	"Weak": "img/lg/nc_edgerunners_weak.jpg",
	"Talia": "img/lg/nc_edgerunners_talia.jpg",
	"Kiwi": "img/lg/nc_edgerunners_kiwi.jpg",
	"Kitano": "img/lg/nc_edgerunners_kitano.jpg",
	"Roman Carax": "img/lg/nc_edgerunners_roman_carax.jpg",
	"Doc": "img/lg/nc_edgerunners_doc.jpg",
	"Gloria Martinez": "img/lg/nc_edgerunners_gloria_martinez.jpg",
	"Jessie": "img/lg/nc_edgerunners_jessie.jpg",
	"Rebecca": "img/lg/nc_edgerunners_rebecca.jpg",
	"Pilar": "img/lg/nc_edgerunners_pilar.jpg",
	"D": "img/lg/nc_edgerunners_d.jpg",
	"Omi": "img/lg/nc_edgerunners_omi.jpg",
	"Miguel": "img/lg/nc_edgerunners_miguel.jpg",
	"Emily": "img/lg/nc_edgerunners_emily.jpg",
	"Falco": "img/lg/nc_edgerunners_falco.jpg",
	"Meshuga": "img/lg/nc_edgerunners_mesuhga.jpg",
	"Dorio": "img/lg/nc_edgerunners_dorio.jpg",
	"Capri": "img/lg/nc_edgerunners_capri.jpg",
	"Katsuo Tanaka": "img/lg/nc_edgerunners_katsuo_tanaka.jpg",
	"Jimmy Kurosaki": "img/lg/nc_edgerunners_jimmy_kurosaki.jpg"
};

// Artwork supplied for the Corporations faction.
const ncCorpsArt = {
	"Adam Smasher": "img/lg/nc_corpo_adam_smasher.jpg",
	"Goro Takemura": "img/lg/nc_corpo_goro_takemura.jpg",
	"Sandayu Oda": "img/lg/nc_corpo_sandayu_oda.jpg",
	"Songbird": "img/lg/nc_corpo_songbird.jpg",
	"Anders Hellman": "img/lg/nc_corpo_anders_hellman.jpg",
	"Bryce Mosley": "img/lg/nc_corpo_bryce_mosley.jpg",
	"Hacked Corpo": "img/lg/nc_corpo_hacked_corpo.jpg",
	"Trauma Team Operatives": "img/lg/nc_corpo_trauma_team_operatives.jpg",
	"Field Operator": "img/lg/nc_corpo_field_operator.jpg",
	"Emergency Atlus": "img/lg/nc_corpo_emergency_atlus.jpg",
	"Corpo Security": "img/lg/nc_corpo_corpo_security.jpg",
	"MaxTac Squadron": "img/lg/nc_corpo_maxtac_squadron.jpg",
	"Meredith Stout": "img/lg/nc_corpo_meredith_stout.jpg",
	"Anthony Gilchrist": "img/lg/nc_corpo_anthony_gilchrist.jpg",
	"Susan Abernathy": "img/lg/nc_corpo_susan_abernathy.jpg",
	"Arthur Jenkins": "img/lg/nc_corpo_arthur_jenkins.jpg",
	"MaxTac Heavy": "img/lg/nc_corpo_maxtac_heavy.jpg",
	"Minotaur": "img/lg/nc_corpo_minotaur.jpg"
};

// Artwork supplied for the gangs faction.
const ncGangsArt = {
	"Kurt Hansen": "img/lg/nc_gangs_kurt_hansen.jpg",
	"Royce": "img/lg/nc_gangs_royce.jpg",
	"Placide": "img/lg/nc_gangs_placide.jpg",
	"Maman Brigitte": "img/lg/nc_gangs_maman_brigitte.jpg",
	"Jacked-In Voodoo Boy": "img/lg/nc_gangs_jacked_in_voodo_boy.jpg",
	"Pepe Najarro": "img/lg/nc_gangs_pepe_najarro.jpg",
	"Mox Inciters": "img/lg/nc_gangs_mox_inciters.jpg",
	"Sketchy Ripper": "img/lg/nc_gangs_sketchy_ripper.jpg",
	"Fingers": "img/lg/nc_gangs_fingers.jpg",
	"Heywood Ripperdoc": "img/lg/nc_gangs_heywood_ripperdoc.jpg",
	"Japantown Jonin": "img/lg/nc_gangs_japantown_jonin.jpg",
	"Valentino Guerrera": "img/lg/nc_gangs_valentino_guerrera.jpg",
	"Dum Dum": "img/lg/nc_gangs_dum_dum.jpg",
	"Susie Q": "img/lg/nc_gangs_susie_q.jpg",
	"Rita Wheeler": "img/lg/nc_gangs_rita_wheeler.jpg",
	"Ozob Bozo": "img/lg/nc_gangs_ozob_bozo.jpg",
	"Brick": "img/lg/nc_gangs_brick.jpg",
	"Animals Wrecker": "img/lg/nc_gangs_animals_wrecker.jpg"
};

// Artwork supplied for the Legends & Blackwall faction.
const ncLegendsArt = {
	"Morgan Blackhand": "img/lg/nc_legends_morgan_blackhand.jpg",
	"Alt Cunningham": "img/lg/nc_legends_alt_cunningham.jpg",
	"Rache Bartmoss": "img/lg/nc_legends_rache_bartmoss.jpg",
	"Spider Murphy": "img/lg/nc_legends_spider_murphy.jpg",
	"Lizzy Wizzy": "img/lg/nc_legends_lizzy_wizzy.jpg",
	"Pacifica Netrunner": "img/lg/nc_legends_pacifica_netrunner.jpg",
	"Sasha Yakovleva": "img/lg/nc_legends_sasha_yakovleva.jpg",
	"Nina Kraviz": "img/lg/nc_legends_nina_kraviz.jpg",
	"Cassius Ryder": "img/lg/nc_legends_cassius_ryder.jpg",
	"Charles Bucks": "img/lg/nc_legends_charles_bucks.jpg",
	"Octant": "img/lg/nc_legends_octant.jpg",
	"Psycho Squad": "img/lg/nc_legends_psycho_squad.jpg",
	"La Llorona": "img/lg/nc_legends_la_llorona.jpg",
	"Brendan": "img/lg/nc_legends_brendan.jpg",
	"Delamain": "img/lg/nc_legends_delamain.jpg",
	"Santiago": "img/lg/nc_legends_santiago.jpg",
	"Skippy": "img/lg/nc_legends_skippy.jpg",
	"Swordwise Huscle": "img/lg/nc_legends_swordwise_huscle.jpg",
	"Secondhand Bombus": "img/lg/nc_legends_secondhand_bombus.jpg"
};

// Leader card artwork (suffix _lr). Falls back to the SVG placeholder.
const ncLeaderArtMap = {
	"Rogue Amendiares": "img/lg/nc_crew_rogue_amendiares_lr.jpg",
	"Regina Jones": "img/lg/nc_crew_regina_jones_lr.jpg",
	"Mr. Hands": "img/lg/nc_crew_mr_hands_lr.jpg",
	"Dexter DeShawn": "img/lg/nc_crew_dexter_deshawn_lr.jpg",
	"Maine": "img/lg/nc_edgerunners_maine_lr.jpg",
	"Faraday": "img/lg/nc_edgerunners_faraday_lr.jpg",
	"Avida": "img/lg/nc_edgerunners_avida_lr.jpg",
	"Kiril": "img/lg/nc_edgerunners_kiril_lr.jpg",
	"Saburo Arasaka": "img/lg/nc_corpo_saburo_arasaka_lr.jpg",
	"Rosalind Myers": "img/lg/nc_corpo_rosalind_myers_lr.jpg",
	"Yorinobu Arasaka": "img/lg/nc_corpo_yorinobu_arasaka_lr.jpg",
	"Hanako Arasaka": "img/lg/nc_corpo_hanako_arasaka_lr.jpg",
	"Sasquatch": "img/lg/nc_gangs_sasquatch_lr.jpg",
	"Jotaro Shobo": "img/lg/nc_gangs_jotaro_shobo_lr.jpg",
	"Padre": "img/lg/nc_gangs_padre_lr.jpg",
	"Wakako Okada": "img/lg/nc_gangs_wakako_okada_lr.jpg",
	"Richard Night": "img/lg/nc_legends_richard_night_lr.jpg",
	"Mr. Blue Eyes": "img/lg/nc_legends_mr_blue_eyes_lr.jpg",
	"Garry the Prophet": "img/lg/nc_legends_gary_the_prophet_lr.jpg",
	"Nancy Hartley": "img/lg/nc_legends_nancy_hartley_lr.jpg",
	"Geralt of Rivia": "img/lg/neutral_geralt.jpg",
	"Dandelion": "img/lg/neutral_dandelion.jpg",
	"Zoltan Chivay": "img/lg/neutral_zoltan.jpg",
	"Vincent Meis": "img/lg/realms_vernon.jpg"
};

// Witcher 1 "Brothel" deck artwork (w1_brothel_*.png).
const ncBrothelArt = {
	"Triss Merigold": "img/lg/w1_brothel_triss_merigold.png",
	"Shani": "img/lg/w1_brothel_triss_shani.png",
	"Lady of the Lake": "img/lg/w1_brothel_lady_of_the_lake.png",
	"Queen of the Night": "img/lg/w1_brothel_queen_of_the_night.png",
	"Princess Adda": "img/lg/w1_brothel_princess_adda.png",
	"Abigail": "img/lg/w1_brothel_abigail.png",
	"Toruviel": "img/lg/w1_brothel_toruviel.png",
	"White Rayla": "img/lg/w1_brothel_white_rayla.png",
	"Vesna Hood": "img/lg/w1_brothel_vesna_hood.png",
	"Morenn": "img/lg/w1_brothel_morenn.png",
	"Sabrina Glevissig": "img/lg/w1_brothel_sabrina_glevissig.png",
	"Blue-Eyed Lass": "img/lg/w1_brothel_blue_eyed_lass.png",
	"Rozalind Pankiera": "img/lg/w1_brothel_rozalind_pankiera.png",
	"Celina": "img/lg/w1_brothel_celina.png",
	"Elf": "img/lg/w1_brothel_elf.png",
	"Half-Elf": "img/lg/w1_brothel_half_elf.png",
	"Two Nurses": "img/lg/w1_brothel_two_nurses.png",
	"Gossip": "img/lg/w1_brothel_gossip.png",
	"Town Hall Clerk": "img/lg/w1_brothel_town_hall_clerk.png",
	"Noblewoman": "img/lg/w1_brothel_noblewoman.png",
	"Courtesans": "img/lg/w1_brothel_courtesans.png",
	"Peasant Woman (Outskirts)": "img/lg/w1_brothel_peasant_woman1.png",
	"Peasant Woman (Murky Waters)": "img/lg/w1_brothel_peasant_woman2.png",
	"Prostitutes": "img/lg/w1_brothel_prostitutes.png"
};
const ncBrothelLeaderArt = {
	"Geralt of Rivia": "img/lg/w1_brothel_geralt_of_rivia_lr.png",
	"Dandelion": "img/lg/w1_brothel_dandelion_lr.png",
	"Zoltan Chivay": "img/lg/w1_brothel_zoltan_chivay_lr.png",
	"Vincent Meis": "img/lg/w1_brothel_vincent_meis_lr.png"
};

// Real logos, card backs and faction art supplied for the active factions.
const ncFactionAssets = {
	crew: {
		emblem: "img/icons/deck_logo_nc_crew.png",
		back: "img/icons/deck_back_nc_crew.png",
		art: "img/lg/faction_nc_crew.jpg"
	},
	edgerunners: {
		emblem: "img/icons/deck_logo_nc_edgerunners.png",
		back: "img/icons/deck_back_nc_edgerunners.png",
		art: "img/icons/deck_back_nc_edgerunners.png"
	},
	corps: {
		emblem: "img/icons/deck_logo_nc_corpo.png",
		back: "img/icons/deck_back_nc_corpo.png",
		art: "img/icons/deck_back_nc_corpo.png"
	},
	gangs: {
		emblem: "img/icons/deck_logo_nc_gangs.png",
		back: "img/icons/deck_back_nc_gangs.png",
		art: "img/icons/deck_back_nc_gangs.png"
	},
	legends: {
		emblem: "img/icons/deck_logo_nc_legends.png",
		back: "img/icons/deck_back_nc_legends.png",
		art: "img/icons/deck_back_nc_legends.png"
	}
};

// Neutral and weather artwork added to the Night City collection.
const ncNeutralArt = {};
const ncSpecialArt = {
	"Take Control": "img/lg/nc_weather_take_control.jpg",
	"Adrenaline Converter": "img/lg/nc_weather_adrenaline_converter.jpg",
	"Cyberpsychosis": "img/lg/nc_weather_cyberpsychosis.jpg",
	"Towerfall": "img/lg/nc_weather_towerfall.jpg",
	"Synapse Burnout": "img/lg/nc_weather_synapse_burnout.jpg",
	"Memory Relapse": "img/lg/nc_weather_memory_relapse.jpg",
	"Peace Offering": "img/lg/nc_weather_peace_offering.jpg"
};

function ncSlug(text) {
	return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
		.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}
// All artwork is raster (jpg/png). Missing entries fall through to the
// engine's dark "no-art" card instead of a generated SVG placeholder.
function ncArt() {
	return "";
}
function ncArtFor(name, factionKey) {
	if (factionKey === "crew" && ncCrewArt[name]) return ncCrewArt[name];
	if (factionKey === "edgerunners" && ncEdgerunnersArt[name]) return ncEdgerunnersArt[name];
	if (factionKey === "corps" && ncCorpsArt[name]) return ncCorpsArt[name];
	if (factionKey === "gangs" && ncGangsArt[name]) return ncGangsArt[name];
	if (factionKey === "legends" && ncLegendsArt[name]) return ncLegendsArt[name];
	if (factionKey === "brothel" && ncBrothelArt[name]) return ncBrothelArt[name];
	return ncArt(name);
}
function ncLeaderArt(name) {
	return ncBrothelLeaderArt[name] || ncLeaderArtMap[name] || ncArt(name);
}
// The small derivative is normally derived from the large path, but the six
// Crew cards above need their exact img/sm casing on case-sensitive hosts.
function ncSmallArtFor(name, factionKey) {
	return factionKey === "crew" ? (ncCrewArtSmall[name] || "") : "";
}
function ncIsNC(card) {
	return !!card && !!card.tags && card.tags.includes("nightcity");
}
function ncIsBrothel(card) {
	return !!card && !!card.tags && card.tags.includes("brothel");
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
	return !!card && card.isResurrectableUnit() && !card.abilities.includes("spy");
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
	nc_peace_offering: "clear",
	nc_towerfall: "frost", nc_synapse_burnout: "fog", nc_memory_relapse: "rain"
};
function ncPowerIcon(card) {
	// The Take Control replacement token is a Decoy slot, not a combat unit:
	// it must show the Decoy icon with no power number or row badge.
	if (card?.name === "Take Control Token") return "decoy";
	return ncSpecialIconMap[card.abilities[0]] || "normal";
}
const ncAudioMap = {
	nc_take_control: "decoy", nc_adrenaline_converter: "horn", nc_cyberpsychosis: "scorch",
	nc_peace_offering: "clear", nc_towerfall: "clear", nc_synapse_burnout: "clear",
	nc_memory_relapse: "clear"
};
function ncAudioFor(key) {
	return ncAudioMap[key] || key;
}

// Night City row-effect cards use GDD names internally. Map them to the
// classic weather abilities so the shared Weather slot applies and removes
// the visible row overlays (and so Peace Offering really clears the board).
const ncWeatherAbilityMap = {
	nc_towerfall: "frost",
	nc_synapse_burnout: "fog",
	nc_memory_relapse: "rain",
	nc_peace_offering: "clear"
};
function ncWeatherAbilities(card) {
	return (card?.abilities || []).map(a => ncWeatherAbilityMap[a] || a);
}

// Night City row effects are plain special cards: they sit in the weather slot,
// carry no icon and use the GDD row directly instead of the classic weather types.
const ncWeatherEffectCounts = {};
function ncSetRowEffect(rowName, active) {
	for (const row of board.row) {
		if (row.type !== rowName) continue;
		row.effects.weather = active;
		row.updateScore();
	}
}
function ncChangeRowEffect(rowName, delta) {
	ncWeatherEffectCounts[rowName] = Math.max(0, (ncWeatherEffectCounts[rowName] || 0) + delta);
	ncSetRowEffect(rowName, ncWeatherEffectCounts[rowName] > 0);
}
function ncOnWeatherCardPlaced(card) {
	if (!card || !ncSpecialCards[card.name] || !ncSpecialCards[card.name].row) return;
	const rowName = ncRowMap[ncSpecialCards[card.name].row] || ncSpecialCards[card.name].row;
	card.ncEffectRow = rowName;
	ncChangeRowEffect(rowName, 1);
}
function ncOnWeatherCardRemoved(card) {
	if (card && card.ncEffectRow) ncChangeRowEffect(card.ncEffectRow, -1);
}
function ncGroupKey(card) {
	if (!ncIsNC(card) && !ncModeActive(card) && !ncIsBrothel(card)) return null;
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
	if (!card || !row) return;
	if (row.cards.includes(card) || row.special === card) await board.toGrave(card, row);
}
// Every unit a Scorch-type special can hit: both sides, spies and horn units
// included, Heroes excluded.
function scorchUnits() {
	return board.row.flatMap(row => row.cards.filter(card => card.isUnit() && !card.hero));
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
		// Not in this deck (typical in Draft): the leader supplies the card.
		source = undefined;
		card = new Card(card_dict[ncIndices.specials[name]], player);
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
		const units = enemyRow.cards.filter(c => c.isUnit() && !c.hero);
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
		target.owner = player;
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
		const target = ncSideRows(player).includes(row) ? row : await ncChooseOwnRow(player, card, "Choose a row to buff");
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
		const units = scorchUnits();
		if (units.length) {
			const max = Math.max(...units.map(c => c.power));
			await ncDestroy(units.filter(c => c.power === max));
		}
		await ncFinishSpecial(card, row);
	} }, "scorch");

function ncRegisterRowEffect(cardName, description) {
	ncRegister("nc_" + ncSlug(cardName), cardName, description, { placed: async (card) => {
		const rowName = ncRowMap[ncSpecialCards[cardName].row] || ncSpecialCards[cardName].row;
		card.ncEffectRow = rowName;
		ncChangeRowEffect(rowName, 1);
		// Weather cards stay in the dedicated special slot until removed.
	} }, "clear");
}
ncRegisterRowEffect("Towerfall", "Ordinary units in the Streets of both sides have 1 power.");
ncRegisterRowEffect("Synapse Burnout", "Ordinary units in the Fire Zone of both sides have 1 power.");
ncRegisterRowEffect("Memory Relapse", "Ordinary units in the Net & Gear row of both sides have 1 power.");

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
		const units = row.cards.filter(c => c.isUnit() && !c.hero);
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
			cards.length ? cards.map(c => c.name).join(", ") : "Your opponent has no cards in hand.");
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
ncLeader("nc_leader_weather_or_clear", "Weather or Clear",
	"Play any weather card from your deck, or remove all weather effects.",
	async (leader, player) => {
		const weatherCards = player.deck.cards.filter(c => c.deck === "weather" || c.row === "weather");
		if (player.controller instanceof ControllerAI) {
			if (weatherCards.length && !board.row.some(r => r.effects.weather)) {
				const pick = weatherCards[gameRandomInt(weatherCards.length)];
				await board.toWeather(pick, player.deck);
			} else {
				await weather.clearWeather();
			}
			return;
		}
		let playWeather = false;
		await ui.popup("Play weather", () => { playWeather = true; }, "Clear weather", () => {},
			"Weather or Clear", "Play any weather card from your deck, or remove all weather effects.", 0.55);
		if (playWeather) {
			if (!weatherCards.length) return;
			await ui.queueCarousel(player.deck, 1, (deck, index) => {
				const card = deck.cards[index];
				if (card) return board.toWeather(card, player.deck);
			}, c => c.row === "weather", true, true, "Choose a weather card");
		} else {
			await weather.clearWeather();
		}
	}, "clear");
ncLeader("nc_leader_revive_random", "Revive Random",
	"Revive 1 random unit from your graveyard (no Heroes).",
	async (leader, player) => {
		const cards = player.grave.findCardsRandom(c => ncIsOrdinary(c), 1);
		if (cards.length) await board.toRow(cards[0], player.grave);
	}, "medic");

/* ------------------------------------------------------------------ */
/* Cards                                                                */
/* ------------------------------------------------------------------ */

function ncAddCard(data) {
	const filename = data.artworkSmall ||
		(data.artwork ? data.artwork.replace("img/lg/", "img/sm/") : "");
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
			artwork: ncLeaderArt(leader.name), count: 1,
			tags: ["nightcity", "leader"],
			description: leader.description,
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
			artworkSmall: ncSmallArtFor(name, key),
			tags: ["nightcity"]
		};
		if (pairWith) data.pairWith = pairWith;
		const index = ncAddCard(data);
		for (let i = 0; i < copies; i++) ncIndices.units[key].push(index);
	}
}

// Witcher 1 "Brothel" deck (section 6 of the card list). It is registered as a
// Witcher deck: uses the shared Witcher 3 neutral/weather/special package.
ncIndices.leaders.brothel = [];
ncIndices.units.brothel = [];
for (const leader of ncBrothelFaction.leaders) {
	const index = ncAddCard({
		name: leader.name, deck: "brothel", row: "leader",
		ability: "nc_leader_" + (ncLeaderKeyMap[leader.key] || leader.key),
		artwork: ncLeaderArt(leader.name), count: 1,
		tags: ["witcher", "brothel", "leader"],
		collection: "witcher",
		description: leader.description,
		ncRow: ncRowMap[leader.value] || leader.value
	});
	ncIndices.leaders.brothel.push(index);
}
for (const [name, power, row, abilityList, copies] of ncBrothelFaction.units) {
	const abilities = abilityList.split(",").filter(Boolean);
	const ability = [];
	let pairWith = null;
	for (const raw of abilities) {
		if (raw.startsWith("pair:")) {
			pairWith = raw.substring(5);
			ability.push("nc_pair");
		} else if (raw === "scorch") {
			ability.push("scorch_r");
		} else if (raw === "agile") {
			// agile row is stored in row field
		} else {
			ability.push(raw);
		}
	}
	const data = {
		name, deck: "brothel", strength: String(power),
		row: ncRowMap[row] || row,
		ability: ability.join(" "), artwork: ncArtFor(name, "brothel"), count: copies,
		tags: ["witcher", "brothel"], collection: "witcher"
	};
	if (pairWith) data.pairWith = pairWith;
	const index = ncAddCard(data);
	for (let i = 0; i < copies; i++) ncIndices.units.brothel.push(index);
}

for (const [name, info] of Object.entries(ncSpecialCards)) {
	const isWeather = !!info.row;
	const index = ncAddCard({
		name,
		deck: isWeather ? "weather" : "special",
		strength: "0",
		row: isWeather ? "weather" : "",
		ability: `nc_${ncSlug(name)}`,
		artwork: ncSpecialArt[name] || ncArt(name),
		count: info.count,
		tags: ["nightcity", isWeather ? "weather" : "special"]
	});
	ncIndices.specials[name] = index;
}

// Collection-only neutral units. They stay available to Night City decks
// without changing the GDD v4 default deck lists. Values come from the card list.
for (const [name, power, row, abilityList, copies] of ncNeutralUnits) {
	const ability = abilityList.split(",").filter(Boolean)
		.filter(x => x !== "agile")
		.map(x => x === "scorch" ? "nc_cleaver" : x).join(" ");
	ncAddCard({
		name, deck: "neutral", strength: String(power),
		row: ncRowMap[row] || row, ability,
		artwork: ncNeutralArt[name] || `img/lg/nc_neutral_${ncSlug(name)}.jpg`,
		count: copies, tags: ["nightcity", "neutral"]
	});
}

ncIndices.token = ncAddCard({
	name: "Take Control Token", deck: "special", strength: "0", row: "close",
	ability: "", artwork: ncSpecialArt["Take Control"], count: 0,
	tags: ["nightcity", "token"]
});

/* ------------------------------------------------------------------ */
/* Frakcje                                                             */
/* ------------------------------------------------------------------ */

// The older Cyberpunk module is not part of the GDD v4 faction list. Its
// factions stay in the engine but are hidden from the faction selector. Its
// neutral, special and weather cards remain in the shared Cyberpunk pool so
// they can be used by Night City decks.
// Legacy factions stay available to saved decks/AI opponents, so they need
// artwork paths that exist. Map each one to an active Night City faction's art.
const legacyArtFallback = {
	arasaka: "corps", militech: "corps", edgerunners: "edgerunners",
	afterlife: "crew", nightcity: "gangs", nomads: "gangs"
};
for (const oldKey of Object.keys(cyberpunkFactionInfo)) {
	if (!factions[oldKey]) continue;
	factions[oldKey].group = "legacy-cyberpunk";
	factions[oldKey].emblem = ncFactionAssets[legacyArtFallback[oldKey]].emblem;
	factions[oldKey].deckBack = ncFactionAssets[legacyArtFallback[oldKey]].back;
}
for (const card of card_dict) {
	// Only the GDD v4 neutral/special/weather package belongs in the Night City
	// collection. The old Cyberpunk neutrals/specials/weather are legacy content
	// and must not appear alongside the new cards in the deck workshop.
	if (card.collection === "cyberpunk" && !ncIsNC(card) &&
		(cyberpunkFactionInfo[card.deck] || ["neutral", "special", "weather"].includes(card.deck)))
		card.collection = "legacy-cyberpunk";
}

// Saved legacy decks stay playable, but their cards predate the GDD v4 art
// set. Reuse the matching Night City artwork by name so legacy cards no longer
// render as empty "no-art" placeholders (e.g. the Nomad version of Cassidy).
const ncArtworkByName = new Map();
for (const card of card_dict) {
	if (ncIsNC(card) && card.artwork) ncArtworkByName.set(card.name, card);
}
for (const card of card_dict) {
	if (card.collection !== "legacy-cyberpunk" || card.artwork) continue;
	const source = ncArtworkByName.get(card.name);
	if (!source) continue;
	card.artwork = source.artwork;
	card.filename = source.filename || source.artwork.replace("img/lg/", "img/sm/");
}

function ncEmblem(key) {
	return ncFactionAssets[key].emblem;
}
function ncFactionArt(key) {
	return ncFactionAssets[key].art;
}
function ncDeckBack(key) {
	return ncFactionAssets[key].back;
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
	description: "Round 3: revive 2 ordinary units (not Spies). Pairs double each other's power.",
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
		const card = units[gameRandomInt(units.length)];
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
			if (gameRandom() < 0.5) {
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

factions.brothel = {
	name: ncBrothelFaction.name,
	description: ncBrothelFaction.perk + " " + ncBrothelFaction.style,
	group: "witcher", initials: "B", emblem: "img/icons/deck_logo_brothel.png",
	factionArt: "img/icons/deck_logo_brothel.png", deckBack: "img/icons/deck_back_brothel.png",
	factionAbility: player => game.roundStart.push(async () => {
		if (game.roundCount > 1 && game.roundHistory[game.roundCount - 2]?.winner === player.opponent()) {
			player.deck.draw(player.hand);
			await ui.notification("draw_round", 1200);
		}
		return false;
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

// Brothel default deck: all 27 units and a 10-card Witcher 3 special/weather
// package. Shared cards are looked up by name so no Night City card leaks in.
{
	const counts = {};
	for (const i of ncIndices.units.brothel) counts[i] = (counts[i] || 0) + 1;
	const shared = [
		["Biting Frost", 1], ["Impenetrable Fog", 1], ["Torrential Rain", 1],
		["Clear Weather", 2], ["Decoy", 2], ["Commander's Horn", 1], ["Scorch", 2]
	];
	for (const [name, count] of shared) {
		const index = card_dict.findIndex(c => c.name === name &&
			(c.deck === "special" || c.deck === "weather"));
		if (index >= 0) counts[index] = count;
	}
	const cards = Object.entries(counts).map(([i, count]) => [Number(i), count]);
	const leader = ncIndices.leaders.brothel[0];
	const deckJSON = JSON.stringify({ faction: "brothel", leader, cards });
	premade_deck.push(deckJSON);
	nightcity_default_decks.brothel = deckJSON;
}

/* ------------------------------------------------------------------ */
/* AI helpers (used by gwent.js)                                       */
/* ------------------------------------------------------------------ */

function ncAIWeightSpecial(card) {
	const key = card.abilities[0];
	const myRows = ncSideRows(card.holder);
	switch (key) {
		case "nc_take_control":
			// Never burn the card when there is nothing to swap.
			return ncSideUnits(card.holder, c => ncIsOrdinary(c) || c.abilities.includes("spy")).length ? 25 : 0;
		case "nc_adrenaline_converter":
			return myRows.some(r => r.cards.some(ncIsOrdinary)) ? 18 : 0;
		case "nc_cyberpsychosis": {
			const units = scorchUnits();
			return units.length ? 12 + Math.max(...units.map(c => c.power)) : 0;
		}
		case "nc_towerfall":
		case "nc_synapse_burnout":
		case "nc_memory_relapse": {
			const rowName = key === "nc_towerfall" ? "close" : key === "nc_synapse_burnout" ? "ranged" : "siege";
			const units = board.row.filter(r => r.type === rowName).flatMap(r => r.cards.filter(ncIsOrdinary));
			return units.length ? 10 + units.length : 0;
		}
		case "nc_peace_offering":
			return board.row.some(r => r.effects.weather) ? 12 : 0;
		default:
			return 0;
	}
}
