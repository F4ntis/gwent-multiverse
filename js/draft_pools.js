(function (root, factory) {
	"use strict";

	const api = factory();
	if (typeof module !== "undefined" && module.exports) {
		module.exports = api;
	}
	root.GwentDraftPools = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
	"use strict";

	const SHARED_WITCHER_DECKS = new Set(["neutral", "weather", "special"]);

	function isCyberpunk(card, factions) {
		return card.collection === "cyberpunk" ||
			!!(factions[card.deck] && factions[card.deck].group === "cyberpunk");
	}

	function isStarWars(card, factions) {
		return card.collection === "starwars" ||
			!!(factions[card.deck] && factions[card.deck].group === "starwars");
	}

	function isLegacyCyberpunk(card, factions) {
		return /legacy-cyberpunk/i.test(card.collection || "") ||
			!!(factions[card.deck] && factions[card.deck].group === "legacy-cyberpunk");
	}

	function matches(card, pool, factions) {
		if (!card || isLegacyCyberpunk(card, factions)) return false;
		if (pool === "mixed") return true;
		if (pool === "cyberpunk") return isCyberpunk(card, factions);
		if (pool === "starwars") return isStarWars(card, factions);
		if (isCyberpunk(card, factions) || isStarWars(card, factions)) return false;
		if (pool === "witcher1") {
			return card.deck === "brothel" || SHARED_WITCHER_DECKS.has(card.deck);
		}
		if (pool === "witcher3") {
			return card.deck !== "brothel";
		}
		return false;
	}

	return Object.freeze({
		matches: matches,
		isCyberpunk: isCyberpunk,
		isStarWars: isStarWars,
		isLegacyCyberpunk: isLegacyCyberpunk
	});
});
