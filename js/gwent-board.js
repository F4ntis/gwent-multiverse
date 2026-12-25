// Can make actions during turns like playing cards that it owns
class Player {
	constructor(id, name, deck, controller) {
		this.id = id;
		this.tag = (id === 0) ? "me" : "op";
		this.controller = controller || ((id === 0) ? new Controller() : new ControllerAI(this));
		
		this.hand = (id === 0) ? new Hand(document.getElementById("hand-row")) : new HandAI();
		this.grave =  new Grave( document.getElementById("grave-" + this.tag));
		this.deck = new Deck(deck.faction, document.getElementById("deck-" + this.tag));
		this.deck_data = deck;
		
		this.leader = new Card(deck.leader, this);
		this.elem_leader = document.getElementById("leader-" + this.tag);
		// A new Player is created for every game/draft round. Reuse the shared
		// leader slot instead of appending another absolute card on top of the
		// previous one (which showed an old, sometimes artless leader behind).
		const leaderHolder = this.elem_leader.children[0];
		if (leaderHolder && typeof leaderHolder.replaceChildren === "function")
			leaderHolder.replaceChildren(this.leader.elem);
		else
			this.elem_leader.appendChild(this.leader.elem);

		this.reset();
		
		this.name = name;
		document.getElementById("name-" + this.tag).innerHTML = name;
		
		document.getElementById("deck-name-" +this.tag).innerHTML = factions[deck.faction].name;
		document.getElementById("stats-" + this.tag).getElementsByClassName("profile-img")[0].children[0].children[0];
		let x = document.querySelector("#stats-" +this.tag+ " .profile-img > div > div");
		x.style.backgroundImage = factions[deck.faction].emblem
			? `url("${assetURL(factions[deck.faction].emblem)}")`
			: iconURL("deck_shield_" + deck.faction);
	}
	
	// Sets default values
	reset(){
		if ((typeof GwentRemoteController !== "undefined" && this.controller instanceof GwentRemoteController))
			this.controller.reset();
		this.grave.reset();
		this.hand.reset();
		this.deck.reset();
		this.deck.initializeFromID(this.deck_data.cards, this);
		
		// Poker is a single showdown: one round decides the match, so a lost
		// round ends the game instead of requiring two lost rounds.
		const poker = typeof game !== "undefined" && game && game.pokerMode;
		this.health = poker ? 1 : 2;
		this.total = 0;
		this.passed = false;
		this.handsize = this.deck.faction === "nomads" ? 11 : 10;
		this.cyberDavidUsed = false;
		this.winning = false;
	
		this.enableLeader();
		this.setPassed(false);
		document.getElementById("gem1-" +this.tag).classList.add("gem-on");
		document.getElementById("gem2-" +this.tag).classList.toggle("gem-on", !poker);
	}
	
	// Returns the opponent Player
	opponent(){
		return board.opponent(this);
	}
	
	// Updates the player's total score and notifies the gamee
	updateTotal(n){
		this.total += n;
		document.getElementById("score-total-" + this.tag).children[0].innerHTML = this.total;
		board.updateLeader();
	}
	
	// Puts the player in the winning state
	setWinning(isWinning) {
		if (this.winning ^ isWinning) {
			const score = document.getElementById("score-total-" + this.tag);
			score.classList.toggle("score-leader", isWinning);
			if (isWinning) {
				score.classList.remove("score-leader-pop");
				void score.offsetWidth;
				score.classList.add("score-leader-pop");
				window.setTimeout(() => score.classList.remove("score-leader-pop"), 720);
			}
		}
		this.winning = isWinning;
	}
	
	// Puts the player in the passed state
	setPassed(hasPassed) {
		// Force the exact state so a stale class from a previous game cannot
		// survive into a fresh hand.
		document.getElementById("passed-" + this.tag).classList.toggle("passed", hasPassed);
		this.passed = hasPassed;
	}
	
	// Sets up board for turn
	async startTurn(runId = game.runId){
		if (!game.isCurrentRun(runId) || game.currPlayer !== this) return;
		this.turnRunId = runId;
		document.getElementById("stats-" + this.tag).classList.add("current-turn");
		if (this.leaderAvailable)
			this.elem_leader.children[1].classList.remove("hide");
		
		if (this === player_me) {
			document.getElementById("pass-button").classList.remove("noclick");
		}
		
		if (this.controller instanceof ControllerAI || (typeof GwentRemoteController !== "undefined" && this.controller instanceof GwentRemoteController)) {
			try {
				await this.controller.startTurn(this, runId);
			} catch (error) {
				// A bug in the bot or in a card must not leave the match frozen.
				console.error("Opponent turn failed", error);
				game.placedEffectsActive = false;
				if (game.isCurrentRun(runId) && game.currPlayer === this) this.passRound(runId);
			}
		}
		if (!game.isCurrentRun(runId) && this === player_me)
			document.getElementById("pass-button").classList.add("noclick");
	}
	
	// Passes the round and ends the turn
	passRound(runId = this.turnRunId === undefined ? game.runId : this.turnRunId, onlineActionReady = false){
		if (this.passed || !game.isCurrentRun(runId)) return;
		if (this === player_me && window.GwentOnline && typeof window.GwentOnline.isGuestInput === "function" &&
			window.GwentOnline.isGuestInput()) {
			window.GwentOnline.sendIntent({ kind: "pass" });
			return;
		}
		if (!onlineActionReady && shouldSubmitOnlineAction(this)) {
			return window.GwentOnline.beginLocalEngineAction("pass", {})
				.then(actionId => {
					game.activeOnlineActionId = actionId;
					this.passRound(runId, true);
				})
				.catch(error => window.GwentOnline.reportError(error));
		}
		this.setPassed(true);
		EventManager.roundPassed.dispatch(this, game.roundCount);
		this.endTurn(runId);
	}
	
	// Plays a scorch card
	async playScorch(card){
		await this.playCardAction(card, async () => await ability_dict["scorch"].activated(card));
	}
	
	// Plays a card to a specific row
	async playCardToRow(card, row){
		const rowName = typeof row === "string" ? row :
			row === weather ? "weather" :
			row && (row.type || row.elem_parent?.dataset?.row || row.elem?.dataset?.row);
		// Resolve string row names against the player executing this action.
		// Do not let a stale card.holder decide which side of the mirrored board
		// receives a remote guest's card.
		const targetRow = typeof row === "string"
			? (row === "weather" ? weather : board.getRow(card, rowName, this))
			: row;
		if (!targetRow) throw new Error("The selected destination row is not available.");
		const rowSideUserId = targetRow !== weather && window.GwentOnlineMatch &&
			typeof window.GwentOnlineMatch.getRowSideUserId === "function"
			? window.GwentOnlineMatch.getRowSideUserId(targetRow) : null;
		await this.playCardAction(
			card,
			async () => await board.moveTo(card, targetRow, this.hand),
			rowName ? Object.assign(
				{ row: rowName },
				rowSideUserId ? { rowSideUserId: rowSideUserId } : {}
			) : {}
		);
	}
	
	// Plays a card to the board
	async playCard(card){
		await this.playCardAction(card, async () => await card.autoplay(this.hand));
	}
	
	// Shows a preview of the card being played, plays it to the board and ends the turn
	async playCardAction(card, action, payload = {}){
		const runId = this.turnRunId === undefined ? game.runId : this.turnRunId;
		if (this.passed || game.currPlayer !== this || !game.isCurrentRun(runId)) return;
		if (this === player_me && window.GwentOnline && typeof window.GwentOnline.isGuestInput === "function" &&
			window.GwentOnline.isGuestInput()) {
			window.GwentOnline.sendIntent(Object.assign({ kind: "play", cardName: card.name, cardUid: card.uid }, payload));
			return;
		}
		if (shouldSubmitOnlineAction(this)) {
			try {
				game.activeOnlineActionId = await window.GwentOnline.beginLocalEngineAction(
					"play_card",
					Object.assign({ cardName: card.name }, payload)
				);
			} catch (error) {
				window.GwentOnline.reportError(error);
				return;
			}
		}
		// Plain units go straight to the board; only cards with a visible effect get the enlarged preview.
		if (cardNeedsPreview(card)) {
			const abilities = card.abilities || [];
			const isScorch = abilities.some(a => a === "scorch" || a === "cyber_scorch" || /^scorch_[crs]$/.test(a));
			ui.showPreviewVisuals(card);
			const online = typeof game !== "undefined" && game.onlineMatchContext;
			let delay = this.controller instanceof ControllerAI ? 300 : (online ? 200 : 600);
			if (isScorch) delay = Math.max(delay, 900);
			await sleep(delay);
			ui.hidePreview(card);
		}
		await action();
		if (typeof cyberAfterPlay === "function") await cyberAfterPlay(this);
		if (!game.isCurrentRun(runId)) return;
		this.endTurn(runId);
	}
	
	// Handles end of turn visuals and behavior the notifies the game
	endTurn(runId = this.turnRunId === undefined ? game.runId : this.turnRunId){
		if (!game.isCurrentRun(runId) || game.currPlayer !== this) return;
		if (!this.passed && !this.canPlay())
			this.setPassed(true);
		if (this === player_me){
			document.getElementById("pass-button").classList.add("noclick");
		}
		document.getElementById("stats-" + this.tag).classList.remove("current-turn");
		this.elem_leader.children[1].classList.add("hide");
		game.endTurn(runId);
	}
	
	// Tells the the Player if it won the round. May damage health.
	endRound(win){
		if (!win) {
			if (this.health < 1)
				return;
			document.getElementById("gem" + this.health + "-" +this.tag).classList.remove("gem-on");
			this.health--;
		}
		this.setPassed(false);
		this.setWinning(false);
	}
	
	// Returns true if the Player can make any action other than passing
	canPlay() {
		return this.hand.cards.length > 0 || this.leaderAvailable;
	}
	
	// Use a leader's Activate ability, then disable the leader
	async activateLeader(runId = this.turnRunId === undefined ? game.runId : this.turnRunId) {
		if (!game.isCurrentRun(runId) || game.currPlayer !== this) return;
		if (this === player_me && window.GwentOnline && typeof window.GwentOnline.isGuestInput === "function" &&
			window.GwentOnline.isGuestInput()) {
			window.GwentOnline.sendIntent({ kind: "leader" });
			return;
		}
		if (shouldSubmitOnlineAction(this)) {
			try {
				game.activeOnlineActionId = await window.GwentOnline.beginLocalEngineAction(
					"activate_leader",
					{}
				);
			} catch (error) {
				window.GwentOnline.reportError(error);
				return;
			}
		}
		ui.showPreviewVisuals(this.leader);
		await sleep(700);
		if (!game.isCurrentRun(runId)) return;
		ui.hidePreview(this.leader);
		// The leader preview is still the active carousel; close it, otherwise the
		// ability's own carousels get queued and the ability ends before any choice.
		if (this === player_me && Carousel.curr) Carousel.curr.exit();
		await this.leader.activated[0](this.leader, this);
		if (!game.isCurrentRun(runId)) return;
		this.disableLeader();
		this.endTurn(runId);
	}
	
	// Disable access to leader ability and toggles leader visuals to off state
	disableLeader(){
		this.leaderAvailable = false;
		let elem = this.elem_leader.cloneNode(true);
		this.elem_leader.parentNode.replaceChild(elem, this.elem_leader);
		this.elem_leader = elem;
		this.elem_leader.classList.add("leader-disabled");
		this.elem_leader.children[0].classList.add("fade");
		this.elem_leader.children[1].classList.remove("hide");
		this.elem_leader.addEventListener("click", async () => await ui.viewCard(this.leader), false);
		this.elem_leader.addEventListener('mouseenter', CLICK_EVENT_SFX);
		this.elem_leader.children[0].setAttribute('data-title', "View leader");
	}
	
	// Enable access to leader ability and toggles leader visuals to on state
	enableLeader() {
		const pokerMode = typeof game !== "undefined" && game && game.pokerMode;
		this.leaderAvailable = this.leader.activated.length > 0 && !pokerMode;
		let elem = this.elem_leader.cloneNode(true);
		this.elem_leader.parentNode.replaceChild(elem, this.elem_leader);
		this.elem_leader = elem;
		this.elem_leader.classList.remove("leader-disabled");
		this.elem_leader.children[0].classList.remove("fade");
		this.elem_leader.children[1].classList.remove("hide");
		
		if (this.id === 0 && this.leaderAvailable){
			this.elem_leader.addEventListener("click", 
				async () => await ui.viewCard(this.leader, async () => {
					AudioManager.playSFX('open');
					await this.activateLeader();
		}	), false);
			this.elem_leader.children[0].setAttribute('data-title', "Play leader");
		} else {
			this.elem_leader.addEventListener("click", async () => await ui.viewCard(this.leader), false);
		}
		this.elem_leader.addEventListener('mouseenter', CLICK_EVENT_SFX);
		
		// TODO set crown color
	}
	
}

// Handles the adding, removing and formatting of cards in a container
class CardContainer {
	constructor(elem) {
		this.elem = elem;
		this.cards = [];
	}
	
	// Returns the first card that satisfies the predcicate. Does not modify container.
	findCard(predicate){
		for (let i=this.cards.length-1; i>=0; --i)
			if (predicate(this.cards[i]))
				return this.cards[i];
	}
	
	// Returns a list of cards that satisfy the predicate. Does not modify container.
	findCards(predicate){
		return this.cards.filter(predicate);
	}
	
	// Returns a list of up to n cards that satisfy the predicate. Does not modify container.
	findCardsRandom(predicate, n){
		let valid = predicate ? this.cards.filter(predicate) : this.cards;
		if (valid.length === 0)
			return [];
		if (!n || n === 1)
			return [valid[gameRandomInt(valid.length)]];
		let out = [];
		for (let i=Math.min(n, valid.length); i>0 ; --i){
			let index = gameRandomInt(valid.length);
			out.push( valid.splice(index,1)[0] );
		}
		return out;
	}
	
	// Removes and returns a list of cards that satisy the predicate.
	getCards(predicate){
		return this.cards.reduce((a,c,i) => ( predicate(c,i)?[i]:[] ).concat(a), []).map( i => this.removeCard(i));
	}
	
	// Removes and returns a card that satisfies the predicate.
	getCard(predicate) {
		for (let i=this.cards.length-1; i>=0; --i)
			if (predicate(this.cards[i]))
				return this.removeCard(i);
	}
	
	// Removes and returns any cards up to n that satisfy the predicate.
	getCardsRandom(predicate, n) {
		return this.findCardsRandom(predicate, n).map( c => this.removeCard(c) );
	}
	
	// Adds a card to the container along with its associated HTML element.
	addCard(card, index){
		if (!card)
			return;
		if (!card)
			return;
		index = index ? clamp(0, this.cards.length, index) : 0;
		this.cards.splice(index, 0, card);
		this.addCardElement(card, index);
		this.resize();
	}
	
	// Removes a card from the container along with its associated HTML element.
	removeCard(card, index){
		// Two effects can try to move the same card (e.g. weather cleared twice);
		// the second one is a no-op instead of an error that freezes the turn.
		if (this.cards.length === 0)
			return null;
		const resolvedIndex = isNumber(card) ? card : this.cards.indexOf(card);
		if (resolvedIndex < 0 || resolvedIndex >= this.cards.length)
			return null;
		card = this.cards.splice(resolvedIndex, 1)[0];
		this.removeCardElement(card, index?index:0);
		this.resize();
		return card;
	}
	
	// Adds a card to a pre-sorted CardContainer
	addCardSorted(card){
		let i = this.getSortedIndex(card);
		this.cards.splice(i, 0, card);
		return i;
	}
	
	// Returns the expected index of a card in a sorted CardContainer
	getSortedIndex(card){
		for (var i=0; i<this.cards.length; ++i)
			if (Card.compare(card, this.cards[i]) < 0)
				break;
		return i;
	}
	
	// Adds a card to a random index of the CardContainer
	addCardRandom(card){
		this.cards.push(card);
		let index = gameRandomInt(this.cards.length);
		if (index !== this.cards.length-1) {
			let t = this.cards[this.cards.length-1];
			this.cards[this.cards.length-1] = this.cards[index];
			this.cards[index] = t;
		}
		return index;
	}
	
	// Removes the HTML elemenet associated with the card from this CardContainer
	removeCardElement(card, index){
		if (this.elem)
			this.elem.removeChild(card.elem);
	}
	
	// Adds the HTML elemenet associated with the card to this CardContainer
	addCardElement(card, index){
		if (this.elem){
			if (index === this.cards.length)
				this.elem.appendChild(card.elem);
			else
				this.elem.insertBefore(card.elem, this.elem.children[index]);
		}
	}
	
	// Empty function to be overried by subclasses that resize their content
	resize(){}
	
	// Modifies the margin of card elements inside a row-like container to stack properly
	resizeCardContainer(overlap_count, gap, coef, unit = "vw", cardWidth = 4.45) {
		if (!this.elem) return;
		// The model list is authoritative; only explicit flight placeholders
		// may extend it while a card is travelling into this row.
		const cards = Array.isArray(this.cards)
			? this.cards.filter(card => card && card.elem)
			: [];
		const preview = this._onlineRowFlightPreview;
		const predicted = preview && Array.isArray(preview.cards)
			? preview.cards.filter(card => card && card.elem && !cards.includes(card))
			: [];
		const n = cards.length + predicted.length;
		const param = (n < overlap_count) ?  "" + gap + unit : defineCardRowMargin(n, coef, unit);
		for (const card of cards)
			card.elem.style.marginLeft = card.elem.style.marginRight = param;
		if (preview && preview.placeholders)
			preview.placeholders.forEach(slot => {
				if (slot) slot.style.marginLeft = slot.style.marginRight = param;
			});
		
		function defineCardRowMargin(n, coef = 0, unit = "vw"){
			return "calc((100% - (" + cardWidth + unit + " * " + n + ")) / (2*" +n+ ") - (" +coef+ unit + " * " +n+ "))";
		}
	}
	
	// Allows the row to be clicked
	setSelectable(){
		this.elem.classList.add("row-selectable");
	}
	
	// Disallows teh row to be clicked
	clearSelectable() {
		this.elem.classList.remove("row-selectable");
		for (card in this.cards)
			card.elem.classList.add("noclick");
	}
	
	// Returns the container to its default, empty state
	reset() {
		while(this.cards.length)
			this.removeCard(0);
		if (this.elem)
			while(this.elem.firstChild)
				this.elem.removeChild(this.elem.firstChild);
		this.cards = [];
		this._lastPokerRank = null;
	}
	
}

// Contians all used cards in the order that they were discarded
class Grave extends CardContainer {
	constructor(elem) {
		super(elem)
		elem.addEventListener("click", () => ui.viewCardsInContainer(this), false);
	}
	
	// Override
	addCard(card){
		this.setCardOffset(card, this.cards.length);
		if (card && this.cards.length === 0)
		{
			this.elem.addEventListener('mouseenter', CLICK_EVENT_SFX);
		}
		super.addCard(card, this.cards.length);
	}
	
	// Override
	removeCard(card){
		let n = isNumber(card) ? card : this.cards.indexOf(card);
		if (n < 0 || n >= this.cards.length)
			return null;
		if (n > -1 && this.cards.length === 1)
		{
			this.elem.removeEventListener('mouseenter', CLICK_EVENT_SFX);
		}
		return super.removeCard(card, n);
	}
	
	// Override
	removeCardElement(card, index){
		card.elem.style.left = "";
		super.removeCardElement(card, index);
		for (let i=index; i<this.cards.length; ++i){
			this.setCardOffset(this.cards[i], i);
		}
	}
	
	// Offsets the card element in the deck
	setCardOffset(card, n){
		card.elem.style.left =  -0.03 * n +"vw";
	}

}

// Contains a randomized set of cards to be drawn from
class Deck extends CardContainer {
	constructor(faction, elem){
		super(elem);
		this.faction = faction;

		this.counter = document.createElement("div");
		this.counter.classList = "deck-counter center";
		this.counter.appendChild( document.createTextNode(this.cards.length) );
		this.elem.appendChild(this.counter);
	}
	
	// Creates duplicates of cards with a count of more than one, then initializes deck
	initializeFromID(card_id_list, player){
		this.initialize(Card.expandIDCounts(card_id_list), player);
	}
	
	// Populates a this deck with a list of card data and associated those cards with the owner of this deck.
	initialize(card_data_list, player){
		// Poker mode: decks contain units only (no weather, no special cards).
		if (typeof game !== "undefined" && game && game.pokerMode)
			card_data_list = card_data_list.filter(c => c.deck !== "weather" && c.deck !== "special" && c.row !== "weather");
		for (let i=0; i<card_data_list.length; ++i) {
			let card = new Card(card_data_list[i], player);
			this.addCardRandom(card);
			this.addCardElement();
		}
		this.resize();
	}
	
	// Override
	addCard(card){
		this.addCardRandom(card);
		this.addCardElement();
		this.resize();
	}
	
	// Sends the top card to the passed hand
	async draw(hand){
		if (this.cards.length === 0)
			return;
		const card = this.cards[0];
		const movedCard = this.removeCard(card);
		if (!movedCard)
			return;
		if (hand === player_op.hand)
		{
			// The guest receives this draw in the next authoritative snapshot.
			// Its real card element can then FLIP from the deck position into hand.
			hand.addCard(movedCard);
		}
		else
		{
			await translateTo(movedCard, this, hand);
			hand.addCard(movedCard);
		}
	}
	
	// Draws a card and sends it to the container before adding a card from the
	// container back to the deck.
	// NOTE: Used only in mulligan and adds card out of order
	swap(container, card){
		if (!card)
			return;
		const index = container.cards.indexOf(card);
		this.addCard(container.removeCard(card));
		const drawnCard = this.removeCard(0);
		container.addCard(drawnCard, index);
	}
	
	// Override
	addCardElement() {
		let elem = document.createElement("div");
		elem.classList.add("deck-card");
		const faction = factions[this.faction];
		if (faction?.deckBack) {
			elem.style.backgroundImage = `url("${assetURL(faction.deckBack)}")`;
		} else if (faction) {
			// Known Witcher factions have their own back image.
			elem.style.backgroundImage = iconURL("deck_back_" + this.faction, "jpg");
		} else {
			// Only a truly unknown saved faction key needs a fallback.
			const group = String(this.faction).startsWith("nc_") ? "cyberpunk" : "witcher";
			const fallback = group === "cyberpunk" ? "nc_crew" : "realms";
			elem.style.backgroundImage = factions[fallback]?.deckBack
				? `url("${assetURL(factions[fallback].deckBack)}")`
				: iconURL("deck_back_" + fallback, "jpg");
		}
		this.setCardOffset(elem, this.cards.length-1);
		this.elem.insertBefore(elem, this.counter);
	}
	
	// Override
	removeCardElement(){
		this.elem.removeChild(this.elem.children[this.cards.length]).style.left = "";
	}
	
	// Offsets the card element in the deck
	setCardOffset(elem, n){
		elem.style.left =  -0.03 * n +"vw";
	}
	
	// Override
	resize(){
		this.counter.innerHTML = this.cards.length;
		this.setCardOffset(this.counter, this.cards.length);
	}
	
	// Override
	reset() {
		super.reset();
		this.elem.appendChild(this.counter);
	}
}

// Hand used by computer AI. Has an offscreen HTML element for card transitions.
class HandAI extends CardContainer {
	constructor() {
		super(undefined);
		this.counter = document.getElementById("hand-count-op"); 
		this.hidden_elem = document.getElementById("hand-op");
	}
	resize() {this.counter.innerHTML = this.cards.length; }
}

// Hand used by current player
class Hand extends CardContainer {
	constructor(elem){
		super(elem);
		this.counter = document.getElementById("hand-count-me");
	}
	
	// Override
	addCard(card, index){
		if (!card)
			return;
		const sortedIndex = this.getSortedIndex(card);
		if (!index)
			index = this.addCardSorted(card);
		else
			super.addCard(card, index);
		this.addCardElement(card, sortedIndex);
		this.resize();
	}
	
	// Override
	resize() {
		this.counter.innerHTML = this.cards.length;
		this.resizeCardContainer(11, 0.075, .00225);
	}
}

// Row/card click separation: card clicks belong to Card.createCardElem;
// only clicks on the empty row surface may select a destination row.
function handleBoardContainerClick(row, event) {
	const target = event && event.target;
	if (target && typeof target.closest === "function" && target.closest(".card"))
		return;
	ui.selectRow(row);
}

// Contains active cards and effects. Calculates the current score of each card and the row.
class Row extends CardContainer {
	constructor(elem) {
		super(elem?.getElementsByClassName("row-cards")[0]);
		this.type = elem?.getAttribute('data-row');
		this.elem_parent = elem;
		this.elem_special = elem?.getElementsByClassName("row-special")[0];
		this.special = null;
		this.total = 0;
		this.effects = {weather:false, halfWeather: false, bond: {}, morale: 0, horn: 0, mardroeme: 0};
		this.elem?.addEventListener("click", event => handleBoardContainerClick(this, event), true);
		this.elem_special?.addEventListener("click", event => handleBoardContainerClick(this, event));
	}
	
	// Returns a copy of the row
	getVirtualCopy(predicate = c=>true)
	{
		const copy = new Row(null);
		copy.type = this.type;
		copy.effects = {...this.effects};
		copy.effects.bond = {...this.effects.bond};
		copy.cards = this.cards.filter(predicate);
		// remove status of filtered out cards
		this.cards.filter(c=>!predicate(c)).forEach(c=>copy.updateState(c, false));
		return copy;
	}
	
	// Override
	async addCard(card) {
		if (card.isSpecial()) {
			this.special = card;
			this.elem_special.appendChild(card.elem);
		} else {
			// The flight placeholder reserves this card's destination. Remove it
			// only when the real card is committed to the row model.
			if (typeof clearOnlineRowFlightPreview === "function")
				clearOnlineRowFlightPreview(this, false);
			let index = this.addCardSorted(card);
			this.addCardElement(card, index);
			this.resize();
			await this.playPlacementAudio(card);
		}
		this.updateState(card, true);
		game.placedEffectsActive = true;
		try {
			for (let x of card.placed)
				await x(card, this);
		} finally {
			// A thrown ability must never leave card selection locked forever.
			game.placedEffectsActive = false;
		}
		if (typeof cyberRefreshConditions === "function") cyberRefreshConditions();
		card.elem.classList.add("noclick");
		await sleep(game.onlineMatchContext ? 120 : (game.currPlayer?.controller instanceof ControllerAI ? 200 : 350));
		this.updateScore();
	}

	async playPlacementAudio(card)
	{
		let key;
		if (card.abilities.includes('spy') || card.abilities.includes('vildkarrl'))
			return;
		else if (card.abilities.includes('berserker') && this.effects.mardroeme >= 1)
			return;
		else if (card.abilities.includes('decoy') || card.abilities.includes('nc_take_control') || card.abilities.includes('sw_mind_trick'))
			key = 'decoy';
		else if (card.isHero())
		{
			key = "hero";
		}
		else
		{
			switch(this.type)
			{
				case "siege":
					key = "common_siege"; break;
				case "ranged":
					key = "common_ranged"; break;
				case "close":
					key = "common_close"; break;
				default:
					return;
			}
		}
		if (key)
		{
			return await AudioManager.playSFX(key, DURATION_CARD_PLACEMENT, true);
		}
	}
	
	// Override
	removeCard(card) {
		card = isNumber(card) ? card === -1 ? this.special : this.cards[card] : card;
		if (card.isSpecial()) {
			this.special = null;
			this.elem_special.removeChild(card.elem);
		} else {
			super.removeCard(card);
			card.resetPower();
		}
		this.updateState(card, false);
		for (let x of card.removed)
			x(card);
		this.updateScore();
		if (typeof cyberRefreshConditions === "function") cyberRefreshConditions();
		return card;
	}
	
	// Override
	removeCardElement(card, index) {
		super.removeCardElement(card, index);
		let x = card.elem;
		x.style.marginLeft = x.style.marginRight = "";
		x.classList.remove("noclick");
	}
	
	// Updates a card's effect on the row
	updateState(card, activate){
		for (let x of card.abilities){
			switch (x) {
				case "morale":
				case "horn":
				case "mardroeme": this.effects[x]+= activate ? 1 : -1; break;
				// Horn-type specials: same slot and same effect as Commander's Horn.
				case "sw_rally_cry":
				case "nc_adrenaline_converter": this.effects.horn += activate ? 1 : -1; break;
				case "bond": 
					const bondKey = (card.collection === "cyberpunk" || card.collection === "starwars")
						? `${card.id()}:${card.holder.tag}` : card.id();
					if (!this.effects.bond[bondKey])
						this.effects.bond[bondKey] = 0;
					this.effects.bond[bondKey] += activate ? 1 : -1;
					break;
			}
		}
	}
	
	// Activates weather effect and visuals
	addOverlay(overlay){
		this.effects.weather = true;
		const elem = this.elem_parent?.getElementsByClassName("row-weather")[0];
		if (!elem) return this.updateScore();
		// Invalidate a pending fade-out so a quick re-application keeps its art.
		const token = String(Number(elem.dataset.weatherToken || 0) + 1);
		elem.dataset.weatherToken = token;
		elem.classList.add(overlay);
		fadeIn(elem, 500);
		this.updateScore();
	}
	
	// Deactivates weather effect and visuals
	removeOverlay(overlay){
		this.effects.weather = false;
		const elem = this.elem_parent?.getElementsByClassName("row-weather")[0];
		if (!elem) return this.updateScore();
		const token = String(Number(elem.dataset.weatherToken || 0) + 1);
		elem.dataset.weatherToken = token;
		fadeOut(elem, 500).then(() => {
			if (elem.dataset.weatherToken === token && !this.effects.weather)
				elem.classList.remove(overlay);
		});
		this.updateScore();
	}
	
	// Override
	resize(){
		// Use the rendered board's actual width, not the browser viewport width.
		// Guest battlefield cards are slightly larger, so the dense-row overlap
		// calculation must use the same width as the guest-only CSS rule.
		const guestBoard = typeof document !== "undefined" && document.body &&
			document.body.classList.contains("online-guest-board");
		this.resizeCardContainer(10, 0.09, .00275, "cqw", guestBoard ? 4.55 : 4.45);
	}
	
	// Updates the row's score by summing the current power of its cards
	updateScore() {
		let total = 0;
		for (let card of this.cards) {
			total += this.cardScore(card);
		}
		// Poker mode: row bonus is applied to row total (not to individual card power).
		const pokerState = { active: false, hand: null, count: this.cards.length, ownCount: 0, blocked: false, overflow: false };
		const pokerConfig = (typeof POKER_CONFIG !== "undefined") ? POKER_CONFIG : null;
		if (game.pokerMode && pokerConfig && typeof evaluateRow === "function") {
			pokerState.active = true;
			const player = this.elem_parent.parentElement.id === "field-op" ? player_op : player_me;
			const rowCards = this.cards;
			const ownCards = rowCards.filter(c => c && (c.owner || c.holder) === player);
			pokerState.ownCount = ownCards.length;
			pokerState.count = rowCards.length;
			// Enemy spies sit in the row but take no slot; each row with a spy gets
			// only half of its combo bonus instead of being blocked.
			pokerState.spies = rowCards.length - ownCards.length;
			pokerState.blocked = false;
			pokerState.overflow = ownCards.length > pokerConfig.exactRowSize;
			if (ownCards.length === pokerConfig.exactRowSize) {
				try {
					pokerState.hand = evaluateRow(ownCards, pokerConfig);
					// Showdown scoring: the hand decides the row duel, it adds no power.
					if (pokerState.spies > 0)
						pokerState.hand = Object.assign({}, pokerState.hand, { halved: true });
					if (pokerConfig.scoring !== "showdown")
						total += Number(pokerState.hand?.bonus) || 0;
				} catch (e) {
					pokerState.hand = null;
				}
			}
		}
		let player = this.elem_parent.parentElement.id === "field-op" ? player_op : player_me;
		player.updateTotal(total - this.total);
		this.total = total;
		this.elem_parent.getElementsByClassName("row-score")[0].innerHTML = this.total;
		// Poker mode: row badge.
		this._renderPokerBadge(pokerState);
		// Defer score-circle measurements so several row updates share one layout pass.
		if (typeof scheduleAlignRowScores === "function") scheduleAlignRowScores();
		else if (typeof alignRowScores === "function") alignRowScores();
	}

	// Render or update the poker badge next to the row score.
	_renderPokerBadge(pokerState) {
		const rowScore = this.elem_parent?.getElementsByClassName("row-score")[0];
		if (!rowScore || !rowScore.parentElement) return;
		const oldBadge = rowScore.parentElement.querySelector(".poker-row-badge");
		if (oldBadge) oldBadge.remove();
		// Row highlight: colour depends on the combo currently made in this row.
		const hl = pokerState && pokerState.active && pokerState.hand && pokerState.hand.handRank !== "NONE"
			? pokerState.hand.handRank : null;
		if (hl) this.elem.dataset.pokerRank = hl; else delete this.elem.dataset.pokerRank;
		if (!pokerState || !pokerState.active) return;

		const config = (typeof POKER_CONFIG !== "undefined") ? POKER_CONFIG : { exactRowSize: 5, labels: {}, descriptions: {} };
		const badge = document.createElement("span");
		badge.className = "poker-row-badge";

		if (pokerState.blocked) {
			badge.classList.add("is-blocked");
			badge.textContent = "BLOCKED";
			badge.title = "An enemy spy in this row blocks the combo bonus.";
		} else if (pokerState.overflow) {
			badge.classList.add("is-overflow");
			badge.textContent = `${pokerState.ownCount}/${config.exactRowSize}`;
			badge.title = "This row has more than 5 cards, so it earns no combo bonus.";
		} else if (pokerState.hand) {
			if (pokerState.hand.handRank === "NONE") {
				badge.classList.add("is-none");
				badge.textContent = pokerState.hand.label || "NO COMBO";
				badge.title = config.descriptions?.[pokerState.hand.handRank] || "No matching powers and no run.";
			} else {
				badge.classList.add("is-full");
				badge.dataset.rank = pokerState.hand.handRank;
				badge.textContent = pokerState.hand.label + (pokerState.hand.halved ? " (spy -1)" : "");
				badge.title = (config.descriptions?.[pokerState.hand.handRank] || "") +
					(pokerState.hand.halved ? " An enemy spy in this row lowers the hand by one step." : "");
			}
		} else {
			badge.classList.add("is-partial");
			// Hint what the cards so far would give once the row has 5 cards.
			let hint = "";
			try {
				const counts = {};
				this.cards.filter(c => c && c.basePower > 0 && (c.owner || c.holder) === (this.elem_parent.parentElement.id === "field-op" ? player_op : player_me))
					.forEach(c => counts[c.basePower] = (counts[c.basePower] || 0) + 1);
				const v = Object.values(counts).sort((a, b) => b - a);
				const key = v[0] >= 4 ? "QUADS" : v[0] === 3 && v[1] === 2 ? "FULL_HOUSE" : v[0] === 3 ? "TRIPS"
					: v[0] === 2 && v[1] === 2 ? "TWO_PAIR" : v[0] === 2 ? "PAIR" : "";
				if (key && config.labels?.[key]) hint = " · " + config.labels[key];
			} catch (e) { /* hint is optional */ }
			badge.textContent = `${pokerState.ownCount}/${config.exactRowSize}${hint}`;
			badge.title = "The bonus counts once this row has exactly 5 friendly cards.";
		}

		// Announce a newly formed combo once per row state.
		const rank = pokerState.hand && pokerState.hand.handRank !== "NONE"
			? pokerState.hand.handRank : null;
		if (rank) {
			if (this._lastPokerRank !== rank) {
				this._lastPokerRank = rank;
				if (typeof window.announcePokerHand === "function")
					window.announcePokerHand(pokerState.hand);
			}
		} else {
			this._lastPokerRank = null;
		}

		rowScore.parentElement.appendChild(badge);
	}
	
	// Calculates and set the card's current power
	cardScore(card){
		let total = this.calcCardScore(card);
		card.setPower(total);
		return total;
	}

	// Calculate total row score without updating
	calcScore()
	{
		return this.cards.reduce((sum, card) => sum + this.calcCardScore(card), 0);
	}
	
	// Calculates the current power of a card affected by row affects
	calcCardScore(card) {
		// Decoy and the Take Control / Mind Trick board markers are worth 0,
		// even when their row has Morale or a row buff.
		if (card.isDecoy() || (typeof card.isDecoySwap === "function" && card.isDecoySwap()))
			return 0;
		// Night City (GDD v4): base â†’ row effect â†’ Pair/Bond â†’ Morale â†’ row buff.
		if ((ncIsNC(card) || ncModeActive(card) || ncIsBrothel(card)) && typeof ncScoreCard === "function") {
			return ncScoreCard(card, {
				rowEffect: this.effects.weather,
				bondCount: ncBondCount(card),
				morale: Math.max(0, this.effects.morale - (card.abilities.includes("morale") ? 1 : 0)),
				horn: Math.max(0, this.effects.horn - (card.abilities.includes("horn") ? 1 : 0)),
				doubleSpy: game.doubleSpyPower
			});
		}
		// Star Wars: weather floor 2 for Empire, Rebels morale +2, pair uses swPairWith.
		if ((typeof swIsSW === "function" && (swIsSW(card) || (typeof swModeActive === "function" && swModeActive(card)))) && typeof swScoreCard === "function") {
			return swScoreCard(card);
		}
		if (ncIsLegacyCyber(card)) {
			let total = Math.max(0, card.basePower - (card.damage || 0));
			if (card.hero) return Math.max(0, total + (card.dynamicBonus || 0));
			if (this.effects.weather && !this.effects.ignoreEffects) total = 1;
			if (game.doubleSpyPower && card.abilities.includes("spy")) total *= 2;
			const bondKey = `${card.id()}:${card.holder.tag}`;
			const bond = this.effects.bond[bondKey];
			if (isNumber(bond) && bond > 1) total *= Math.min(2, bond);
			if (!this.effects.ignoreEffects &&
				this.effects.horn - (card.abilities.includes("horn") ? 1 : 0) > 0) total *= 2;
			if (!this.effects.ignoreEffects)
				total += Math.max(0, this.effects.morale + (card.abilities.includes("morale") ? -1 : 0));
			total += card.dynamicBonus || 0;
			return Math.max(0, total);
		}
		let total = Math.max(0, card.basePower + (card.dynamicBonus || 0) - (card.damage || 0));
		if (card.hero)
			return total;
		if (this.effects.weather && !this.effects.ignoreEffects)
		{
			const weatherMin = this.effects.halfWeather ? Math.floor(total/2) : 1;
			total = Math.min(weatherMin, total);
		}
		if (game.doubleSpyPower && card.abilities.includes("spy"))
			total *= 2;
		let bond = this.effects.bond[card.id()];
		if (isNumber(bond) && bond > 1)
			total *= Number(bond);
		if (!this.effects.ignoreEffects)
			total += Math.max(0, this.effects.morale + (card.abilities.includes("morale") ? -1 : 0 ));
		if (!this.effects.ignoreEffects &&
			this.effects.horn - (card.abilities.includes("horn") ? 1 : 0) >  0 )
			total *= 2;
		return total;
	}
	
	// Applies a temporary leader horn affect that is removed at the end of the round
	async leaderHorn(){
		if (this.special !== null)
			return;
		let horn = new Card(card_dict[5], null);
		await this.addCard(horn);
		game.roundEnd.push(() => {
			if (this.special === horn) this.removeCard(horn);
			return true;
		});
	}
	
	// Applies a local scorch effect to this row
	async scorch() {
		// Poker mode: Scorch burns a card of the opponent's best combo instead.
		if (game.pokerMode && typeof window.pokerScorch === "function")
			return await window.pokerScorch(this);
		// Recalculate instead of relying on this.total: a placed Scorch card
		// triggers before Row.addCard() refreshes the row score.
		if (this.calcScore() < 10)
			return;
		const targets = this.maxUnits();
		await Promise.all(targets.map(async c => {
			await c.animate("scorch", true, false);
			await board.toGrave(c, this);
		}));
	}
	
	// Removes all cards and effects from this row
	async clear() {
		const toGrave  = this.cards.filter(c => !c.noRemove);
		if (this.special != null)
			toGrave.push(this.special);
		await Promise.all(toGrave.map(async c => await board.toGrave(c, this)));
	}

	// Returns all regular unit cards with the highest effective power
	maxUnits(){
		let max = [];
		let maxPower = -1;
		for (let i=0; i<this.cards.length; ++i){
			let card = this.cards[i];
			if (!card.isUnit())
				continue;
			// Use fresh effective power so weather, Morale, Pair/Bond and row
			// buffs are respected and placement timing cannot leave it stale.
			const power = this.calcCardScore(card);
			if (!max.length || power > maxPower)
			{
				max = [card];
				maxPower = power;
			}
			else if (power === maxPower)
				max.push(card);
		}
		return max;
	}
	
	// Override
	reset(){
		super.reset();
		while(this.special)
			this.removeCard(this.special);
		while(this.elem_special.firstChild)
			this.elem_special.removeChild(this.elem_special.firstChild);
		this.total = 0;
		this.effects = {weather:false, bond: {}, morale: 0, horn: 0, mardroeme: 0};
		const overlayElem = this.elem_parent?.getElementsByClassName("row-weather")[0];
		if (overlayElem) {
			overlayElem.dataset.weatherToken = String(Number(overlayElem.dataset.weatherToken || 0) + 1);
			overlayElem.classList.remove("frost", "fog", "rain");
			overlayElem.style.opacity = "0";
			overlayElem.classList.add("hide");
		}
	}
}

// Handles how weather effects are added and removed
class Weather extends CardContainer {
	constructor(elem) {
		super(document.getElementById("weather"));
		this.types = {
			rain: {name:"rain", count: 0, rows: []},
			fog: {name:"fog", count: 0, rows: []},
			frost: {name:"frost", count: 0, rows: []}
		}
		let i=0;
		for (let key of Object.keys(this.types))
			this.types[key].rows = [board.row[i], board.row[5-i++]];
		
		this.elem.addEventListener("click", event => handleBoardContainerClick(this, event));
	}
	
	// Adds a card if unique and clears all weather if 'clear weather' card added
	async addCard(card) {
		const isDuplicate = !!this.cards.find(c => c.name === card.name);
		super.addCard(card);
		if (typeof ncOnWeatherCardPlaced === "function") ncOnWeatherCardPlaced(card);
		AudioManager.playSFX(card.audio);
		card.elem.classList.add("noclick");
		let abilities = typeof ncWeatherAbilities === "function" ? ncWeatherAbilities(card) : card.abilities;
		if (typeof swWeatherAbilities === "function" && card && card.tags && card.tags.includes("starwars"))
			abilities = swWeatherAbilities(card);
		if (abilities.includes("clear")){
			// TODO Sunlight animation
			await sleep(250);
			await this.clearWeather();
		} else {
			this.changeWeather(card, x => ++this.types[x].count === 1, (r,t) => r.addOverlay(t.name));
			if (isDuplicate)
			{
				await sleep(400);
				await board.toGrave(card, this);
			}
		}
		await sleep(500);
	}
	
	// Override
	removeCard(card){
		if (!isNumber(card) && !this.cards.includes(card)) return null;
		if (typeof ncOnWeatherCardRemoved === "function") ncOnWeatherCardRemoved(card);
		card = super.removeCard(card);
		card.elem.classList.remove("noclick");
		this.changeWeather(card, x => --this.types[x].count === 0, (r,t) => r.removeOverlay(t.name));
		return card;
	}

	// Checks if a card's abilities are a weather type. If the predicate is met, perfom the action
	// on the type's associated rows
	changeWeather(card, predicate, action) {
		let abilities = typeof ncWeatherAbilities === "function" ? ncWeatherAbilities(card) : card.abilities;
		if (typeof swWeatherAbilities === "function" && card && card.tags && card.tags.includes("starwars"))
			abilities = swWeatherAbilities(card);
		for (let x of abilities) {
			if (x in this.types && predicate(x)){
				for (let r of this.types[x].rows)
					action(r, this.types[x]);
			}
		}
	}
	
	// Removes all weather effects and cards
	async clearWeather() {
		await Promise.all(this.cards.map((c,i)=>this.cards[this.cards.length-i-1]).map(async c => await board.toGrave(c, this)));
	}
	
	// Override
	resize() {
		this.resizeCardContainer(4, 0.075, .045);
	}
	
	// Override
	reset(){
		super.reset();
		Object.keys(this.types).map(t => this.types[t].count = 0);
		if (typeof ncWeatherEffectCounts !== "undefined")
			Object.keys(ncWeatherEffectCounts).forEach(t => delete ncWeatherEffectCounts[t]);
	}
}

// 
class Board {
	constructor() {
		this.op_score = 0;
		this.me_score = 0;
		this.row = [];
		for (let x=0; x<6; ++x) {
			let elem = document.getElementById( (x<3)?"field-op":"field-me" ).children[x%3];
			this.row[x] = new Row(elem);
		}
	}
	
	// Get the opponent of this Player
	opponent(player){
		return player === player_me ? player_op : player_me;
	}
	
	// Sends and translates a card from the source to the Deck of the card's holder
	async toDeck(card, source){
		await this.moveTo(card, "deck", source);
	}
	
	// Sends and translates a card from the source to the Grave of the card's holder
	async toGrave(card, source){
		await this.moveTo(card, "grave", source);
	}

	// Sends and translates a card from the source to the Hand of the card's holder
	async toHand(card, source) {
		await this.moveTo(card, "hand", source);
	}

	// Sends and translates a card from the source to Weather
	async toWeather(card, source) {
		await this.moveTo(card, weather, source);
	}
	
	// Sends and translates a card from the source to the Deck of the card's combat row
	async toRow(card, source) {
		let row = card.row;
		if (row === "agile")
		{
			if (card.holder.controller instanceof ControllerAI)
			{
				row = card.holder.controller.determineAgileRow(card).type;
			}
			else
			{
				row = "close";
			}
		}
		await this.moveTo(card, row, source);
	}
	
	// Sends and translates a card from the source to a specified row name or CardContainer
	// Online: tells the guest a card starts flying so it can play the same animation.
	announceMove(card, dest, source, options = {}) {
		if (!game.onlineMatchContext || !source || !card || !card.holder) return false;
		if (!(dest instanceof Row || dest === weather)) return false;
		// The source container is authoritative. card.holder can change during
		// Decoy/Take Control/Mind Trick effects and must not relabel the mover.
		const sourceIsPlayerHand = source === player_me.hand || source === player_op.hand;
		const kind = sourceIsPlayerHand ? "hand" :
			source === card.holder.deck ? "deck" :
			source === card.holder.grave ? "grave" : null;
		if (!kind || !window.GwentOnlineMatch ||
			typeof window.GwentOnlineMatch.pushSnapshot !== "function") return false;

		// Hidden-hand plays still need a lightweight flight stand-in. Deck and
		// grave moves are animated from the real card's previous rect during
		// snapshot reconciliation, which gives each card its own final row slot.
		if (kind === "hand" && !options.suppressMoveHint &&
			typeof window.GwentOnlineMatch.sendMoveHint === "function") {
			window.GwentOnlineMatch.sendMoveHint(card, dest, kind, source);
		}
		return true;
	}

	async moveTo(card, dest, source) {
		if (!card)
			return;
		if (isString(dest))
			dest = this.getRow(card, dest);
		const hintSource = this.announceMove(card, dest, source);
		const playedFromHand = (card.collection === "cyberpunk" || card.collection === "starwars") &&
			dest instanceof Row && (source === player_me.hand || source === player_op.hand);
		const preserveBoardState = source instanceof Row && dest instanceof Row;
		if (playedFromHand) card.playedFromHand = true;
		if (preserveBoardState) card.preserveBoardState = true;
		try {
			await translateTo(card, source ? source : null, dest);
			const movedCard = source ? source.removeCard(card) : card;
			if (movedCard)
				await dest.addCard(movedCard);
		} finally {
			// A move_hint is only snapshot-visible after the authoritative model
			// has completed (or rejected) the corresponding engine movement.
			// Commit before the coalesced snapshot flushes so its event watermark
			// cannot include an in-flight move from a later card in the same effect.
			if (hintSource && window.GwentOnlineMatch) {
				if (typeof window.GwentOnlineMatch.commitMoveHint === "function")
					window.GwentOnlineMatch.commitMoveHint(card);
				if (typeof window.GwentOnlineMatch.pushSnapshot === "function")
					window.GwentOnlineMatch.pushSnapshot();
			}
			if (playedFromHand) delete card.playedFromHand;
			if (preserveBoardState) delete card.preserveBoardState;
		}
	}
	
	// Sends and translates a card from the source to a row name associated with the passed player
	async addCardToRow(card, row_name, player, source, options = {}) {
		let row = this.getRow(card, row_name, player);
		const hinted = this.announceMove(card, row, source, options);
		try {
			await translateTo(card, source, row);
			await row.addCard(card);
		} finally {
			if (hinted && window.GwentOnlineMatch) {
				if (typeof window.GwentOnlineMatch.commitMoveHint === "function")
					window.GwentOnlineMatch.commitMoveHint(card);
				if (!options.deferSnapshot &&
					typeof window.GwentOnlineMatch.pushSnapshot === "function")
					window.GwentOnlineMatch.pushSnapshot();
			}
		}
	}
	
	// Returns the CardCard associated with the row name that the card would be sent to
	getRow(card, row_name, player){
		player = player ? player : card ? card.holder : player_me;
		let isMe = player === player_me;
		let isSpy = card.abilities.includes("spy");
		switch (row_name) {
			case "weather": return weather; break;
			case "close":  return this.row[ isMe^isSpy ? 3 : 2];
			case "ranged": return this.row[ isMe^isSpy ? 4 : 1];
			case "siege":  return this.row[ isMe^isSpy ? 5 : 0];
			case "grave": return player.grave;
			case "deck": return player.deck;
			case "hand": return player.hand;
			default: console.error( card.name + " sent to incorrect row \"" +row_name+ "\" by " +card.holder.name );
		}
	}
	
	// Updates which player currently is in the lead
	updateLeader() {
		const dif = this.pokerMode() ? this.pokerDif() : player_me.total - player_op.total;
		player_me.setWinning(dif > 0);
		player_op.setWinning(dif < 0);
	}

	pokerMode() {
		return !!(game.pokerMode && typeof pokerRowStrength === "function" && player_me && player_op && this.row.length === 6);
	}

	// Poker showdown: row k of mine duels the opposite row. Returns row results
	// from my point of view (1 win, 0 tie, -1 loss).
	pokerDuels() {
		return [0, 1, 2].map(k => {
			const mine = this.row[3 + k], theirs = this.row[2 - k];
			const a = pokerRowStrength(mine.cards, player_me), b = pokerRowStrength(theirs.cards, player_op);
			return { me: mine, op: theirs, a, b, result: (mine.cards.length || theirs.cards.length) ? pokerCompare(a, b) : 0 };
		});
	}

	// Positive when I am ahead: rows won first, total power only breaks a tie.
	pokerDif() {
		const duels = this.pokerDuels();
		duels.forEach(d => {
			const mark = d.result > 0 ? "win" : d.result < 0 ? "lose" : "tie";
			const other = d.result > 0 ? "lose" : d.result < 0 ? "win" : "tie";
			if (d.me.elem_parent) d.me.elem_parent.dataset.pokerDuel = mark;
			if (d.op.elem_parent) d.op.elem_parent.dataset.pokerDuel = other;
		});
		const wins = duels.reduce((n, d) => n + d.result, 0);
		return wins !== 0 ? wins * 1000 : player_me.total - player_op.total;
	}

	async clearRound()
	{
		await Promise.all([
			await weather.clearWeather(),
			...board.row.map(async row => await row.clear())
		]);
	}
}


