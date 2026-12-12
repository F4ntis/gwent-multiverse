class DraftManager {
	constructor() {
		this.screen = document.getElementById("draft-screen");
		this.choicesWrap = document.getElementById("draft-choices");
		this.completeWrap = document.getElementById("draft-complete");
		this.progressElem = document.getElementById("draft-progress");
		this.choiceElems = [
			document.getElementById("draft-choice-0"),
			document.getElementById("draft-choice-1")
		];

		this.choiceElems.forEach((el, idx) => {
			el.setAttribute("role", "button");
			el.setAttribute("aria-label", "Draft choice " + (idx + 1));
			el.addEventListener("click", () => this.chooseDraftCard(idx));
			el.addEventListener("keydown", event => {
				if (event.key !== "Enter" && event.key !== " ") return;
				event.preventDefault();
				this.chooseDraftCard(idx);
			});
			el.addEventListener("mouseenter", CLICK_EVENT_SFX);
		});
		this.poolSelect = document.getElementById("draft-card-pool");
		this.poolSelect.addEventListener("change", () => this.startNewDraft());

		document.getElementById("draft-back-menu").addEventListener("click", () => {
			AudioManager.playSFX('menu_opening');
			this.screen.classList.add("hide");
			document.getElementById("start-screen").classList.remove("hide");
			document.body.classList.add("menu-open", "start-open");
			document.body.classList.remove("draft-open");
		});
		document.getElementById("draft-restart").addEventListener("click", () => {
			AudioManager.playSFX('menu_opening');
			this.startNewDraft();
		});
		document.getElementById("draft-redraft-btn").addEventListener("click", () => {
			AudioManager.playSFX('menu_opening');
			this.startNewDraft();
		});
		document.getElementById("draft-start-match").addEventListener("click", () => this.startMatch());
		document.getElementById("draft-start-match").addEventListener("mouseenter", CLICK_EVENT_SFX);
	}

	scoreCard(card) {
		if (card.row === "leader") return 10;
		let score = Number(card.strength) || 0;
		const abilities = card.ability ? card.ability.split(" ") : [];
		for (const ab of abilities) {
			switch (ab) {
				case "spy": score += 9; break;
				case "medic": score += 5; break;
				case "decoy": score += 8; break;
				case "scorch": case "scorch_c": case "scorch_r": case "scorch_s": score += 4; break;
				case "horn": score += 4; break;
				case "morale": score += 3; break;
				case "bond": score += 2; break;
				case "muster": score += 2; break;
				case "hero": score += 2.5; break;
				case "avenger": score += 4; break;
				case "frost": case "fog": case "rain": case "clear": case "storm": score += 3; break;
			}
		}
		if (card.row === "agile") score += 1;
		return score;
	}

	shuffle(arr) {
		for (let i = arr.length - 1; i > 0; i--) {
			const j = gameRandomInt(i + 1);
			[arr[i], arr[j]] = [arr[j], arr[i]];
		}
		return arr;
	}

	fillPairs(pairs, pool, countNeeded) {
		if (new Set(pool.map(item => item.card.name)).size < 2) return;
		while (pairs.length < countNeeded) {
			const a = pool[gameRandomInt(pool.length)];
			const b = pool[gameRandomInt(pool.length)];
			if (a.card.name !== b.card.name) pairs.push([a, b]);
		}
	}

	buildBalancedPairs(pool, countNeeded, maxDiff = 3) {
		const sorted = pool.slice().sort((a, b) => this.scoreCard(b.card) - this.scoreCard(a.card));
		const used = new Set();
		const pairs = [];

		for (let i = 0; i < sorted.length && pairs.length < countNeeded; i++) {
			if (used.has(i)) continue;
			const a = sorted[i];
			let bestIdx = -1;
			let bestDiff = Infinity;

			for (let j = i + 1; j < sorted.length; j++) {
				if (used.has(j)) continue;
				const b = sorted[j];
				if (a.card.name === b.card.name) continue;
				const diff = Math.abs(this.scoreCard(a.card) - this.scoreCard(b.card));
				if (diff < bestDiff) {
					bestDiff = diff;
					bestIdx = j;
					if (diff <= 1) break;
				}
			}

			if (bestIdx !== -1 && bestDiff <= maxDiff + 4) {
				used.add(i);
				used.add(bestIdx);
				pairs.push(gameRandom() < 0.5 ? [a, sorted[bestIdx]] : [sorted[bestIdx], a]);
			}
		}
		return pairs;
	}

	// Draft only cards that actually have artwork. The old Cyberpunk entries
	// (Decoy / Hologram, V — Afterlife Legend, etc.) have no image at all.
	hasDraftArtwork(card) {
		if (!card) return false;
		if (card.artwork) return true;
		return !!(card.filename && !String(card.filename).includes("/") && (card.faction || card.deck));
	}

	startNewDraft() {
		this.choicesWrap.classList.remove("hide");
		this.completeWrap.classList.add("hide");

		this.meCards = [];
		this.mePickedLive = [];
		this.meFromOpDraft = [];
		this.opCards = [];
		this.meLeader = null;
		this.opLeader = null;
		this.draftFinished = false;

		const selectedPool = this.poolSelect.value;
		const draftPools = window.GwentDraftPools;
		if (!draftPools || typeof draftPools.matches !== "function") {
			throw new Error("The Draft card-pool matcher is not loaded.");
		}
		const isCyberpunkCard = card => draftPools.isCyberpunk(card, factions);
		const cardMatchesPool = card => draftPools.matches(card, selectedPool, factions);
		const isDraftable = card =>
			this.hasDraftArtwork(card) &&
			!draftPools.isLegacyCyberpunk(card, factions);

		const leaders = card_dict
			.map((c, index) => ({ index, card: c }))
			.filter(item => item.card.row === "leader" && isDraftable(item.card) && cardMatchesPool(item.card));
		this.shuffle(leaders);
		const leaderA = leaders[0];
		const leaderB = leaders.find(l => l.card.deck !== leaderA.card.deck) || leaders[1];
		this.leaderPair = [leaderA, leaderB];

		// Build Multiverse unit pool (cap 2 copies per card name for variety).
		// Hero cards are kept aside so every draft is guaranteed a meaningful
		// number of hero picks instead of relying on the random tier roll.
		const unitPool = [];
		const specialPool = [];
		const cyberHeroPool = [];
		const witcherHeroPool = [];
		const starwarsHeroPool = [];
		const nameCounts = {};
		card_dict.forEach((c, index) => {
			const cnt = Number(c.count) || 0;
			if (cnt <= 0 || c.row === "leader" || !isDraftable(c) || !cardMatchesPool(c)) return;
			if (c.deck === "special" || c.deck === "weather") {
				specialPool.push({ index, card: c });
				return;
			}
			const abilities = c.ability ? c.ability.split(" ") : [];
			if (abilities.includes("hero")) {
				if (isCyberpunkCard(c)) cyberHeroPool.push({ index, card: c });
				else if (draftPools.isStarWars(c, factions)) starwarsHeroPool.push({ index, card: c });
				else witcherHeroPool.push({ index, card: c });
				return;
			}
			const allowed = Math.min(cnt, 2);
			for (let k = 0; k < allowed; k++) {
				nameCounts[c.name] = (nameCounts[c.name] || 0) + 1;
				if (nameCounts[c.name] <= 2) {
					unitPool.push({ index, card: c });
				}
			}
		});

		// Reserve hero pairs up-front. Single-franchise drafts lean on their own heroes.
		const heroPlan = selectedPool === "cyberpunk"
			? { cyber: 8, witcher: 0, starwars: 0 }
			: selectedPool === "starwars"
				? { cyber: 0, witcher: 0, starwars: 8 }
				: selectedPool === "mixed"
					? { cyber: 3, witcher: 2, starwars: 3 }
					: { cyber: 0, witcher: 4, starwars: 0 };
		this.shuffle(cyberHeroPool);
		this.shuffle(witcherHeroPool);
		this.shuffle(starwarsHeroPool);
		const cyberHeroPairs = heroPlan.cyber
			? this.buildBalancedPairs(cyberHeroPool, heroPlan.cyber, 8)
			: [];
		const witcherHeroPairs = heroPlan.witcher
			? this.buildBalancedPairs(witcherHeroPool, heroPlan.witcher, 8)
			: [];
		const starwarsHeroPairs = heroPlan.starwars
			? this.buildBalancedPairs(starwarsHeroPool, heroPlan.starwars, 8)
			: [];
		this.shuffle(cyberHeroPairs);
		this.shuffle(witcherHeroPairs);
		this.shuffle(starwarsHeroPairs);
		const heroPairs = [...cyberHeroPairs, ...witcherHeroPairs, ...starwarsHeroPairs];

		this.shuffle(unitPool);
		const sortedUnits = unitPool.slice().sort((a, b) => this.scoreCard(b.card) - this.scoreCard(a.card));
		const q = Math.floor(sortedUnits.length / 4);
		const tierBuckets = [
			sortedUnits.slice(0, q),
			sortedUnits.slice(q, q * 2),
			sortedUnits.slice(q * 2, q * 3),
			sortedUnits.slice(q * 3)
		];

		// Keep 15 unit pairs per side. Hero pairs are taken out of that budget,
		// then the remaining pairs are spread across the four power tiers.
		const remainingPairs = Math.max(0, 30 - heroPairs.length);
		const tierTargets = [6, 6, 6, 4].map(n => Math.round(n * remainingPairs / 22));
		tierTargets[3] += remainingPairs - tierTargets.reduce((sum, n) => sum + n, 0);
		const allUnitPairs = [];
		tierBuckets.forEach((bucket, idx) => {
			this.shuffle(bucket);
			const pairs = this.buildBalancedPairs(bucket, tierTargets[idx], 3);
			allUnitPairs.push(...pairs);
		});
		// Small pools (e.g. Witcher 1) run out of unique pairs: top up with repeats
		// so both seats still get a full-size deck.
		this.fillPairs(allUnitPairs, unitPool, remainingPairs);
		this.shuffle(allUnitPairs);

		// Give each seat at least half of every hero type, then top each side up
		// to 15 unit pairs. This keeps franchise heroes in the player's choices.
		const playerHeroPairs = [
			...cyberHeroPairs.slice(0, Math.ceil(cyberHeroPairs.length / 2)),
			...witcherHeroPairs.slice(0, Math.ceil(witcherHeroPairs.length / 2)),
			...starwarsHeroPairs.slice(0, Math.ceil(starwarsHeroPairs.length / 2))
		];
		const aiHeroPairs = [
			...cyberHeroPairs.slice(Math.ceil(cyberHeroPairs.length / 2)),
			...witcherHeroPairs.slice(Math.ceil(witcherHeroPairs.length / 2)),
			...starwarsHeroPairs.slice(Math.ceil(starwarsHeroPairs.length / 2))
		];
		const playerUnitPairs = [
			...playerHeroPairs,
			...allUnitPairs.slice(0, Math.max(0, 15 - playerHeroPairs.length))
		];
		const aiUnitPairs = [
			...aiHeroPairs,
			...allUnitPairs.slice(Math.max(0, 15 - playerHeroPairs.length), 30 - playerHeroPairs.length)
		];
		this.aiUnitPairs = aiUnitPairs;

		this.shuffle(specialPool);
		const specialPairs = this.buildBalancedPairs(specialPool, 4, 5);
		this.fillPairs(specialPairs, specialPool, 4);

		// AI drafts its 15 unit pairs + 2 special pairs immediately using smart scoring
		const aiAllPairs = [...aiUnitPairs, ...specialPairs.slice(2, 4)];
		aiAllPairs.forEach(pair => {
			if (!pair || pair.length < 2) return;
			const s0 = this.scoreCard(pair[0].card);
			const s1 = this.scoreCard(pair[1].card);
			const aiPick = (s0 > s1 || (s0 === s1 && gameRandom() < 0.5)) ? 0 : 1;
			this.opCards.push(pair[aiPick]);
			this.meFromOpDraft.push(pair[1 - aiPick]);
		});

		// Player picks: Leader first, then 15 unit pairs + 2 special pairs (17 card picks)
		this.playerPairs = [...playerUnitPairs, ...specialPairs.slice(0, 2)];
		this.step = -1; // -1 = Leader pick, 0..16 = Card picks
		this.renderStep();
		this.updateStats();
		this.renderPickedPanel();
	}

	describeCard(card) {
		if (card.row === "leader") {
			if (card.description) return card.description;
			const ab = ability_dict[card.ability];
			return ab ? ab.description : "Leader ability.";
		}
		let parts = [];
		if (card.row === "agile") parts.push(ability_dict["agile"].description.trim());
		const abilities = card.ability ? card.ability.split(" ") : [];
		for (const abName of abilities) {
			if (ability_dict[abName] && ability_dict[abName].description) {
				parts.push(ability_dict[abName].description.trim());
			}
		}
		return parts.length ? parts.join(" ") : "Standard unit card.";
	}

	renderStep() {
		const totalPicks = this.playerPairs.length;
		let pair;
		const totalSteps = totalPicks + 1;
		const stepNumber = this.step === -1 ? 1 : this.step + 2;
		if (this.step === -1) {
			this.progressElem.textContent = "LEADER PICK · 1 of " + totalSteps + " · Your opponent receives the other leader";
			pair = this.leaderPair;
		} else {
			this.progressElem.textContent = "CARD PICK · " + (this.step + 1) + " of " + totalPicks + " · Choose one, opponent receives the other";
			pair = this.playerPairs[this.step];
		}
		const progress = Math.round((stepNumber / totalSteps) * 100);
		this.progressElem.dataset.progress = String(progress);
		this.progressElem.style.setProperty("--draft-progress-width", progress + "%");
		this.progressElem.setAttribute("role", "progressbar");
		this.progressElem.setAttribute("aria-valuemin", "0");
		this.progressElem.setAttribute("aria-valuemax", "100");
		this.progressElem.setAttribute("aria-valuenow", String(progress));

		pair.forEach((item, idx) => {
			const el = this.choiceElems[idx];
			const card = item.card;
			el.setAttribute("aria-label", (this.step === -1 ? "Choose leader: " : "Choose card: ") + card.name);
			el.dataset.choiceIndex = String(idx);
			el.dataset.currentStep = String(stepNumber);
			setCardArtwork(el.querySelector(".draft-card-art"), card);
			el.querySelector(".draft-badge-faction").textContent = factions[card.deck] ? factions[card.deck].name : card.deck;
			el.querySelector(".draft-badge-row").textContent = card.row || card.deck;
			const powerEl = el.querySelector(".draft-badge-power");
			if (card.strength !== "" && card.strength !== undefined) {
				powerEl.textContent = "Power " + card.strength;
				powerEl.style.display = "";
			} else {
				powerEl.style.display = "none";
			}
			el.querySelector(".draft-card-name").textContent = card.name;
			el.querySelector(".draft-card-desc").textContent = this.describeCard(card);
		});
	}

	chooseDraftCard(idx) {
		const room = window.GwentOnline && window.GwentOnline.getRoom();
		const matchState = window.GwentOnline && window.GwentOnline.getMatchState();
		const onlineDraft = room && room.mode === "draft" && matchState &&
			matchState.status === "drafting" && this.onlineDraft;
		if (!onlineDraft) {
			this.pickChoice(idx);
			return;
		}
		if (room.userId !== this.onlineDraft.currentTurnUserId || matchState.pendingActionId) return;
		AudioManager.playSFX('ui_card_bank');
		window.GwentOnline.submitCurrentEngineAction("draft_pick", { choice: idx })
			.catch(error => window.GwentOnline.reportError(error));
	}

	pickChoice(idx) {
		AudioManager.playSFX('ui_card_bank');
		if (this.step === -1) {
			this.meLeader = this.leaderPair[idx];
			this.opLeader = this.leaderPair[1 - idx];
		} else {
			const pair = this.playerPairs[this.step];
			this.mePickedLive.push(pair[idx]);
			this.meCards.push(pair[idx]);
			this.opCards.push(pair[1 - idx]);
		}

		this.step++;
		this.updateStats();

		if (this.step >= this.playerPairs.length) {
			this.draftFinished = true;
			this.meCards.push(...this.meFromOpDraft);
			this.updateStats();
			this.renderPickedPanel();
			this.showComplete();
		} else {
			this.renderPickedPanel();
			this.renderStep();
		}
	}

	renderPickedPanel() {
		const leaderEl = document.getElementById("draft-picked-leader");
		const leaderArt = document.getElementById("draft-leader-art");
		const leaderName = document.getElementById("draft-leader-name");
		const leaderFaction = document.getElementById("draft-leader-faction");

		if (this.meLeader) {
			leaderEl.classList.remove("draft-picked-leader-empty");
			setCardArtwork(leaderArt, this.meLeader.card);
			leaderName.textContent = this.meLeader.card.name;
			leaderFaction.textContent = factions[this.meLeader.card.deck] ? factions[this.meLeader.card.deck].name : this.meLeader.card.deck;
		} else {
			leaderEl.classList.add("draft-picked-leader-empty");
			leaderArt.style.backgroundImage = "none";
			leaderName.textContent = "Not chosen yet";
			leaderFaction.textContent = "Pick 1 of 2 leaders";
		}

		const countEl = document.getElementById("draft-right-count");
		const totalShown = this.draftFinished ? this.meCards.length : this.mePickedLive.length;
		countEl.textContent = totalShown + " / 34";

		const listEl = document.getElementById("draft-picked-list");
		const fragment = document.createDocumentFragment();

		const grouped = new Map();
		const addGroup = (item, fromOp) => {
			const key = item.index + (fromOp ? "_op" : "_me");
			const entry = grouped.get(key) || { card: item.card, count: 0, fromOp };
			entry.count++;
			grouped.set(key, entry);
		};

		this.mePickedLive.forEach(item => addGroup(item, false));
		if (this.draftFinished) {
			this.meFromOpDraft.forEach(item => addGroup(item, true));
		}

		grouped.forEach(entry => {
			const cardEl = document.createElement("div");
			cardEl.className = "draft-picked-card" + (entry.fromOp ? " draft-picked-card-op" : "");
			setCardArtwork(cardEl, entry.card);
			cardEl.title = entry.card.name + (entry.fromOp ? " (From Opponent's Draft)" : "");

			if (entry.fromOp) {
				const tag = document.createElement("span");
				tag.className = "draft-picked-op-tag";
				tag.textContent = "OP";
				cardEl.appendChild(tag);
			}

			if (entry.count > 1) {
				const qty = document.createElement("span");
				qty.className = "draft-picked-qty";
				qty.textContent = "x" + entry.count;
				cardEl.appendChild(qty);
			}

			fragment.appendChild(cardEl);
		});

		listEl.replaceChildren(fragment);
		listEl.scrollTop = listEl.scrollHeight;
	}

	computeDeckStats(cards) {
		let units = 0, specials = 0, power = 0, heroes = 0;
		for (const item of cards) {
			const c = item.card;
			if (c.deck === "special" || c.deck === "weather") {
				specials++;
			} else {
				units++;
				power += Number(c.strength) || 0;
				if (c.ability && c.ability.split(" ").includes("hero")) heroes++;
			}
		}
		return { total: cards.length, units, specials, power, heroes };
	}

	updateStats() {
		const activeCards = this.draftFinished ? this.meCards : this.mePickedLive;
		const s = this.computeDeckStats(activeCards);
		document.getElementById("draft-stat-total").textContent = this.draftFinished
			? (s.total + " / 34")
			: (this.mePickedLive.length + " / 17");
		document.getElementById("draft-stat-units").textContent = s.units;
		document.getElementById("draft-stat-specials").textContent = s.specials;
		document.getElementById("draft-stat-power").textContent = s.power;
		document.getElementById("draft-stat-heroes").textContent = s.heroes;
		document.getElementById("draft-stat-leader").textContent = this.meLeader ? this.meLeader.card.name.split(" - ")[0] : "-";
		document.getElementById("draft-stat-op-leader").textContent = this.opLeader ? this.opLeader.card.name.split(" - ")[0] : "-";
	}

	showComplete() {
		this.choicesWrap.classList.add("hide");
		this.completeWrap.classList.remove("hide");
		this.progressElem.textContent = "DRAFT COMPLETE · Your deck is ready for battle.";
		this.progressElem.dataset.progress = "100";
		this.progressElem.style.setProperty("--draft-progress-width", "100%");
		this.progressElem.setAttribute("aria-valuenow", "100");

		const opStats = this.computeDeckStats(this.opCards);
		const meStats = this.computeDeckStats(this.meCards);
		document.getElementById("draft-complete-sub").textContent =
			`Your Deck: ${meStats.total} cards (${meStats.power} power) vs Opponent: ${opStats.total} cards (${opStats.power} power)`;
	}

	toDeckObject(leaderItem, cardItems) {
		const counts = new Map();
		cardItems.forEach(item => counts.set(item.index, (counts.get(item.index) || 0) + 1));
		const cards = [];
		counts.forEach((count, index) => cards.push({ index, count }));
		return {
			faction: leaderItem.card.deck,
			leader: leaderItem.card,
			cards
		};
	}

	buildOnlineDraftPairs(limit) {
		const selectedPool = this.poolSelect.value;
		const draftPools = window.GwentDraftPools;
		if (!draftPools || typeof draftPools.matches !== "function") {
			throw new Error("The Draft card-pool matcher is not loaded.");
		}
		const isCyberpunkCard = card => draftPools.isCyberpunk(card, factions);
		const cardMatchesPool = card => draftPools.matches(card, selectedPool, factions);
		const isDraftable = card =>
			this.hasDraftArtwork(card) &&
			!draftPools.isLegacyCyberpunk(card, factions);

		const leaders = card_dict
			.map((card, index) => ({ index: index, card: card }))
			.filter(item => item.card.row === "leader" && isDraftable(item.card) && cardMatchesPool(item.card));
		this.shuffle(leaders);
		if (leaders.length < 2) throw new Error("There are not enough leaders for an online draft.");
		const leaderPair = [leaders[0], leaders[1]];

		const unitPool = [];
		const specialPool = [];
		const cyberHeroPool = [];
		const witcherHeroPool = [];
		const starwarsHeroPool = [];
		const nameCounts = {};
		card_dict.forEach((card, index) => {
			const count = Number(card.count) || 0;
			if (count <= 0 || card.row === "leader" || !isDraftable(card) || !cardMatchesPool(card)) return;
			if (card.deck === "special" || card.deck === "weather") {
				specialPool.push({ index: index, card: card });
				return;
			}
			const abilities = card.ability ? card.ability.split(" ") : [];
			if (abilities.includes("hero")) {
				if (isCyberpunkCard(card)) cyberHeroPool.push({ index: index, card: card });
				else if (draftPools.isStarWars(card, factions)) starwarsHeroPool.push({ index: index, card: card });
				else witcherHeroPool.push({ index: index, card: card });
				return;
			}
			const allowed = Math.min(count, 2);
			for (let copy = 0; copy < allowed; copy++) {
				nameCounts[card.name] = (nameCounts[card.name] || 0) + 1;
				if (nameCounts[card.name] <= 2) unitPool.push({ index: index, card: card });
			}
		});
		this.shuffle(unitPool);
		this.shuffle(specialPool);
		this.shuffle(cyberHeroPool);
		this.shuffle(witcherHeroPool);
		this.shuffle(starwarsHeroPool);

		const heroPlan = selectedPool === "cyberpunk"
			? { cyber: 8, witcher: 0, starwars: 0 }
			: selectedPool === "starwars"
				? { cyber: 0, witcher: 0, starwars: 8 }
				: selectedPool === "mixed"
					? { cyber: 3, witcher: 2, starwars: 3 }
					: { cyber: 0, witcher: 4, starwars: 0 };
		const heroPairs = [];
		if (heroPlan.cyber) heroPairs.push(...this.buildBalancedPairs(cyberHeroPool, heroPlan.cyber, 8));
		if (heroPlan.witcher) heroPairs.push(...this.buildBalancedPairs(witcherHeroPool, heroPlan.witcher, 8));
		if (heroPlan.starwars) heroPairs.push(...this.buildBalancedPairs(starwarsHeroPool, heroPlan.starwars, 8));

		// Reserve two special pairs, then fill the rest with ordinary units so
		// hero pairs are guaranteed to reach the online draft table.
		const specialPairs = this.buildBalancedPairs(specialPool, 2, 6);
		const remainingUnitPairs = Math.max(0, limit - heroPairs.length - specialPairs.length);
		const pairs = [
			...heroPairs,
			...this.buildBalancedPairs(unitPool, remainingUnitPairs, 6),
			...specialPairs
		];
		this.shuffle(pairs);
		if (pairs.length < limit) {
			const used = new Set();
			pairs.forEach(pair => pair.forEach(item => used.add(item.index)));
			const leftovers = unitPool.concat(specialPool, cyberHeroPool, witcherHeroPool, starwarsHeroPool)
				.filter(item => !used.has(item.index));
			this.shuffle(leftovers);
			for (let i = 0; pairs.length < limit && i + 1 < leftovers.length; i += 2) {
				pairs.push([leftovers[i], leftovers[i + 1]]);
			}
		}
		if (pairs.length < limit) throw new Error("There are not enough cards for an online draft.");
		return { leaderPair: leaderPair, cardPairs: pairs.slice(0, limit) };
	}

	getOnlineDraft() {
		return this.onlineDraft || null;
	}

	syncOnlineDraft(state) {
		if (!state || !Array.isArray(state.pairs) || !state.seatUsers) return;
		const pairs = state.pairs.map(pair => (pair.cards || []).map(item => ({
			index: item.index,
			card: Number.isInteger(item.index) ? card_dict[item.index] : null
		})));
		if (!pairs.length || pairs.some(pair => pair.length !== 2 || pair.some(item => !item.card))) return;
		const room = window.GwentOnline && window.GwentOnline.getRoom();
		const userId = room ? room.userId : null;
		const picks = Array.isArray(state.picks) ? state.picks.slice() : [];
		this.onlineDraft = {
			seatUsers: Object.assign({}, state.seatUsers),
			pairs: pairs,
			picks: picks,
			step: Number.isSafeInteger(state.step) ? state.step : 0,
			currentTurnUserId: state.currentTurnUserId || null,
			finished: Boolean(state.finished),
			phase: state.phase || "drafting",
			appliedActionIds: this.onlineDraft && this.onlineDraft.appliedActionIds
				? this.onlineDraft.appliedActionIds
				: new Set()
		};
		this.step = this.onlineDraft.step;
		this.draftFinished = this.onlineDraft.finished;
		this.meCards = [];
		this.mePickedLive = [];
		this.meFromOpDraft = [];
		this.opCards = [];
		this.meLeader = null;
		this.opLeader = null;
		picks.forEach(pick => {
			const pair = pairs[pick.step];
			if (!pair) return;
			const mine = pick.userId === userId;
			const mineIndex = mine ? pick.choice : 1 - pick.choice;
			const opIndex = 1 - mineIndex;
			if (pick.step === 0) {
				this.meLeader = pair[mineIndex];
				this.opLeader = pair[opIndex];
				return;
			}
			this.mePickedLive.push(pair[mineIndex]);
			this.meCards.push(pair[mineIndex]);
			this.opCards.push(pair[opIndex]);
			this.meFromOpDraft.push(pair[opIndex]);
		});
		this.renderOnlineDraft();
	}

	renderOnlineDraft() {
		if (!this.onlineDraft) return;
		this.choicesWrap.classList.toggle("hide", this.draftFinished);
		this.completeWrap.classList.toggle("hide", !this.draftFinished);
		if (this.draftFinished) {
			this.progressElem.textContent = "Draft Complete - Ready for Battle!";
			this.updateStats();
			this.renderPickedPanel();
			const opStats = this.computeDeckStats(this.opCards);
			const meStats = this.computeDeckStats(this.meCards);
			document.getElementById("draft-complete-sub").textContent =
				`Your Deck: ${meStats.total} cards (${meStats.power} power) vs Opponent: ${opStats.total} cards (${opStats.power} power)`;
			return;
		}
		this.progressElem.textContent = "Online draft - pick " + (this.step + 1) +
			" of " + this.onlineDraft.pairs.length;
		const pair = this.onlineDraft.pairs[this.step];
		if (!pair) return;
		pair.forEach((item, index) => {
			const el = this.choiceElems[index];
			const card = item.card;
			setCardArtwork(el.querySelector(".draft-card-art"), card);
			el.querySelector(".draft-badge-faction").textContent = factions[card.deck] ? factions[card.deck].name : card.deck;
			el.querySelector(".draft-badge-row").textContent = card.row || card.deck;
			const powerEl = el.querySelector(".draft-badge-power");
			if (card.strength !== "" && card.strength !== undefined) {
				powerEl.textContent = "Power " + card.strength;
				powerEl.style.display = "";
			} else {
				powerEl.style.display = "none";
			}
			el.querySelector(".draft-card-name").textContent = card.name;
			el.querySelector(".draft-card-desc").textContent = this.describeCard(card);
			const room = window.GwentOnline && window.GwentOnline.getRoom();
			el.disabled = !room || room.userId !== this.onlineDraft.currentTurnUserId;
		});
		this.updateStats();
		this.renderPickedPanel();
	}

	async startOnlineDraft() {
		const room = window.GwentOnline && window.GwentOnline.getRoom();
		if (!room || room.mode !== "draft" || room.status !== "paired" ||
			room.userId !== room.hostUserId || !room.guestUserId) {
			throw new Error("Only the host of a paired Draft room can start the draft.");
		}
		if (typeof window.GwentOnline.startCurrentEngineMatch !== "function") {
			throw new Error("The online Draft engine is not available.");
		}
		const built = this.buildOnlineDraftPairs(24);
		this.onlineDraft = {
			seatUsers: { me: room.hostUserId, op: room.guestUserId },
			pairs: [built.leaderPair].concat(built.cardPairs),
			picks: [],
			step: 0,
			currentTurnUserId: room.hostUserId,
			finished: false,
			phase: "drafting",
			appliedActionIds: new Set()
		};
		this.step = 0;
		this.draftFinished = false;
		this.meCards = [];
		this.mePickedLive = [];
		this.meFromOpDraft = [];
		this.opCards = [];
		this.meLeader = null;
		this.opLeader = null;
		await window.GwentOnline.startCurrentEngineMatch({ draft: this.onlineDraft }, room.hostUserId);
		this.renderOnlineDraft();
	}

	deckForOnlineUser(userId) {
		if (!this.onlineDraft) throw new Error("The online draft is not available.");
		const picks = this.onlineDraft.picks.slice().sort((a, b) => a.step - b.step);
		const leaderPick = picks.find(pick => pick.step === 0);
		if (!leaderPick) throw new Error("The draft leader has not been chosen.");
		const leaderPair = this.onlineDraft.pairs[0];
		const leaderItem = leaderPair[leaderPick.userId === userId ? leaderPick.choice : 1 - leaderPick.choice];
		const counts = new Map();
		picks.forEach(pick => {
			if (pick.step === 0) return;
			const pair = this.onlineDraft.pairs[pick.step];
			if (!pair) return;
			const item = pair[pick.userId === userId ? pick.choice : 1 - pick.choice];
			counts.set(item.index, (counts.get(item.index) || 0) + 1);
		});
		const cards = [];
		counts.forEach((count, index) => cards.push({ index: index, count: count }));
		if (!cards.length) throw new Error("The draft has not produced a deck.");
		return { faction: leaderItem.card.deck, leader: leaderItem.card, cards: cards };
	}

	async applyOnlineDraftPick(action) {
		const room = window.GwentOnline && window.GwentOnline.getRoom();
		const matchState = window.GwentOnline && window.GwentOnline.getMatchState();
		if (!room || !matchState || room.userId !== room.hostUserId ||
			matchState.status !== "drafting" || !this.onlineDraft ||
			this.onlineDraft.processingActionId === action.action_id ||
			(this.onlineDraft.appliedActionIds && this.onlineDraft.appliedActionIds.has(action.action_id))) {
			return;
		}
		if (!matchState.pendingActionId || matchState.pendingActionId !== action.action_id) return;
		if (matchState.currentTurnUserId !== action.actor_user_id) {
			await window.GwentOnline.getMatchSync().rejectAction(
				matchState.revision, action.action_id, "invalid_action"
			);
			return;
		}
		const choice = Number(action.payload && action.payload.choice);
		if (!Number.isInteger(choice) || choice < 0 || choice > 1) {
			await window.GwentOnline.getMatchSync().rejectAction(
				matchState.revision, action.action_id, "invalid_action"
			);
			return;
		}
		const step = this.onlineDraft.step;
		const pair = this.onlineDraft.pairs[step];
		if (!pair) {
			await window.GwentOnline.getMatchSync().rejectAction(
				matchState.revision, action.action_id, "invalid_action"
			);
			return;
		}
		this.onlineDraft.processingActionId = action.action_id;
		try {
			const item = pair[choice];
			this.onlineDraft.picks.push({
				userId: action.actor_user_id,
				step: step,
				choice: choice,
				cardName: item.card.name
			});
			this.onlineDraft.step++;
			this.onlineDraft.finished = this.onlineDraft.step >= this.onlineDraft.pairs.length;
			if (this.onlineDraft.finished) {
				await this.startOnlineGameFromDraft(action);
			} else {
				this.onlineDraft.currentTurnUserId = action.actor_user_id === this.onlineDraft.seatUsers.me
					? this.onlineDraft.seatUsers.op
					: this.onlineDraft.seatUsers.me;
				await window.GwentOnline.commitCurrentEngineTransition(
					{ draft: this.onlineDraft }, action.action_id, "drafting"
				);
				this.renderOnlineDraft();
			}
			if (this.onlineDraft && this.onlineDraft.appliedActionIds) {
				this.onlineDraft.appliedActionIds.add(action.action_id);
			}
		} catch (error) {
			window.GwentOnline.reportError(error);
		} finally {
			delete this.onlineDraft.processingActionId;
		}
	}

	async startOnlineGameFromDraft(action) {
		const room = window.GwentOnline && window.GwentOnline.getRoom();
		const sync = window.GwentOnline && window.GwentOnline.getMatchSync();
		if (!room || !sync) throw new Error("The online Draft room is no longer available.");
		const hostDeck = this.deckForOnlineUser(room.hostUserId);
		const guestDeck = this.deckForOnlineUser(room.guestUserId);

		game.reset();
		game.isDraftMode = true;
		player_me = new Player(0, "Player 1", hostDeck);
		player_op = new Player(1, "Player 2", guestDeck);
		player_op.controller = new GwentRemoteController(player_op, room.guestUserId, game);
		const context = {
			mode: "draft",
			game: game,
			board: board,
			me: player_me,
			op: player_op,
			seatUsers: { me: room.hostUserId, op: room.guestUserId },
			weather: weather
		};
		game.onlineMatchContext = context;
		game.onlineMatchStarted = false;
		game.onlineStartActionId = action.action_id;
		game.activeOnlineActionId = null;
		sync.attachRemoteController(room.guestUserId, player_op.controller, context);
		document.getElementById("deck-customization").classList.add("hide");
		document.getElementById("start-screen").classList.add("hide");
		document.body.classList.remove("menu-open", "start-open", "draft-open");
		await game.startGame();
	}

	async startMatch() {
		const onlineRoom = window.GwentOnline && window.GwentOnline.getRoom();
		if (onlineRoom && onlineRoom.game_mode === "draft" && onlineRoom.status === "paired") {
			if (onlineRoom.userId === onlineRoom.hostUserId) {
				this.startOnlineDraft().catch(error => window.GwentOnline.reportError(error));
			} else {
				window.GwentOnline.reportError(new Error("Waiting for the host to start the draft."));
			}
			return;
		}
		if (!this.meLeader || !this.opLeader) {
			window.GwentOnline?.reportError(new Error("Draft not complete: leader not chosen."));
			return;
		}
		game.reset();
		const me_deck = this.toDeckObject(this.meLeader, this.meCards);
		const op_deck = this.toDeckObject(this.opLeader, this.opCards);

		game.isDraftMode = true;
		player_me = new Player(0, "Player 1", me_deck);
		player_op = new Player(1, "Player 2", op_deck);

		this.screen.classList.add("hide");
		document.body.classList.remove("menu-open", "start-open", "draft-open");
		try {
			await game.startGame();
		} catch (error) {
			window.GwentOnline?.reportError(error);
			ui.enablePlayer(false);
		}
	}
}
