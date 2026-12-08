// Screen used to customize, import and export deck contents
class DeckMaker {
	constructor() {
		this.elem = document.getElementById("deck-customization");
		this.bank_elem = document.getElementById("card-bank");
		this.deck_elem = document.getElementById("card-deck");
		this.leader_elem = document.getElementById("card-leader");
		this.leader_elem.addEventListener("click", () => this.selectLeader(), false);
		this.leader_elem.addEventListener('mouseenter', CLICK_EVENT_SFX);
		this.loadFactionDeck(Settings.lastFaction.get(), true);

		this.opponentData = Settings.opponentDeckCustom.get();
		this.updatedCustomOpponent();
		document.getElementById('op-preview-clear').addEventListener('click', () => this.clearOpponentDeck());
		document.getElementById('op-preview-open').addEventListener('click', ()=>this.viewOponentCards());
		document.getElementById("add-opponent").addEventListener("change", () => this.uploadOpponentDeck(), false);


		this.change_elem = document.getElementById("change-faction");
		this.change_elem.addEventListener("click", () => this.selectFaction(), false);
		
		document.getElementById("start-game").addEventListener("click", () => this.startNewGame(), false);
		document.getElementById("start-game").addEventListener("mouseenter", CLICK_EVENT_SFX, false);
	}

	loadFactionDeck(faction, force = false)
	{
		if (!this.isValidFaction(faction))
			return;
		if (!this.setFaction(faction, true))
			return;
		const faction_deck = Settings.getFactionSettings(this.faction).get();
		this.setLeader(faction_deck.leader);
		this.makeBank(this.faction, faction_deck.cards);
		this.update();
	}

	// Alias used by FactionSelectScreen
	loadFaction(factionKey) {
		this.loadFactionDeck(factionKey, true);
	}

	isValidFaction(factionName)
	{
		switch(factionName) 
		{
		case "realms": case "nilfgaard": case "monsters": case "scoiatael": case "skellige":
		case "arasaka": case "militech": case "edgerunners": case "afterlife": case "nightcity": case "nomads":
		case "nc_crew": case "nc_edgerunners": case "nc_corps": case "nc_gangs": case "nc_legends":
		case "sw_rebels": case "sw_empire": case "sw_clones": case "sw_hunters": case "sw_droids":
		case "brothel":
			return true;
		default:
			return false;
		}
	}
	
	// Called when client selects a deck faction. Clears previous cards and makes valid cards available.
	setFaction(faction_name, force){
		if (!faction_name)
			return;
		if (!force && this.faction === faction_name)
			return false;
		const factionTitle = this.elem.getElementsByTagName("h1")[0];
		const isBrothel = faction_name === "brothel";
		const isCyberpunk = factions[faction_name].group === "cyberpunk";
		const isStarWars = factions[faction_name].group === "starwars";
		factionTitle.innerHTML = factions[faction_name].name;
		factionTitle.style.backgroundImage = isCyberpunk || isBrothel || isStarWars
			? "none"
			: iconURL("deck_shield_" + faction_name);
		factionTitle.classList.toggle("cyberpunk-faction-title", isCyberpunk);
		factionTitle.classList.toggle("starwars-faction-title", isStarWars);
		const deckBrand = document.getElementById("deck-brand");
		const brandImg = deckBrand.querySelector("img");
		deckBrand.setAttribute(
			"aria-label",
			isBrothel ? "The Witcher 1 Brothel deck workshop"
				: isCyberpunk ? "Cyberpunk 2077 deck workshop"
				: isStarWars ? "Star Wars deck workshop"
				: "The Witcher 3 deck workshop"
		);
		deckBrand.classList.toggle("cyberpunk-deck-brand", isCyberpunk);
		deckBrand.classList.toggle("brothel-deck-brand", isBrothel);
		deckBrand.classList.toggle("starwars-deck-brand", isStarWars);
		if (isCyberpunk) {
			// The workshop header brands the whole franchise, not the selected faction.
			brandImg.src = assetURL("img/logos/cyberpunk-2077.png");
			brandImg.alt = "Cyberpunk 2077";
			brandImg.classList.remove("hide");
		} else if (isBrothel) {
			brandImg.src = assetURL("img/logos/witcher-1.png");
			brandImg.alt = "The Witcher";
			brandImg.classList.remove("hide");
		} else if (isStarWars) {
			brandImg.src = assetURL("img/logos/star-wars.png");
			brandImg.alt = "Star Wars";
			brandImg.classList.remove("hide");
		} else {
			brandImg.src = assetURL("img/logos/the-witcher-3.png");
			brandImg.alt = "The Witcher 3: Wild Hunt";
			brandImg.classList.remove("hide");
		}
		deckBrand.querySelector("span").textContent = isCyberpunk
			? "Cyberpunk 2077 · Deck Workshop"
			: isStarWars
				? "Star Wars · Deck Workshop"
				: isBrothel
					? "Brothel Deck Workshop"
					: "Deck Workshop";
		document.getElementById("faction-description").innerHTML = factions[faction_name].description;
		
		this.leaders = 
			card_dict.map((c,i) => ({index: i, card:c}) )
			.filter(c => c.card.deck === faction_name && c.card.row === "leader");
		if (!this.leader || this.faction !== faction_name) {
			this.leader = this.leaders[0];
			setCardArtwork(this.leader_elem.children[1], this.leader.card);
		}
		this.faction = faction_name;
		Settings.lastFaction.set(faction_name);
		return true;
	}
	
	// Sets current leader and updates UI
	setLeader(index){
		// Saved decks can contain a leader from another faction; fall back to the first one.
		this.leader = this.leaders.filter( l => l.index == index)[0] || this.leaders[0];
		if (this.leader) setCardArtwork(this.leader_elem.children[1], this.leader.card);
	}
	
	// Constructs a bank of cards that can be used by the faction's deck.
	// If a deck is provided, will not add cards to bank that are already in the deck.
	makeBank(faction, deck) {
		this.clear();
		const group = factions[faction]?.group;
		const cyberpunkDeck = group === "cyberpunk" || group === "legacy-cyberpunk";
		const nightCityDeck = String(faction).startsWith("nc_");
		const starwarsDeck = group === "starwars";
		const isCyberpunkCard = c => /cyberpunk/i.test(c.collection || "");
		const isStarWarsCard = c => c.collection === "starwars";
		let cards = card_dict.map((c,i) => ({card:c, index:i})).filter(p => {
			if (p.card.row === "leader") return false;
			if (nightCityDeck) {
				return p.card.collection === "cyberpunk" &&
					(p.card.deck === faction || p.card.deck === "neutral" ||
					 p.card.deck === "weather" || p.card.deck === "special");
			}
			if (cyberpunkDeck) {
				return isCyberpunkCard(p.card) &&
					[faction, "neutral", "weather", "special"].includes(p.card.deck);
			}
			if (starwarsDeck) {
				return isStarWarsCard(p.card) &&
					(p.card.deck === faction || p.card.deck === "neutral" ||
					 p.card.deck === "weather" || p.card.deck === "special");
			}
			// Witcher decks must never contain Cyberpunk/Star Wars cards.
			return !isCyberpunkCard(p.card) && !isStarWarsCard(p.card) &&
				[faction, "neutral", "weather", "special"].includes(p.card.deck);
		});
		
		cards.sort( function(id1, id2) {
			let a = card_dict[id1.index], b = card_dict[id2.index];
			let c1 = {name: a.name, basePower: -a.strength, faction: a.deck};
			let c2 = {name: b.name, basePower: -b.strength, faction: b.deck};
			return Card.compare(c1, c2);
		});
		
		
		let deckMap = {};
		if (deck){
			for (let i of Object.keys(deck)) deckMap[deck[i].index] = deck[i].count;
		}
		cards.forEach( p => {
			let count = deckMap[p.index] !== undefined ? Number(deckMap[p.index]) : 0;
			this.makePreview(p.index, Number.parseInt(p.card.count) - count, this.bank_elem, this.bank,);
			this.makePreview(p.index, count, this.deck_elem, this.deck);
		});
	}
	
	// Creates HTML elements for the card previews
	makePreview(index, num, container_elem, cards){
		let card_data = card_dict[index];
		
		let elem = document.createElement("div");
		elem.classList.add("card-lg");
		setCardArtwork(elem, card_data);
		let count = document.createElement("div");
		elem.appendChild(count);
		container_elem.appendChild(elem);
		
		let bankID = {index: index, count: num, elem: elem};
		let isBank = cards === this.bank;
		count.innerHTML = bankID.count;
		cards.push(bankID);
		let cardIndex = cards.length-1;
		elem.addEventListener("click", () => this.select(cardIndex, isBank), false);
		elem.addEventListener("mouseenter", CLICK_EVENT_SFX, false);
		return bankID;
	}
	
	// Updates the card preview elements when any changes are made to the deck
	update(){
		for (let x of this.bank) {
			if (x.count)
				x.elem.classList.remove("hide");
			else
				x.elem.classList.add("hide");
		}
		let total = 0, units = 0, special = 0, strength = 0, hero = 0, spies = 0, superUnits = 0;
		const neutralTypes = new Set();
		for (let x of this.deck) {
			let card_data = card_dict[x.index];
			if (x.count)
				x.elem.classList.remove("hide");
			else
				x.elem.classList.add("hide");
			total += x.count;
			if (card_data.deck === "special" || card_data.deck === "weather") {
				special += x.count;
				continue;
			}
			if (card_data.deck === "neutral" && factions[this.faction]?.group === "starwars" && x.count)
				neutralTypes.add(card_data.name);
			units += x.count;
			strength += card_data.strength * x.count;
			if (card_data.ability.split(" ").includes("hero"))
				hero += x.count;
			if (card_data.ability.split(" ").includes("spy"))
				spies += x.count;
			if (card_data.superUnit)
				superUnits += x.count;
		}
		this.stats = {total: total, units: units, special: special, strength: strength,
			hero: hero, spies: spies, superUnits: superUnits, neutralTypes: neutralTypes.size};
		this.updateFauxCard(this.bank_elem);
		this.updateFauxCard(this.deck_elem);
		this.updateStats();
	}

	// updates an empty card element to ensure correct alignment when count%3 == 2
	updateFauxCard(container)
	{
		let fauxCard = container.getElementsByClassName('empty')[0];
		if (!fauxCard)
		{
			fauxCard = document.createElement('div');
			fauxCard.classList.add('card-lg');
			fauxCard.classList.add('empty');
		}
		else
		{
			container.removeChild(fauxCard);
		}
		if (container.querySelectorAll(".card-lg:not(.hide)").length % 3 === 2)
		{
			container.appendChild(fauxCard);
		}
	}
	
	// Updates and displays the statistics describing the cards currently in the deck
	updateStats(){
		let stats = document.getElementById("deck-stats");
		const specialCap = factions[this.faction]?.group === "starwars" ? 11 : 10;
		stats.children[1].innerHTML = this.stats.total;
		stats.children[3].innerHTML = this.stats.units +(this.stats.units < 22 ? "/22" : "");
		stats.children[5].innerHTML = this.stats.special + "/" + specialCap;
		stats.children[7].innerHTML = this.stats.strength;
		stats.children[9].innerHTML = this.stats.hero;
		
		stats.children[3].style.color = this.stats.units < 22 ? "red" : "";
		stats.children[5].style.color = (this.stats.special > specialCap) ? "red" : "";
	}
	
	// Opens a Carousel to allow the client to select any of the faction's leaders
	selectLeader(){
		if (this.elem.classList.contains("hide")) return;
		if (Carousel.curr) return;
		if (!this.leaders || this.leaders.length === 0) return;
		let container = new CardContainer();
		container.cards = this.leaders.map(c => {
			let card = new Card(c.card, player_me);
			card.data = c;
			return card;
		});
		
		let index = Math.max(0, this.leaders.indexOf(this.leader));
		const carousel = new Carousel(container, 1, (c,i) => {
			let data = c.cards[i].data;
			this.leader = data;
			setCardArtwork(this.leader_elem.children[1], data.card);
			Settings.getFactionSettings(this.leader.card.deck).setLeader(this.leader);
			AudioManager.playSFX('ui_card_bank');
		}, () => true, false, true, "Choose your Leader");
		carousel.start();
		if (Carousel.curr === carousel) {
			carousel.index = index;
			carousel.update();
		}
	}

	// Opens a Carousel to allow the client to select a faction for their deck
	selectFaction() {
		if (this.elem.classList.contains("hide")) return;
		this.elem.classList.add("hide");
		FactionSelectScreen.show("deck");
	}
	
	// Called when client selects s a preview card. Moves it from bank to deck or vice-versa then updates;
	select(index, isBank){
		if (isBank)
		{
			this.add(index, this.deck);
			this.remove(index, this.bank);
			AudioManager.playSFX('ui_card_bank');
		}
		else
		{
			this.add(index, this.bank);
			this.remove(index, this.deck);
			AudioManager.playSFX('discard');
		}
		Settings.getFactionSettings(this.faction).setCards(this.deck.filter(x => x.count > 0));
		this.update();
	}
	
	// Adds a card to container (Bank or deck)
	add(index, cards) {
		let id = cards[index];
		id.elem.children[0].innerHTML = ++id.count;
	}
	
	// Removes a card from container (bank or deck)
	remove(index, cards) {
		let id = cards[index];
		id.elem.children[0].innerHTML = --id.count;
	}
	
	// Removes all elements in the bank and deck
	clear(){
		while (this.bank_elem.firstChild)
			this.bank_elem.removeChild(this.bank_elem.firstChild);
		while (this.deck_elem.firstChild)
			this.deck_elem.removeChild(this.deck_elem.firstChild);
		this.bank = [];
		this.deck = [];
		this.stats = {};
	}
	
	// Verifies current deck, creates the players and their decks, then starts a new game
	startNewGame(){
		let warning = "";
		const specialCap = factions[this.faction]?.group === "starwars" ? 11 : 10;
		if (this.stats.units < 22)
			warning += "Your deck must have at least 22 unit cards. \n";
		if (this.stats.special > specialCap)
			warning += "Your deck must have no more than " + specialCap + " special cards. \n";
		if (factions[this.faction]?.group === "starwars" && this.stats.neutralTypes > 2)
			warning += "Star Wars decks may have at most 2 different neutral cards. \n";
		if (factions[this.faction]?.group === "cyberpunk") {
			if (this.stats.superUnits > 2)
				warning += "Cyberpunk decks may have no more than 2 Super-units. \n";
			if (this.stats.spies > 3)
				warning += "Cyberpunk decks may have no more than 3 Spies. \n";
		}
		if (warning != "")
		{
			AudioManager.playSFX("warning");
			return alert(warning);
		}

		const onlineRoom = window.GwentOnline && window.GwentOnline.getRoom();
		if (onlineRoom && onlineRoom.status === "paired") {
			const statusElem = document.getElementById("online-deck-selection-status");
			statusElem.classList.remove("hide");
			if (onlineRoom.mode !== "classic") {
				statusElem.dataset.kind = "error";
				statusElem.textContent = "This is a Draft room. Choose cards in Draft Mode instead.";
				return;
			}
			const selection = {
				mode: "classic",
				faction: this.faction,
				leader: card_dict[this.leader.index].name,
				cards: this.deck.filter(card => card.count > 0).map(card => ({
					cardId: window.GwentOnlineClassic.getCardId(card_dict[card.index]),
					name: card_dict[card.index].name,
					count: card.count
				}))
			};
			statusElem.dataset.kind = "info";
			statusElem.textContent = "Saving your deck selection…";
			window.GwentOnline.saveDeckSelection(selection)
				.then(() => window.GwentOnline.readDeckSelections())
				.then(selections => {
					statusElem.dataset.kind = "success";
					statusElem.textContent = selections.length === 2
						? "Both players are ready. The host can start the match."
						: "Deck saved. Waiting for the other player to choose.";
					const room = window.GwentOnline.getRoom();
					return window.GwentOnline.open(room.mode, room.visibility);
				})
				.catch(error => {
					statusElem.dataset.kind = "error";
					statusElem.textContent = error && error.message
						? error.message
						: "Could not save your online deck selection.";
				});
			return;
		}
		
		// A fresh match must clear the previous board, effects, round counters
		// and any pending redraw before the new Players are constructed.
		game.reset();
		const me_deck = { 
			faction: this.faction,
			leader: card_dict[this.leader.index], 
			cards: this.deck.filter(x => x.count > 0)
		};
		const op_deck = this.constructOpponentDeck(true);
		
		player_me = new Player(0, "Player 1", me_deck);
		player_op = new Player(1, "Player 2", op_deck);
		
		this.elem.classList.add("hide");
		game.startGame();
	}

	constructOpponentDeck(useCustom = true)
	{
		let op_deck;
		if (!useCustom || isEmpty(dm.opponentData))
		{
			// Decks from all active franchises may face each other. Only the
			// hidden legacy Cyberpunk premades are skipped (they have no art).
			const pool = premade_deck.filter(s => {
				const group = factions[JSON.parse(s).faction]?.group;
				return group === "cyberpunk" || group === "witcher" ||
					group === "starwars" || !group;
			});
			op_deck = JSON.parse(pool.length ? pool[gameRandomInt(pool.length)] : premade_deck[0]);
			op_deck.cards = op_deck.cards.map(c => ({index:c[0], count:c[1]}) );
			const leaders = card_dict.filter(c => c.row === "leader" && c.deck === op_deck.faction);
			op_deck.leader = leaders.length
				? leaders[gameRandomInt(leaders.length)]
				: card_dict.find(c => c.row === "leader");
		}
		else
		{
			op_deck = {};
			op_deck.cards = dm.opponentData.cards;
			op_deck.leader = card_dict[dm.opponentData.leader];
			op_deck.faction = op_deck.leader.deck;
		}
		return op_deck;
	}
	
	uploadDeck(id, callback)
	{
		let files = document.getElementById(id).files;
		if (files.length <= 0)
			return false;
		let fr = new FileReader();
		fr.onload = e => {
			try {
				const deck = this.deckFromJSON(e.target.result);
				if (deck)
					callback(deck);
				
			} catch (e) {
				alert("Uploaded deck is not formatted correctly!");
			}
			finally
			{
				document.getElementById(id).value = "";
			}
		}
		fr.readAsText(files.item(0));
	}
	
	uploadOpponentDeck()
	{
		this.uploadDeck('add-opponent', deck => this.loadOpponentDeck(deck, false));
	}
	
	// Creates a deck from a JSON file's contents and sets that as the current deck
	// Notifies client with warnings if the deck is invalid
	deckFromJSON(json) {
		let deck;
		try {
			deck = JSON.parse(json);
			return deck;
		} catch (e) {
			AudioManager.playSFX('warning');
			alert("Uploaded deck is not parsable!");
			return;
		}
	}

	loadDeck(deck, silent = true)
	{
		if (!deck)
			return null;
		// Uploaded files can be anything: reject decks that are not well formed
		// instead of throwing halfway through the import.
		if (!card_dict[deck.leader] || !Array.isArray(deck.cards) ||
			!deck.cards.every(c => Array.isArray(c) && Number.isInteger(c[1]) && c[1] > 0)) {
			if (!silent) {
				AudioManager.playSFX('warning');
				alert("Uploaded deck is not valid: it needs a leader and a list of [card id, count] pairs.");
			}
			return null;
		}
		let warning = "";
		// verify that leader card is actually a leader and that it's faction matches the deck faction
		if (card_dict[deck.leader].row !== "leader")
			warning += "'" + card_dict[deck.leader].name + "' is cannot be used as a leader\n";
		if (deck.faction != card_dict[deck.leader].deck)
			warning += "Leader '" + card_dict[deck.leader].name + "' doesn't match deck faction '" + deck.faction + "'.\n";
		// check if cards exist and have correct faction & count
		const cards = deck.cards.filter( c => {
			const card = card_dict[c[0]];
			if (!card) {
				warning += "ID " + c[0] + " does not correspond to a card.\n";
				return false
			}
			if (![deck.faction, "neutral", "special", "weather"].includes(card.deck)) {
				warning += "'" + card.name + "' cannot be used in a deck of faction type '" + deck.faction +"'\n";
				return false;
			}
			const group = factions[deck.faction]?.group;
			const isCyberpunkCard = /cyberpunk/i.test(card.collection || "");
			const isStarWarsCard = card.collection === "starwars";
			if (group === "cyberpunk" && !isCyberpunkCard) {
				warning += "'" + card.name + "' is not part of the Cyberpunk card pool.\n";
				return false;
			}
			if (group === "starwars" && !isStarWarsCard) {
				warning += "'" + card.name + "' is not part of the Star Wars card pool.\n";
				return false;
			}
			if (group !== "cyberpunk" && group !== "legacy-cyberpunk" && isCyberpunkCard) {
				warning += "'" + card.name + "' is not part of this deck's card pool.\n";
				return false;
			}
			if (group !== "starwars" && isStarWarsCard) {
				warning += "'" + card.name + "' is not part of this deck's card pool.\n";
				return false;
			}
			if (card.count < c[1]) {
				warning += "Deck contains " + c[1] + "/" + card.count + " available " + card_dict[c[0]].name + " cards\n";
				c[1] = card.count;
				return true;
			}
			return true;
		})
		.map(c => ({index:c[0], count:Math.min(c[1], card_dict[c[0]].count)}) );
		// prompt warning if necessary
		if (warning)
		{
			if (silent)
			{
				return null;
			}
			AudioManager.playSFX('warning');
			if (!confirm(warning + "\n\nContinue importing deck?"))
			{
				return null;
			}
		}
		return {faction: deck.faction, leader: deck.leader, cards: cards};
	}

	loadOpponentDeck(deck, silent = true)
	{
		const loadedDeck = this.loadDeck(deck, silent);
		if (!loadedDeck)
			return;
		this.opponentData = loadedDeck;
		Settings.opponentDeckCustom.set(loadedDeck);
		this.updatedCustomOpponent();
	}

	async clearOpponentDeck()
	{
		Settings.opponentDeckCustom.clear();
		this.opponentData = Settings.opponentDeckCustom.get();
		this.updatedCustomOpponent();
	}

	updatedCustomOpponent()
	{
		const factionElem = document.getElementById('op-preview-faction');
		const leaderElem = document.getElementById('op-preview-leader');
		const buttons = ['op-preview-clear', 'op-preview-open'].map(id=>document.getElementById(id));
		if (isEmpty(this.opponentData))
		{
			leaderElem.children[1].innerHTML = "Random";
			[factionElem, ...buttons].forEach(e=>e.classList.add('hide'));
		}
		else
		{
			const faction = factions[this.opponentData.faction];
			if (faction?.group === "cyberpunk") {
				factionElem.style.setProperty("background-image", faction.emblem
					? `url("${assetURL(faction.emblem)}")`
					: "none");
				factionElem.textContent = faction.emblem ? "" : faction.initials;
				factionElem.classList.toggle("op-faction-cyberpunk", !faction.emblem);
				factionElem.setAttribute("data-title", faction.name);
			} else {
				factionElem.style.setProperty('background-image', iconURL('deck_shield_' + this.opponentData.faction));
				factionElem.textContent = "";
				factionElem.classList.remove("op-faction-cyberpunk");
				factionElem.removeAttribute("data-title");
			}
			leaderElem.children[1].innerHTML = card_dict[this.opponentData.leader].name;
			[factionElem, ...buttons].forEach(e=>e.classList.remove('hide'));
		}
	}

	viewOponentCards()
	{
		if (isEmpty(this.opponentData))
			return;
		const leader = {index: this.opponentData.leader, count:1};
		const container = new CardContainer();
		container.cards = Card.getCardsFromIdCounts([leader, ...this.opponentData.cards]);
		ui.queueCarousel(container, 1, ()=>{}, ()=>true, false, true, "Oponent's deck");
	}
}

