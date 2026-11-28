"use strict"

class Enum {constructor(val){this.val = val;} toString(){return this.val;}};

const DURATION_CARD_PLACEMENT = 1000;

const DUR_FADE_STEP = 10;

const CLICK_EVENT_SFX = () => AudioManager.playSFX('ui_card');

const addMouseEnterSFXBySelector = selector => {
	[...document.querySelectorAll(selector)].forEach(e =>
	e.addEventListener('mouseenter', CLICK_EVENT_SFX));
};

class Controller {}

// Makes decisions for the AI opponent player
class ControllerAI {
	constructor(player) {
		this.player = player;
	}
	
	// Collects data and weighs options before taking a weighted random action
	async startTurn(player){
		if (player.opponent().passed && (player.winning || 
				player.deck.faction === "nilfgaard" && player.total === player.opponent().total) ){
			await player.passRound();
			return;
		}
		let data_max = this.getMaximums();
		let data_board = this.getBoardData();
		let weights = player.hand.cards.map(c => 
			({weight: this.weightCard(c, data_max, data_board), action: async () => await this.playCard(c, data_max, data_board)}) );
		if (player.leaderAvailable)
			weights.push( {weight: this.weightLeader(player.leader, data_max, data_board), action: async () => await player.activateLeader()} );
		weights.push( {weight: this.weightPass(), action: async () => await player.passRound()} );
		let weightTotal = weights.reduce( (a,c) => a + c.weight, 0);
		if (weightTotal === 0){
			for (let i=0; i<player.hand.cards.length; ++i) {
				let card = player.hand.cards[i];
				if (card.row === "weather" && this.weightWeather(card) > -1 || card.abilities.includes("avenger")) {
					await weights[i].action();
					return;
				}
			}
			await player.passRound();
		} else {
			let rand = randomInt(weightTotal);
			for (var i=0; i < weights.length; ++i) {
				rand -= weights[i].weight;
				if (rand < 0)
					break;
			}
			await weights[i].action();
		}
	}
	
	// Collects data about card with the hightest power on the board
	getMaximums(){
		let rmax = board.row.map(r =>  ({row: r, cards: r.cards.filter(c => c.isUnit()).reduce( (a,c) => 
			(!a.length|| a[0].power < c.power) ? [c] : a[0].power === c.power ? a.concat([c]) : a
		, []) }) );
		
		let max = rmax.filter((r,i) => r.cards.length && i < 3).reduce((a,r) => Math.max(a, r.cards[0].power), 0);
		let max_me = rmax.filter((r,i) => i < 3 && r.cards.length && r.cards[0].power === max).reduce((a,r) => 
			a.concat(r.cards.map(c => ({row:r, card:c})))
		, []);
		
		max = rmax.filter((r,i) => r.cards.length && i > 2).reduce((a,r) => Math.max(a, r.cards[0].power), 0);
		let max_op = rmax.filter((r,i) => i > 2 && r.cards.length && r.cards[0].power === max).reduce((a,r) => 
			a.concat(r.cards.map(c => ({row:r, card:c})))
		, []);
		
		return {rmax: rmax, me: max_me, op: max_op};
	}
	
	// Collects data about the types of cards on the board and in each player's graves
	getBoardData(){
		let data = this.countCards(new CardContainer());
		Object.keys([0,1,2]).map(i => board.row[i]).forEach(r => this.countCards(r, data));
		data.grave_me = this.countCards(this.player.grave);
		data.grave_op = this.countCards(this.player.opponent().grave);
		return data;
	}
	
	// Catalogs the kinds of cards in a given CardContainer
	countCards(container, data){
		data = data ? data : {spy: [], medic: [], bond: {}, scorch: []};
		container.cards.filter(c => c.isUnit()).forEach(c => {
			for (let x of c.abilities) {
				switch (x) {
					case "spy":
					case "medic":
						data[x].push(c);
						break;
					case "scorch_r": case "scorch_c": case "scorch_s":
						data["scorch"].push(c);
						break;
					case "bond":
						if (!data.bond[c.name])
							data.bond[c.name] = 0;
						data.bond[c.name]++;
				}
			}
		});
		return data;
	}
	
	// Swaps a card from the hand with the deck if beneficial
	redraw() {
		const card = this.discardOrder({holder:this.player})[0];
		if (card && card.power < 15) {
			this.player.deck.swap(this.player.hand, card);
		}
	}
	
	// Orders discardable cards from most to least discardable
	discardOrder(card) {
		let cards = [];
		let groups = {};
		let musters = card.holder.hand.cards.filter(c => c.abilities.includes("muster"));
		while (musters.length > 0) {
			let curr = musters.pop();
			let i = curr.name.indexOf('-');
			let name = i === -1 ? curr.name : curr.name.substring(0, i).trim();
			if (!groups[name])
				groups[name] = [];
			let group = groups[name];
			group.push(curr);
			for (let j=musters.length-1; j>=0; j--)
				if (musters[j].name.startsWith(name))
					group.push( musters.splice(j,1)[0] );
		}
		
		for (let group of Object.values(groups)) {
			group.sort(Card.compare);
			group.pop();
			cards.push(...group);
		}
		
		let weathers = card.holder.hand.cards.filter(c => c.row === "weather");
		if (weathers.length > 1){
			weathers.splice(randomInt(weathers.length), 1);
			cards.push(...weathers);
		}
		
		let normal = card.holder.hand.cards.filter(c => c.abilities.length === 0);
		normal.sort(Card.compare);
		cards.push(...normal);
		return cards;
	}
	
	// Tells the Player that this object controls to play a card
	async playCard(c, max, data){
		if (c.isSpecial() && c.abilities.includes("horn"))
			await this.horn(c);
		else if (c.isSpecial() && c.abilities.includes("mardroeme"))
			await this.mardroeme(c);
		else if (c.isDecoy())
			await this.decoy(c, max, data);
		else if (c.abilities.includes("scorch"))
			await this.scorch(c, max, data);
		else if (c.abilities.includes("cyber_scorch")) {
			await cyberScorch(c);
			await board.toGrave(c, c.holder.hand);
		}
		else
			await this.player.playCard(c);
	}
	
	// Plays a Commander's Horn to the most beneficial row. Assumes at least one viable row.
	async horn(card){
		let rows = [0,1,2].map(i => board.row[i]).filter(r => r.special === null);
		let max_row;
		let max = 0;
		for (let i=0; i<rows.length; ++i) {
			let r = rows[i];
			let dif = [0, 0];
			this.calcRowPower(r, dif, true);
			r.effects.horn++;
			this.calcRowPower(r, dif, false);
			r.effects.horn--;
			let score = dif[1] - dif[0];
			if (max < score){
				max = score;
				max_row = r;
			}
		}
		await this.player.playCardToRow(card, max_row);
	}
	
	// Plays a Mardroeme to the most beneficial row. Assumes at least one viable row.
	async mardroeme(card){ // TODO skellige
		let row, max = 0;
		for (let i=1; i<3; i++){
			let curr = this.weightMardroemeRow(card, board.row[i]);
			if (curr > max){
				max = curr;
				row = board.row[i];
			}
		}
		await this.player.playCardToRow(card, row);
	}
	
	// Selects a card to remove from a Grave. Assumes at least one valid card.
	medic(card, grave){
		let data = this.countCards(grave);
		let targ;
		if (data.spy.length){
			let min = data.spy.reduce( (a,c) => Math.min(a, c.power), Number.MAX_VALUE);
			targ = data.spy.filter(c => c.power === min)[0];
		} else if (data.medic.length) {
			let max = data.medic.reduce( (a,c) => Math.max(a, c.power), Number.MIN_VALUE);
			targ = data.medic.filter(c => c.power === max)[0];
		} else if (data.scorch.length) {
			targ = data.scorch[randomInt(data.scorch.length)];
		} else {
			let units = grave.findCards(c => c.isUnit());
			targ = units.reduce( (a,c) => a.power < c.power ? c : a, units[0] );
		}
		return targ;
	}
	
	// Selects a card to return to the Hand and replaces it with a Decoy. Assumes at least one valid card.
	async decoy(card, max, data) {
		let targ, row;
		if (data.spy.length){
			let min = data.spy.reduce( (a,c) => Math.min(a, c.power), Number.MAX_VALUE);
			targ = data.spy.filter(c => c.power === min)[0];
		} else if (data.medic.length) {
			targ = data.medic[randomInt(data.medic.length)];
		} else if (data.scorch.length) {
			targ = data.scorch[randomInt(data.scorch.length)];
		} else {
			let pairs = max.rmax.filter((r,i) => i<3 && r.cards.length).reduce((a,r) => 
				r.cards.map(c => ({r:r.row, c:c})).concat(a)
			, []);
			let pair = pairs[randomInt(pairs.length)];
			targ = pair.c;
			row = pair.r;
		}
		
		for (let i = 0; !row ; ++i){
			if (board.row[i].cards.indexOf(targ) !== -1){
				row = board.row[i];
				break;
			}
		}
		
		setTimeout(async () => {
			const owner = targ.owner || targ.holder;
			targ.holder = owner;
			await board.moveTo(targ, owner.hand, row);
		}, 1000);
		await this.player.playCardToRow(card, row);
	}
	
	// Tells the controlled Player to play the Scorch card
	async scorch(card, max, data){
		await this.player.playScorch(card);
	}

	// Gets the row that would be best for the passed agile card
	determineAgileRow(card)
	{
		const close = board.getRow(card, "close", card.holder);
		const ranged = board.getRow(card, "ranged", card.holder);
		const vClose = close.getVirtualCopy();
		const vRanged = ranged.getVirtualCopy();
		vClose.cards.push(card);
		vClose.updateState(card, true);
		vRanged.cards.push(card);
		vRanged.updateState(card, true);
		const dif = (vClose.calcScore() - close.calcScore()) - (vRanged.calcScore() - ranged.calcScore());
		return dif > 0 ? close : dif < 0 ? ranged : Math.random() >0.5 ? close : ranged; 
	}

	// Assigns a weight for how likely the conroller is to Pass the round
	weightPass(){
		if (this.player.health === 1)
			return 0;
		let dif = this.player.opponent().total - this.player.total;
		if (dif > 30)
			return 100;
		if (dif < -30 && this.player.opponent().handsize - this.player.handsize > 2)
			return 100;
		return Math.floor(Math.abs(dif));
	}
	
	// Assigns a weight for how likely the controller is to activate its leader ability
	weightLeader(card, max, data) {
		let w = ability_dict[card.abilities[0]].weight;
		if (ability_dict[card.abilities[0]].weight) {
			let score = w(card, this, max, data);
			return score;
		}
		return 10 + (game.roundCount-1) * 15;
	}
	
	// Assigns a weight for how likely the controller will use a scorch-row card
	weightScorchRow(card, max, row_name) {
		let index = 3 + (row_name==="close" ? 0 : row_name==="ranged" ? 1 : 2);
		if (board.row[index].total < 10)
			return 0;
		let score = max.rmax[index].cards.reduce((a,c) => a + c.power, 0);
		return score;
	}
	
	// Calculates a weight for how likely the conroller will use horn on this row
	weightHornRow(card, row){
		return row.special !== null ? 0 : this.weightRowChange(card, row);
	}
	
	// Calculates weight for playing a card on a given row, min 0
	weightRowChange(card, row){
		return Math.max(0, this.weightRowChangeTrue(card, row));
	}
	
	// Calculates weight for playing a card on the given row
	weightRowChangeTrue(card, row) {
		let dif = [0,0];
		this.calcRowPower(row, dif, true);
		row.updateState(card, true);
		this.calcRowPower(row, dif, false);
		if (!card.isSpecial())
			dif[0] -= row.calcCardScore(card);
		row.updateState(card, false);
		return dif[1] - dif[0];
	}
	
	// Calculates the weight for playing a weather card
	weightWeather(card) {
		let rows;
		if (card.abilities.includes("clear"))
			rows = Object.values(weather.types).filter(t => t.count > 0).flatMap(t => t.rows);
		else
			rows = Object.values(weather.types).filter(t => t.count === 0 && t.name === card.abilities[0]).flatMap(t => t.rows);
		if (!rows.length)
			return 1;
		let dif = [0,0];
		rows.forEach( r => {
			let state = r.effects.weather;
			this.calcRowPower(r, dif, true);
			r.effects.weather = !state;
			this.calcRowPower(r, dif, false);
			r.effects.weather = state;
		});
		return dif[1] - dif[0];
	}
	
	// Calculates the weight for playing a mardroeme card
	weightMardroemeRow(card, row){
		if (card.name === "Mardroeme" && row.special !== null)
			return 0;
		let ermion = card.holder.hand.cards.filter(c => c.name === "Ermion").length > 0;
		if (ermion && card.name !== "Ermion" && row === board.row[1])
			return 0;
		let name = row === board.row[1] ? "Young Berserker" : "Berserker";
		let n = row.cards.filter(c => c.name === name).length;
		let weight = row === board.row[2] ? 10*n : 8*n*n - 2*n
		return Math.max(1, weight);
	}
	
	// Calculates the weight for cards with the medic ability
	weightMedic(data, score, owner){
		let units = owner.grave.findCards(c => c.isUnit());
		let grave = data["grave_" + owner.opponent().tag];
		return !units.length ? Math.min(1,score) : score + (grave.spy.length ? 50 : grave.medic.length ? 15 : grave.scorch.length  ? 10 : this.player.health === 1 ? 1 : 0);
	}
	
	// Calculates the weight for cards with the berserker ability
	weightBerserker(card, row, score){
		if (card.holder.hand.cards.filter(c => c.abilities.includes("mardroeme")).length < 1 && !row.effects.mardroeme > 0)
			return score;
		score -= card.basePower;
		if (card.row === "close")
			score += 14;
		else {
			let n = 0;
			if (!row.effects.mardroeme)
				n = row.cards.filter(c => c.name === "Young Berserker").length;
			else
				n = row.cards.filter(c => "Transformed Young Vildkaarl").length;
			score = 8*((n+1)*(n+1) - n*n) + n*score;
		}
		return Math.max(1, score);
	}
	
	// Calculates the weight for a weather card if played from the deck
	weightWeatherFromDeck(card, weather_id) {
		if (card.holder.deck.findCard(c => c.abilities.includes(weather_id)) === undefined)
			return 0;
		return this.weightCard({abilities:[weather_id], row:"weather"});
	}
	
	// Assigns a weights for how likely the controller with play a card from its hand
	weightCard(card, max, data){
		if (ncIsNC(card) && card.faction === "special" && typeof ncAIWeightSpecial === "function")
			return ncAIWeightSpecial(card);
		if (card.isDecoy())
			return data.spy.length ? 50 : data.medic.length ? 15 : data.scorch.length  ? 10 : max.me.length ? 1 : 0;
		if (card.isSpecial() && card.abilities.includes("horn")) {
			let rows = [0,1,2].map(i => board.row[i]).filter(r => r.special === null);
			if (!rows.length)
				return 0;
			rows = rows.map(r => this.weightHornRow(card, r) );
			return Math.max(...rows)/2;
		}
		
		if (card.abilities) {
			if (card.abilities.includes("scorch") || card.abilities.includes("cyber_scorch")) {
				let power_op = max.op.length ? max.op[0].card.power : 0;
				let power_me = max.me.length ? max.me[0].card.power : 0;
				let total_op = power_op * max.op.length;
				let total_me = power_me * max.me.length;
				return power_me > power_op ? 0 : power_me < power_op ? total_op : Math.max(0, total_op - total_me);
			}
			if (card.abilities.includes("decoy")) {
				return data.spy.length ? 50 : data.medic.length ? 15 : data.scorch.length  ? 10 : max.me.length ? 1 : 0;
			}
			if (card.abilities.includes("mardroeme")) {
				let rows = [1,2].map(i => board.row[i]);
				return Math.max(...rows.map(r => this.weightMardroemeRow(card, r)) );
			}
		}
		
		if (card.row === "weather") {
			return Math.max(0, this.weightWeather(card));
		}
		
		let row;
		if (card.row === 'agile')
			row = this.determineAgileRow(card);
		else
			row = board.getRow(card, card.row === "agile" ? "close" : card.row, this.player);
		let score = row.calcCardScore(card);
		switch(card.abilities[card.abilities.length -1])
		{
			case "bond": 
			case "morale":
			case "horn":
				score = this.weightRowChange(card, row); break;
			case "medic": 
				score = this.weightMedic(data, score, card.holder);	break;
			case "spy": score = 15 + score; break;
			case "muster": score *= 3; break;
			case "scorch_c":
				score = Math.max(1, this.weightScorchRow(card, max, "close")); break;
			case "scorch_r": 
				score = Math.max(1, this.weightScorchRow(card, max, "ranged")); break;
			case "scorch_s":
				score = Math.max(1, this.weightScorchRow(card, max, "siege")); break;
			case "berserker":
				score = this.weightBerserker(card, row, score); break;
			case "avenger": case "avenger_kambi":
				return score + ability_dict[card.abilities[card.abilities.length -1]].weight();
		}
		
		return score;
	}
	
	// Calculates the current power of a row associated with each Player
	calcRowPower(r, dif, add){
		r.findCards(c => c.isUnit()).forEach(c => {
			let p = r.calcCardScore(c); 
			c.holder === this.player ? (dif[0]+= add ? p : -p) : (dif[1]+= add ? p : -p);
		});
	}
}

// Can make actions during turns like playing cards that it owns
class Player {
	constructor(id, name, deck) {
		this.id = id;
		this.tag = (id === 0) ? "me" : "op";
		this.controller = (id === 0) ? new Controller() : new ControllerAI(this);
		
		this.hand = (id === 0) ? new Hand(document.getElementById("hand-row")) : new HandAI();
		this.grave =  new Grave( document.getElementById("grave-" + this.tag));
		this.deck = new Deck(deck.faction, document.getElementById("deck-" + this.tag));
		this.deck_data = deck;
		
		this.leader = new Card(deck.leader, this);
		this.elem_leader = document.getElementById("leader-" + this.tag);
		this.elem_leader.children[0].appendChild( this.leader.elem );

		this.reset();
		
		this.name = name;
		document.getElementById("name-" + this.tag).innerHTML = name;
		
		document.getElementById("deck-name-" +this.tag).innerHTML = factions[deck.faction].name;
		document.getElementById("stats-" + this.tag).getElementsByClassName("profile-img")[0].children[0].children[0];
		let x = document.querySelector("#stats-" +this.tag+ " .profile-img > div > div");
		x.style.backgroundImage = factions[deck.faction].emblem
			? `url("${factions[deck.faction].emblem}")`
			: iconURL("deck_shield_" + deck.faction);
	}
	
	// Sets default values
	reset(){
		this.grave.reset();
		this.hand.reset();
		this.deck.reset();
		this.deck.initializeFromID(this.deck_data.cards, this);
		
		this.health = 2;
		this.total = 0;
		this.passed = false;
		this.handsize = this.deck.faction === "nomads" ? 11 : 10;
		this.cyberDavidUsed = false;
		this.winning = false;
	
		this.enableLeader();
		this.setPassed(false);
		document.getElementById("gem1-" +this.tag).classList.add("gem-on");
		document.getElementById("gem2-" +this.tag).classList.add("gem-on");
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
		if (this.winning ^ isWinning)
			document.getElementById("score-total-" + this.tag).classList.toggle("score-leader");
		this.winning = isWinning;
	}
	
	// Puts the player in the passed state
	setPassed(hasPassed) {
		if (this.passed ^ hasPassed)
			document.getElementById("passed-" + this.tag).classList.toggle("passed");
		this.passed = hasPassed;
	}
	
	// Sets up board for turn
	async startTurn(){
		document.getElementById("stats-" + this.tag).classList.add("current-turn");
		if (this.leaderAvailable)
			this.elem_leader.children[1].classList.remove("hide");
		
		if (this === player_me) {
			document.getElementById("pass-button").classList.remove("noclick");
		}
		
		if (this.controller instanceof ControllerAI) {
			await this.controller.startTurn(this);
		}
	}
	
	// Passes the round and ends the turn
	passRound(){
		this.setPassed(true);
		EventManager.roundPassed.dispatch(this, game.roundCount);
		this.endTurn();
	}
	
	// Plays a scorch card
	async playScorch(card){
		await this.playCardAction(card, async () => await ability_dict["scorch"].activated(card));
	}
	
	// Plays a card to a specific row
	async playCardToRow(card, row){
		await this.playCardAction(card, async () => await board.moveTo(card, row, this.hand));
	}
	
	// Plays a card to the board
	async playCard(card){
		await this.playCardAction(card, async () => await card.autoplay(this.hand));
	}
	
	// Shows a preview of the card being played, plays it to the board and ends the turn
	async playCardAction(card, action){
		ui.showPreviewVisuals(card);
		await sleep(1000);
		ui.hidePreview(card);
		await action();
		if (typeof cyberAfterPlay === "function") await cyberAfterPlay(this);
		this.endTurn();
	}
	
	// Handles end of turn visuals and behavior the notifies the game
	endTurn(){
		if (!this.passed && !this.canPlay())
			this.setPassed(true);
		if (this === player_me){
			document.getElementById("pass-button").classList.add("noclick");
		}
		document.getElementById("stats-" + this.tag).classList.remove("current-turn");
		this.elem_leader.children[1].classList.add("hide");
		game.endTurn()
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
	async activateLeader() {
		ui.showPreviewVisuals(this.leader);
		await sleep(1500);
		ui.hidePreview(this.leader);
		await this.leader.activated[0](this.leader, this);
		this.disableLeader();
		this.endTurn();
	}
	
	// Disable access to leader ability and toggles leader visuals to off state
	disableLeader(){
		this.leaderAvailable = false;
		let elem = this.elem_leader.cloneNode(true);
		this.elem_leader.parentNode.replaceChild(elem, this.elem_leader);
		this.elem_leader = elem;
		this.elem_leader.children[0].classList.add("fade");
		this.elem_leader.children[1].classList.add("hide");
		this.elem_leader.addEventListener("click", async () => await ui.viewCard(this.leader), false);
		this.elem_leader.addEventListener('mouseenter', CLICK_EVENT_SFX);
		this.elem_leader.children[0].setAttribute('data-title', "View leader");
	}
	
	// Enable access to leader ability and toggles leader visuals to on state
	enableLeader() {
		this.leaderAvailable = this.leader.activated.length > 0;
		let elem = this.elem_leader.cloneNode(true);
		this.elem_leader.parentNode.replaceChild(elem, this.elem_leader);
		this.elem_leader = elem;
		this.elem_leader.children[0].classList.remove("fade");
		this.elem_leader.children[1].classList.remove("hide");
		
		if (this.id === 0 && this.leader.activated.length > 0){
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
			return [valid[randomInt(valid.length)]];
		let out = [];
		for (let i=Math.min(n, valid.length); i>0 ; --i){
			let index = randomInt(valid.length);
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
		index = index ? clamp(0, this.cards.length, index) : 0;
		this.cards.splice(index, 0, card);
		this.addCardElement(card, index);
		this.resize();
	}
	
	// Removes a card from the container along with its associated HTML element.
	removeCard(card, index){
		if (this.cards.length === 0)
			throw "Cannot draw from empty " + this.constructor.name;
		card = this.cards.splice( isNumber(card)? card : this.cards.indexOf(card) , 1)[0];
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
		let index = randomInt(this.cards.length);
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
	resizeCardContainer(overlap_count, gap, coef) {
		let n = this.elem.children.length;
		let param = (n < overlap_count) ?  "" + gap+"vw" : defineCardRowMargin(n, coef);
		let children = this.elem.getElementsByClassName("card");
		for (let x of children)
			x.style.marginLeft = x.style.marginRight = param;
		
		function defineCardRowMargin(n, coef = 0){
			return "calc((100% - (4.45vw * " + n + ")) / (2*" +n+ ") - (" +coef+ "vw * " +n+ "))";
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
		if (hand === player_op.hand)
			hand.addCard(this.removeCard(0));
		else
			await board.toHand(this.cards[0], this);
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
		elem.style.backgroundImage = factions[this.faction]?.deckBack
			? `url("${factions[this.faction].deckBack}")`
			: iconURL("deck_back_" + this.faction, "jpg");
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
		this.elem?.addEventListener("click", () => ui.selectRow(this), true);
		this.elem_special?.addEventListener("click", () => ui.selectRow(this), false, true);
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
			let index = this.addCardSorted(card);
			this.addCardElement(card, index);
			this.resize();
			await this.playPlacementAudio(card);
		}
		this.updateState(card, true);
		game.placedEffectsActive = true;
		for (let x of card.placed) 
			await x(card, this);
		game.placedEffectsActive = false;
		if (typeof cyberRefreshConditions === "function") cyberRefreshConditions();
		card.elem.classList.add("noclick");
		await sleep(600);
		this.updateScore();
	}

	async playPlacementAudio(card)
	{
		let key;
		if (card.abilities.includes('spy') || card.abilities.includes('vildkarrl'))
			return;
		else if (card.abilities.includes('berserker') && this.effects.mardroeme >= 1)
			return;
		else if (card.abilities.includes('decoy'))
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
				case "bond": 
					const bondKey = card.collection === "cyberpunk"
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
		const elem = this.elem_parent.getElementsByClassName("row-weather")[0];
		elem.classList.add(overlay);
		fadeIn(elem, 500);
		this.updateScore();
	}
	
	// Deactivates weather effect and visuals
	removeOverlay(overlay){
		this.effects.weather = false;
		const elem = this.elem_parent.getElementsByClassName("row-weather")[0];
		fadeOut(elem, 500).then(() => elem.classList.remove(overlay));	
		this.updateScore();
	}
	
	// Override
	resize(){
		this.resizeCardContainer(10, 0.075, .00325);
	}
	
	// Updates the row's score by summing the current power of its cards
	updateScore() {
		let total = 0;
		for (let card of this.cards) {
			total += this.cardScore(card);
		}
		let player = this.elem_parent.parentElement.id === "field-op" ? player_op : player_me;
		player.updateTotal(total - this.total);
		this.total = total;
		this.elem_parent.getElementsByClassName("row-score")[0].innerHTML = this.total;
		// Re-align score circles after each update (defensive)
		if (typeof alignRowScores === "function") alignRowScores();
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
		if (card.isDecoy())
			return 0;
		// Night City (GDD v4): base → row effect → Pair/Bond → Morale → row buff.
		if ((ncIsNC(card) || ncModeActive(card)) && typeof ncScoreCard === "function") {
			return ncScoreCard(card, {
				rowEffect: this.effects.weather,
				bondCount: ncBondCount(card),
				morale: Math.max(0, this.effects.morale - (card.abilities.includes("morale") ? 1 : 0)),
				horn: Math.max(0, this.effects.horn - (card.abilities.includes("horn") ? 1 : 0)),
				doubleSpy: game.doubleSpyPower
			});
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
		if (this.total >= 10)
			await Promise.all( this.maxUnits().map( async c => {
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

	// Returns all regular unit cards with the heighest power
	maxUnits(){
		let max = [];
		for (let i=0; i<this.cards.length; ++i){
			let card = this.cards[i];
			if (!card.isUnit())
				continue;
			if (!max[0] || max[0].power < card.power)
				max = [card];
			else if (max[0].power === card.power)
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
		
		this.elem.addEventListener("click",() => ui.selectRow(this), false);
	}
	
	// Adds a card if unique and clears all weather if 'clear weather' card added
	async addCard(card) {
		const isDuplicate = !!this.cards.find(c => c.name === card.name);
		super.addCard(card);
		AudioManager.playSFX(card.audio);
		card.elem.classList.add("noclick");
		if (card.abilities.includes("clear")){
			// TODO Sunlight animation
			await sleep(500);
			await this.clearWeather();
		} else {
			this.changeWeather(card, x => ++this.types[x].count === 1, (r,t) => r.addOverlay(t.name));
			if (isDuplicate)
			{
				await sleep(750);
				await board.toGrave(card, this);
			}
		}
		await sleep(1000);
	}
	
	// Override
	removeCard(card){
		card = super.removeCard(card);
		card.elem.classList.remove("noclick");
		this.changeWeather(card, x => --this.types[x].count === 0, (r,t) => r.removeOverlay(t.name));
		return card;
	}
	
	// Checks if a card's abilities are a weather type. If the predicate is met, perfom the action
	// on the type's associated rows
	changeWeather(card, predicate, action) {
		for (let x of card.abilities) {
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
	async moveTo(card, dest, source) {
		if (isString(dest))
			dest = this.getRow(card, dest);
		await translateTo(card, source ? source : null, dest);
		const playedFromHand = card.collection === "cyberpunk" && dest instanceof Row &&
			source === card.holder.hand;
		const preserveBoardState = source instanceof Row && dest instanceof Row;
		if (playedFromHand) card.playedFromHand = true;
		if (preserveBoardState) card.preserveBoardState = true;
		try {
			await dest.addCard(source ? source.removeCard(card) : card);
		} finally {
			if (playedFromHand) delete card.playedFromHand;
			if (preserveBoardState) delete card.preserveBoardState;
		}
	}
	
	// Sends and translates a card from the source to a row name associated with the passed player
	async addCardToRow(card, row_name, player, source) {
		let row = this.getRow(card, row_name, player);
		await translateTo(card, source, row);
		await row.addCard(card);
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
		let dif = player_me.total - player_op.total;
		player_me.setWinning(dif > 0);
		player_op.setWinning(dif < 0);
	}

	async clearRound()
	{
		await Promise.all([
			await weather.clearWeather(),
			...board.row.map(async row => await row.clear())
		]);
	}
}


class GameStateEnum extends Enum {};
const GameState = Object.freeze({
	CUSTOMIZE: new GameStateEnum(0),
	PLAYING: new GameStateEnum(10),
	END_SCREEN: new GameStateEnum(100)
});

class Game {
	constructor() {
		this.endScreen = document.getElementById("end-screen");
		let buttons = this.endScreen.getElementsByTagName("button");
		this.customize_elem = buttons[0];
		this.rematch_elem = buttons[1];
		this.newGame_elem = buttons[2];
		this.customize_elem.addEventListener("click", () => this.returnToCustomization(), false);
		this.rematch_elem.addEventListener("click", () => this.rematchGame(), false);
		this.newGame_elem.addEventListener("click", () => this.newOpponentGame(), false);
		this.state = GameState.CUSTOMIZE;
		this.reset();
	}
	
	reset() {
		this.firstPlayer = null;
		this.currPlayer = null;
		
		this.gameStart = [];
		this.roundStart = [];
		this.roundEnd = [];
		this.roundPostClear = [];
		this.turnStart = [];
		this.turnEnd = [];
		
		this.roundCount = 0;
		this.roundHistory = [];
		this.roundDamage = 0;
		this.lastRoundWinner = null;
		this.cyberMedicDepth = 0;
		if (typeof cyberResetEffects === "function") cyberResetEffects();
		
		this.randomRespawn = false;
		this.doubleSpyPower = false;

		this.placedEffectsActive = false; //TODO replace with propper game state
		
		weather.reset();
		board.row.forEach(r => r.reset());
	}
	
	// Sets up player faction abilities and psasive leader abilities
	initPlayers(p1, p2){
		let l1 = ability_dict[p1.leader.abilities[0]];
		let l2 = ability_dict[p2.leader.abilities[0]];
		if (l1 === ability_dict["emhyr_whiteflame"] || l2 === ability_dict["emhyr_whiteflame"]){
			p1.disableLeader();
			p2.disableLeader();
		} else {
			initLeader(p1, l1);
			initLeader(p2, l2);
		}
		if (p1.deck.faction === p2.deck.faction && p1.deck.faction === "scoiatael")
			return;
		initFaction(p1);
		initFaction(p2);
		
		function initLeader(player, leader){
			if (leader.placed)
				leader.placed(player.leader);
			Object.keys(leader).filter(key => game[key]).map(key => game[key].push(leader[key]));
		}
		
		function initFaction(player){
			if (factions[player.deck.faction] && factions[player.deck.faction].factionAbility)
				factions[player.deck.faction].factionAbility(player);
		}
	}

	isPlaying()
	{
		return this.state === GameState.END_SCREEN;
	}

	setState(newState)
	{
		if (!(newState instanceof GameStateEnum) || this.state === newState)
			return;
		const oldState = this.state;
		this.state = newState;
		EventManager.gameStateChanged.dispatch(oldState, newState);
	}
	
	// Sets initializes player abilities, player hands and redraw
	async startGame() {
		EventManager.gameOpened.dispatch();
		this.initPlayers(player_me, player_op);
		this.setState(GameState.PLAYING);
		AudioManager.playSFX('game_opening');
		await this.runEffects(this.gameStart);
		await this.coinToss();
		AudioManager.playSFX('redraw');
		await Promise.all([...Array(10).keys()].map( async () => {
			await player_me.deck.draw(player_me.hand);
			await player_op.deck.draw(player_op.hand);
		}));
		AudioManager.playSFX("game_start");
		await this.initialRedraw();
		this.currPlayer = this.firstPlayer;
		this.startRound();
	}
	
	// Simulated coin toss to determine who starts game
	async coinToss(){
		if (this.firstPlayer)
			return;
		this.firstPlayer = (Math.random() < 0.5) ? player_me : player_op;
		await ui.notification(this.firstPlayer.tag + "-coin", 1200);
	}
	
	// Allows the player to swap out up to two cards from their iniitial hand
	async initialRedraw(){
		const opponentLimit = player_op.deck.faction === "afterlife" ? 3 : 2;
		for (let i=0; i<opponentLimit; i++)
			player_op.controller.redraw();
		const playerLimit = player_me.deck.faction === "afterlife" ? 3 : 2;
		const selectedCards = await ui.chooseRedrawCards(player_me.hand.cards, playerLimit);
		for (const card of selectedCards) {
			AudioManager.playSFX('redraw');
			player_me.deck.swap(player_me.hand, card);
		}
		ui.enablePlayer(false);
	}
	
	// Initiates a new round of the game
	async startRound(){
		// Pasywka wyboru pierwszego gracza (Scoia'tael / Legendy) ustawia firstPlayer przed startem.
		if (!this.currPlayer && this.firstPlayer) this.currPlayer = this.firstPlayer;
		this.firstPlayer = this.currPlayer;
		this.roundCount++;
		this.roundDamage = 0;
		[player_me, player_op].forEach(player => {
			[player.deck, player.hand, player.grave].forEach(container => {
				container.cards.forEach(card => {
					card.damage = 0;
					card.dynamicBonus = 0;
				});
			});
		});
		board.row.forEach(row => {
			row.cards.forEach(card => {
				card.damage = 0;
				card.dynamicBonus = 0;
			});
			row.updateScore();
		});
		EventManager.roundStarted.dispatch(this.roundCount, this.currPlayer);
		if (this.roundCount === 1)
			AudioManager.playSFX("round1_start");
		await this.runEffects(this.roundStart);
		
		if ( !player_me.canPlay() )
			player_me.setPassed(true);
		if ( !player_op.canPlay() )
			player_op.setPassed(true);
		
		if (player_op.passed && player_me.passed)
			return this.endRound();
		
		if (this.currPlayer.passed)
			this.currPlayer = this.currPlayer.opponent();
		
		await ui.notification("round-start", 1200);
		AudioManager.playSFX(this.currPlayer === player_me ? "turn_me" : "turn_op");
		await ui.notification(this.currPlayer.tag + "-turn", 1200);
		this.startTurn();
	}
	
	// Starts a new turn. Enables client interraction in client's turn.
	async startTurn() {
		await this.runEffects(this.turnStart);
		ui.enablePlayer(this.currPlayer === player_me);
		this.currPlayer.startTurn();
	}
	
	// Ends the current turn and may end round. Disables client interraction in client's turn.
	async endTurn() {
		if (this.currPlayer === player_me)
			ui.enablePlayer(false);
		await this.runEffects(this.turnEnd);
		if (this.currPlayer.passed)
			await ui.notification(this.currPlayer.tag + "-pass", 1200);
		if (player_op.passed && player_me.passed)
			this.endRound();
		else
		{
			if (!this.currPlayer.opponent().passed)
			{
				this.currPlayer = this.currPlayer.opponent();
				AudioManager.playSFX(this.currPlayer === player_me ? "turn_me" : "turn_op");
				await ui.notification(this.currPlayer.tag + "-turn", 1200);
			}
			await this.startTurn();
		}
	}
	
	// Ends the round and may end the game. Determines final scores and the round winner.
	async endRound() {
		let dif = player_me.total - player_op.total;
		if (dif === 0) {
			const winsTiesMe = factions[player_me.deck.faction]?.winsTies === true;
			const winsTiesOp = factions[player_op.deck.faction]?.winsTies === true;
			dif = winsTiesMe ^ winsTiesOp ? winsTiesMe ? 1 : -1 : 0;
		}
		let winner = dif > 0 ? player_me : dif < 0 ? player_op : null;
		let verdict = {winner: winner, score_me: player_me.total, score_op: player_op.total}
		this.roundHistory.push(verdict);
		this.lastRoundWinner = winner;
		
		await this.runEffects(this.roundEnd);
		
		player_me.endRound( dif > 0);
		player_op.endRound( dif < 0);
		
		let notificationKey = "";
		if (dif > 0)
		{
			AudioManager.playSFX("round_win");
			notificationKey = "win-round";
		}	
		else if (dif < 0)
		{
			AudioManager.playSFX("round_lose");
			notificationKey = "lose-round";
		}
		else
		{
			AudioManager.playSFX("round_lose");
			notificationKey = "draw-round";
		}

		await Promise.all([
			await board.clearRound(),
			await ui.notification(notificationKey, 1200)
		]);
		await this.runEffects(this.roundPostClear);

		EventManager.roundEnded.dispatch(this.roundCount, player_me.total, player_op.total);
		if (player_me.health === 0 || player_op.health === 0)
			this.endGame();
		else
		{
			this.currPlayer = dif < 0 ? player_me : dif > 0 ? player_op : this.firstPlayer.opponent();
			this.startRound();
		}
	}
	
	// Sets up and displays the end-game screen
	async endGame() {
		let endScreen = document.getElementById("end-screen");
		let rows = endScreen.getElementsByTagName("tr");
		rows[1].children[0].innerHTML = player_me.name;
		rows[2].children[0].innerHTML = player_op.name;
		
		for (let i=1; i<4; ++i) {
			let round = this.roundHistory[i-1];
			rows[1].children[i].innerHTML = round ? round.score_me : 0;
			rows[1].children[i].style.color = round && round.winner === player_me ? "goldenrod" : "";
			
			rows[2].children[i].innerHTML = round ? round.score_op : 0;
			rows[2].children[i].style.color = round && round.winner === player_op ? "goldenrod" : "";
		}
		
		endScreen.children[0].className = "";
		if (player_op.health <= 0 && player_me.health <= 0) {
			endScreen.getElementsByTagName("p")[0].classList.remove("hide");
			AudioManager.playSFX("game_lose");
			endScreen.children[0].classList.add("end-draw");
		} else if (player_op.health === 0){
			AudioManager.playSFX("game_win");
			endScreen.children[0].classList.add("end-win");
		} else {
			AudioManager.playSFX("game_lose");
			endScreen.children[0].classList.add("end-lose");
		}
		
		fadeIn(endScreen, 300);
		ui.enablePlayer(true);
		this.setState(GameState.END_SCREEN);
	}

	exitGame()
	{
		AudioManager.playSFX('warning');
		const msg = this.isDraftMode
			? "This will return you to the main menu."
			: "This will return you to the deck customization menu.";
		ui.popup(
			"Resume", ()=>{},
			"Exit", ()=> this.isDraftMode ? this.returnToStartMenu() : this.returnToCustomization(),
			"Quit current game?", msg
		); 
	}

	returnToStartMenu() {
		this.reset();
		if (player_me) player_me.reset();
		if (player_op) player_op.reset();
		EventManager.customizationOpened.dispatch();
		this.endScreen.classList.add("hide");
		document.getElementById("deck-customization").classList.add("hide");
		document.getElementById("draft-screen").classList.add("hide");
		document.getElementById("start-screen").classList.remove("hide");
		document.body.classList.add("menu-open", "start-open");
		document.body.classList.remove("draft-open");
		AudioManager.playSFX('menu_opening');
		this.setState(GameState.CUSTOMIZE);
	}
	
	// Returns the client to the deck customization screen (or Draft screen in draft mode)
	returnToCustomization(){
		this.reset();
		player_me.reset();
		player_op.reset();
		EventManager.customizationOpened.dispatch();
		this.endScreen.classList.add("hide");
		if (this.isDraftMode && typeof draftManager !== "undefined") {
			document.getElementById("draft-screen").classList.remove("hide");
			document.body.classList.add("menu-open", "draft-open");
			document.body.classList.remove("start-open");
			draftManager.startNewDraft();
		} else {
			document.getElementById("deck-customization").classList.remove("hide");
			document.body.classList.remove("menu-open", "start-open", "draft-open");
		}
		AudioManager.playSFX('menu_opening');
		this.setState(GameState.CUSTOMIZE);
	}

	newOpponentGame()
	{
		this.reset();
		player_me.reset();
		if (this.isDraftMode && typeof draftManager !== "undefined") {
			this.endScreen.classList.add("hide");
			document.getElementById("draft-screen").classList.remove("hide");
			document.body.classList.add("menu-open", "draft-open");
			document.body.classList.remove("start-open");
			EventManager.customizationOpened.dispatch();
			draftManager.startNewDraft();
			this.setState(GameState.CUSTOMIZE);
			return;
		}
		player_op = new Player('op', 'Player 2', dm.constructOpponentDeck(false));
		this.endScreen.classList.add("hide");
		this.startGame();
	}
	
	// Restarts the last game with the dame decks
	rematchGame(){
		this.reset();
		player_me.reset();
		player_op.reset();
		this.endScreen.classList.add("hide");
		this.startGame();
	}
	
	// Executes effects in list. If effect returns true, effect is removed.
	async runEffects(effects){
		for (let i=effects.length-1; i>=0; --i){
			let effect = effects[i];
			if (await effect())
				effects.splice(i,1)
		}
	}
	
}

// Contians information and behavior of a Card
class Card {

	constructor(card_data, player) {
		this.name = card_data.name;
		this.basePower = this.power = Number(card_data.strength);
		this.damage = 0;
		this.dynamicBonus = 0;
		this.faction = card_data.deck;
		this.tags = card_data.tags || [];
		this.collection = card_data.collection || (factions[card_data.deck]?.group === "cyberpunk" ? "cyberpunk" : "");
		this.superUnit = card_data.superUnit === true;
		this.abilities = (card_data.ability === "") ? [] : card_data.ability.split(" ");
		this.row = (card_data.deck === "weather") ? card_data.deck : card_data.row;
		this.filename = card_data.filename;
		this.artwork = card_data.artwork || "";
		if (card_data.muster)
		{
			this.muster = card_data.muster;
		}
		// Fields used by the Night City mode (GDD v4)
		for (const key of ["pairWith", "ncSpecial", "ncRow"]) {
			if (card_data[key] !== undefined) this[key] = card_data[key];
		}
		this.placed = [];
		this.removed = [];
		this.activated = [];
		this.holder = player;
		this.owner = player;
		
		this.hero = false;
		if (this.abilities.length > 0) {
			this.audio = this.abilities[this.abilities.length-1];
			if (this.abilities[0] === "hero") {
				this.hero = true;
				this.abilities.splice(0, 1);
			}
			for (let x of this.abilities) {
				let ab = ability_dict[x];
				if ("placed" in ab) this.placed.push(ab.placed);
				if ("removed" in ab) this.removed.push(ab.removed);
				if ("activated" in ab) this.activated.push(ab.activated);
			}
		}
		
		if (this.row === "leader")
			this.desc_name = "Leader Ability";
		else if (this.abilities.length > 0)
			this.desc_name = ability_dict[this.abilities[this.abilities.length-1]].name;
		else if (this.row==="agile")
			this.desc_name = "agile";
		else if (this.hero)
			this.desc_name = "hero";
		else
			this.desc_name = "";
		
		this.desc = this.row ==="agile" ? ability_dict["agile"].description : "";
		for (let i=this.abilities.length-1; i>=0; --i) {
			this.desc += ability_dict[this.abilities[i]].description;
		}
		if (this.hero)
			this.desc += ability_dict["hero"].description;
		
		this.elem = this.createCardElem(this);
	}
	
	// Returns the identifier for this type of card
	id() {
		return this.name;
	}
	
	// Sets and displays the current power of this card
	setPower(n){
		if (this.abilities.includes("decoy"))
			return;
		let elem = this.elem.children[0].children[0];
		if (n !== this.power) {
			this.power = n;
			elem.textContent = this.power;
		}
		elem.dataset.digits = String(Math.abs(this.power)).length;
		elem.style.color = (n>this.basePower) ? "goldenrod" : (n<this.basePower) ? "red" : "";
	}
	
	// Resets the power of this card to default
	resetPower(){
		if (this.collection === "cyberpunk" && !this.preserveBoardState) {
			this.damage = 0;
			this.dynamicBonus = 0;
		}
		this.setPower(this.basePower);
	}
	
	// Automatically sends and translates this card to its apropriate row from the passed source
	async autoplay(source){
		await board.toRow(this, source);
	}
	
	// Animates an ability effect
	async animate(name, bFade = true, bExpand = true) {
		AudioManager.playSFX(name);
		if (name === "scorch") {
			return await this.scorch(name);
		}
		let anim = this.elem.children[3];
		anim.style.backgroundImage = iconURL("anim_" + name);
		await sleep(50);
		
		if (bFade) fadeIn(anim, 300);
		if (bExpand) anim.style.backgroundSize = "100% auto";
		await sleep(300);
		
		if (bExpand) anim.style.backgroundSize = "80% auto";
		await sleep(1000);
		
		if (bFade) fadeOut(anim, 300);
		if (bExpand) anim.style.backgroundSize = "40% auto";
		await sleep(300);
		
		anim.style.backgroundImage = "";
	}
	
	// Animates the scorch effect
	async scorch(name){
		let anim = this.elem.children[3];
		anim.style.backgroundSize = "cover";
		anim.style.backgroundImage = iconURL("anim_" + name);
		await sleep(50);
		
		fadeIn(anim, 300);
		await sleep(1300);
		
		fadeOut(anim, 300);
		await sleep(300);
		
		anim.style.backgroundSize = "";
		anim.style.backgroundImage = "";
	}
	
	// Returns true if this is a combat card that is not a Hero
	isUnit(){
		return !this.hero && (this.row === "close" || this.row === "ranged" || this.row === "siege" || this.row === "agile");
	}
	
	// Returns true if card is sent to a Row's special slot
	isSpecial() {
		return this.faction === "special" &&
			(this.abilities.includes("horn") || this.abilities.includes("mardroeme"));
	}

	isHero() { return this.hero; }
	isDecoy() { return this.abilities.includes("decoy"); }

	// Compares by type then power then name
	static compare(a, b){
		var dif = factionRank(a) - factionRank(b);
		if (dif !== 0)
			return dif;
		dif = a.basePower - b.basePower;
		if (dif && dif !== 0)
			return dif;
		return a.name.localeCompare(b.name);
		
		function factionRank(c){ return c.faction === "special" ? -2 : (c.faction === "weather") ? -1 : 0; }
	}

	// Creates an HTML element based on the card's properties
	createCardElem(card){
		let elem = document.createElement("div");
		elem.classList.add("card");
		setCardArtwork(elem, card, "small");
		elem.addEventListener("click", () => ui.selectCard(card), false);
		
		if (card.row === "leader")
			return elem;
		
		let power = document.createElement("div");
		elem.appendChild(power);
		let bg;
		if (card.hero) {
			bg = "power_hero";
			elem.classList.add("hero");
		} else if (card.faction === "weather") {
			bg = "power_" + card.abilities[0];
		} else if (card.faction === "special") {
			bg = "power_" + (ncIsNC(card) && typeof ncPowerIcon === "function"
				? ncPowerIcon(card) : card.abilities[0]);
			elem.classList.add("special");
		} else {
			bg = "power_normal";
		}
		power.style.backgroundImage = iconURL(bg);
		
		let row = document.createElement("div");
		elem.appendChild(row);
		if (card.row === "close" || card.row === "ranged" || card.row === "siege" || card.row === "agile") {
			let num = document.createElement("div");
			num.appendChild( document.createTextNode(card.basePower) );
			num.classList.add("center", "card-power-number");
			num.dataset.digits = String(Math.abs(card.basePower)).length;
			power.appendChild(num);
			row.style.backgroundImage = iconURL("card_row_" + card.row);
		}

		let abi = document.createElement("div");
		elem.appendChild(abi);
		if (card.faction !== "special" && card.faction !== "weather" && card.abilities.length > 0) {
			let str =  card.abilities[card.abilities.length-1];
			if (str === "cerys")
				str = "muster";
			if (str.startsWith("avenger"))
				str = "avenger";
			if (str === "scorch_c" || str == "scorch_r" || str === "scorch_s")
				str = "scorch";
			abi.style.backgroundImage = iconURL("card_ability_" + (ability_dict[str].icon || str));
		} else if (card.row === "agile")
			abi.style.backgroundImage = iconURL("card_ability_" + "agile");
		
		elem.appendChild( document.createElement("div") ); // animation overlay
		elem.addEventListener('mouseenter', CLICK_EVENT_SFX);
		return elem;
	}

	
	// Takes ID-Count object pairs and expands to a list of corresponding IDs
	static expandIDCounts(card_id_list)
	{
		return card_id_list.reduce((a,c) => a.concat(clone(c.count, card_dict[c.index])), []);
		function clone(n ,elem) { for (var  i=0, a=[]; i<n; ++i) a.push(elem); return a; }
	}

	// Takes ID-Count object pairs and returns a list of corresponding Cards
	static getCardsFromIdCounts(card_id_list, player)
	{
		return Card.expandIDCounts(card_id_list).map(e => new Card(e, player));
	}
}

// Handles notifications and client interration with menus
class UI {
	constructor() {
		this.carousels = [];
		this.notif_elem = document.getElementById("notification-bar");
		document.getElementById('exit-game').addEventListener('click', ()=>game.exitGame(), false);
		this.preview = document.getElementsByClassName("card-preview")[0];
		this.previewCard = null;
		this.lastRow = null;
		this.toggleSettings = [];
		document.getElementById("pass-button").addEventListener("click", () => {
			player_me.passRound();
			AudioManager.playSFX('pass');
		}, false);
		document.getElementById("click-background").addEventListener("click", () => ui.cancel(), false);
		this.youtube;
		this.ytActive;
		this.toggleMusic_elem = document.getElementById("toggle-music");
		this.toggleSettings.push(this.toggleMusic_elem);
		this.toggleMusic_elem.classList.add("fade");
		this.toggleMusic_elem.addEventListener("click", () => this.toggleMusic(), false);
		this.toggleNotifications_elem = document.getElementById("toggle-notifications");
		this.toggleSettings.push(this.toggleNotifications_elem);
		this.toggleNotifications_elem.addEventListener("click", () => this.toggleNotifications(), false);
		if (!Settings.notifications.isEnabled())
			this.toggleNotifications_elem.classList.add("fade");
		this.toggleSFX_elem = document.getElementById("toggle-sfx");
		this.toggleSettings.push(this.toggleSFX_elem);
		this.toggleSFX_elem.addEventListener('click', () => this.toggleSFX())
		if (!Settings.soundEffects.isEnabled())
			this.toggleSFX_elem.classList.add("fade");

		EventManager.gameOpened.bind(() => {
			this.toggleSettings.forEach(e => e.classList.remove("deck-menu"));
			requestAnimationFrame(alignGameSettings);
		});
		EventManager.customizationOpened.bind(() => {
			this.toggleSettings.forEach(e => {
				e.classList.add("deck-menu");
				["position", "top", "right", "bottom", "left"].forEach(property =>
					e.style.removeProperty(property)
				);
			});
		});

		[	'.settings-button',
			'.deck-options',
			'#pass-button',
			'#end-screen>button',
			'#op-preview-leader',
			'#opponent-preview button'
		].forEach(addMouseEnterSFXBySelector);
	}
	
	// Enables or disables client interration
	enablePlayer(enable){
		let main = document.getElementsByTagName("main")[0].classList;
		if (enable) main.remove("noclick"); else main.add("noclick");
	}
	
	// Initializes the youtube background music object
	initYouTube(){
		this.youtube = new YT.Player('youtube', {
			videoId: "UE9fPWy1_o4",
			playerVars:  { "autoplay" : 1, "controls" : 0, "loop" : 1, "playlist" : "UE9fPWy1_o4", "rel" : 0, "version" : 3, "modestbranding" : 1 },
			events: { 'onStateChange': initButton }
		});
		
		function initButton(){
			if (ui.ytActive !== undefined)
				return;
			ui.ytActive = true;
			ui.youtube.playVideo();
			let timer = setInterval( () => {
				if (ui.youtube.getPlayerState() !== YT.PlayerState.PLAYING)
					ui.youtube.playVideo();
				else {
					clearInterval(timer);
					ui.toggleMusic_elem.classList.remove("fade");
					if (!Settings.music.isEnabled())
					{
						setTimeout(()=>ui.toggleMusic(), 10);
					}
				}
			}, 500);
		}
	}
	
	// Called when client toggles the music
	toggleMusic(){
		const isPlaying = this.youtube?.getPlayerState() === YT.PlayerState.PLAYING;
		if (isPlaying) {
			this.youtube?.pauseVideo();
			this.toggleMusic_elem.classList.add("fade");
		} else {
			this.youtube?.playVideo();
			this.toggleMusic_elem.classList.remove("fade");
		}
		Settings.music.setEnabled(!isPlaying);
	}

	toggleNotifications() {
		Settings.notifications.toggle();
		const useNotificaitons = Settings.notifications.isEnabled();
		if (useNotificaitons)
		{
			this.toggleNotifications_elem.classList.remove("fade");
		}
		else
		{
			this.toggleNotifications_elem.classList.add("fade");
		}
	}

	toggleSFX() {
		Settings.soundEffects.toggle();
		const useSFX = Settings.soundEffects.isEnabled();
		if (useSFX)
		{
			this.toggleSFX_elem.classList.remove("fade");
		}
		else
		{
			this.toggleSFX_elem.classList.add("fade");
		}
	}
	
	// Enables or disables backgorund music 
	setYouTubeEnabled(enable){
		if (this.ytActive === enable)
			return;
		if (enable && !this.mute)
			ui.youtube.playVideo();
		else
			ui.youtube.pauseVideo();
		this.ytActive = enable;
}
	
	// Called when the player selects a selectable card
	async selectCard(card) {
		let row = this.lastRow;
		let pCard = this.previewCard;
		if (card === pCard)
			return;
		if (pCard === null || card.holder.hand.cards.includes(card)) {
			this.setSelectable(null, false);
			this.showPreview(card);
		} else if (pCard.isDecoy()) {
			this.hidePreview(card);
			this.enablePlayer(false);
			const owner = card.owner || card.holder;
			card.holder = owner;
			await board.moveTo(card, owner.hand, row);
			await board.moveTo(pCard, row, pCard.holder.hand);
			pCard.holder.endTurn();
		}
	}
	
	// Called when the player selects a selectable CardContainer
	async selectRow(row){
		EventManager.rowSelected.dispatch(row, player_me);
		if (game.placedEffectsActive)
		{
			return;
		}
		this.lastRow = row;
		if (this.previewCard === null) {
			await ui.viewCardsInContainer(row);
			return;
		}
		if (this.previewCard.isDecoy())
			return;
		let card = this.previewCard;
		let holder = card.holder;
		this.hidePreview();
		this.enablePlayer(false);
		if (card.abilities.includes("scorch")){
			this.hidePreview();
			await ability_dict["scorch"].activated(card);
		} else if (card.abilities.includes("cyber_scorch")) {
			await cyberScorch(card);
			await board.toGrave(card, holder.hand);
		} else if (card.isDecoy()) {
			return;
		} else {
			await board.moveTo(card, row, card.holder.hand);
		}
		holder.endTurn();
	}
	
	// Called when the client cancels out of a card-preview
	cancel(){
		this.hidePreview();
		EventManager.previewCancelled.dispatch();
	}
	
	// Displays a card preview then enables and highlights potential card destinations
	showPreview(card, allowClose = true) {
		this.showPreviewVisuals(card);
		this.setSelectable(card, true);
		AudioManager.playSFX('open');
		if (allowClose)
		{
			document.getElementById("click-background").classList.remove("noclick");
		}
		else
		{
			document.getElementById('leader-me').classList.add("noclick");
			document.getElementById('pass-button').classList.add("noclick");
			player_me.hand.cards.forEach( c => c.elem.classList.add("noclick") );
		}
	}
	
	// Sets up the graphics and description for a card preview
	showPreviewVisuals(card){
		this.previewCard = card;
		this.preview.classList.remove("hide");
		setCardArtwork(this.preview.getElementsByClassName("card-lg")[0], card);
		let desc_elem = this.preview.getElementsByClassName("card-description")[0];
		this.setDescription(card, desc_elem);
	}
	
	// Hides the card preview then disables and removes highlighting from card destinations
	hidePreview(){
		document.getElementById("click-background").classList.add("noclick");
		player_me.hand.cards.forEach( c => c.elem.classList.remove("noclick") );
		document.getElementById('leader-me').classList.remove("noclick");
		document.getElementById('pass-button').classList.remove("noclick");
		
		this.preview.classList.add("hide");
		this.setSelectable(null, false);
		this.previewCard = null;
		this.lastRow = null;
	}
	
	// Sets up description window for a card
	setDescription(card, desc){
		if (!card)
		{
			desc.children[1].innerHTML = "NULL";
			desc.children[2].innerHTML = "";
			return;
		}
		if (card.hero || card.row === "agile" || card.abilities.length > 0 || card.faction === "faction") {
			desc.classList.remove("hide");
			let str = card.row === "agile" ? "agile" : "";
			if (card.abilities.length)
				str = card.abilities[card.abilities.length-1];
			if (str === "cerys")
				str = "muster";
			if (str.startsWith("avenger"))
				str = "avenger";
			if (str === "scorch_c" || str == "scorch_r" || str === "scorch_s")
				str = "scorch";
			if (card.row === "leader" || card.faction === "faction" || card.abilities.length === 0 && card.row !== "agile")
				desc.children[0].style.backgroundImage = "";
			else
				desc.children[0].style.backgroundImage =
					iconURL("card_ability_" + (ability_dict[str]?.icon || str));
			desc.children[1].innerHTML = card.desc_name;
			desc.children[2].innerHTML = card.desc;
		} else {
			desc.classList.add("hide");
		}
	}
	
	// Displayed a timed notification to the client
	async notification(name, duration){
		if (!Settings.notifications.isEnabled())
			return;
		if (!duration)
			duration = 1200;
		const fadeSpeed = 150;
		duration = Math.max(400, duration - 2*fadeSpeed);
		this.notif_elem.children[0].id = "notif-" + name;
		await fadeIn(this.notif_elem, fadeSpeed);
		await sleep(duration);
		await fadeOut(this.notif_elem, fadeSpeed);
	}
	
	// Displays a cancellable Carousel for a single card 
	async viewCard(card, action) {
		if (card === null)
			return;
		let container = new CardContainer();
		container.cards.push(card);
		await this.viewCardsInContainer(container, action);
	}
	
	// Displays a cancellable Carousel for all cards in a container
	async viewCardsInContainer(container, action) {
		action = action ? action : function() {return this.cancel();};
		await this.queueCarousel(container, 1, action, () => true, false, true);
	}

	async chooseRedrawCards(cards, limit) {
		const modal = document.getElementById("initial-redraw");
		const grid = document.getElementById("initial-redraw-cards");
		const count = document.getElementById("initial-redraw-count");
		const confirm = document.getElementById("initial-redraw-confirm");
		const selected = new Set();
		grid.replaceChildren();

		const updateSelection = () => {
			count.textContent = `${selected.size} / ${limit} selected`;
			confirm.textContent = selected.size
				? `Redraw ${selected.size} card${selected.size === 1 ? "" : "s"}`
				: "Keep hand";
		};

		cards.forEach(card => {
			const choice = document.createElement("button");
			choice.type = "button";
			choice.className = "initial-redraw-choice";
			choice.setAttribute("aria-label", card.name);
			choice.setAttribute("aria-pressed", "false");

			const art = document.createElement("div");
			art.className = "initial-redraw-art card-lg";
			setCardArtwork(art, card);
			choice.appendChild(art);
			choice.addEventListener("click", () => {
				if (selected.has(card)) {
					selected.delete(card);
					choice.classList.remove("is-selected");
					choice.setAttribute("aria-pressed", "false");
				} else if (selected.size < limit) {
					selected.add(card);
					choice.classList.add("is-selected");
					choice.setAttribute("aria-pressed", "true");
				}
				updateSelection();
			});
			grid.appendChild(choice);
		});

		updateSelection();
		modal.classList.remove("hide");
		return new Promise(resolve => {
			const confirmSelection = () => {
				confirm.removeEventListener("click", confirmSelection);
				modal.classList.add("hide");
				grid.replaceChildren();
				resolve([...selected]);
			};
			confirm.addEventListener("click", confirmSelection);
		});
	}
	
	// Displays a Carousel menu of filtered container items that match the predicate.
	// Suspends gameplay until the Carousel is closed. Automatically picks random card if activated for AI player
	async queueCarousel(container, count, action, predicate, bSort, bQuit, title){
		if (game.currPlayer === player_op) {
			if (player_op.controller instanceof ControllerAI)
				for (let i=0; i<count; ++i){
					let cards = container.cards.reduce((a,c,i) => !predicate || predicate(c) ? a.concat([i]) : a, []);
					if (cards.length === 0)
						break;
					await action(container, cards[randomInt(cards.length)]);
				}
			return;
		}
		let carousel = new Carousel(container, count, action, predicate, bSort, bQuit, title);
		if (Carousel.curr === undefined || Carousel.curr === null)
			carousel.start();
		else {
			this.carousels.push(carousel);
			return;
		}
		await sleepUntil( () => this.carousels.length === 0 && !Carousel.curr, 100);
	}
	
	// Starts the next queued Carousel
	quitCarousel(){
		if (this.carousels.length > 0) {
			this.carousels.shift().start();
		}
	}
	
	// Displays a custom confirmation menu 
	async popup(yesName, yes, noName, no, title, description, alpha = .95) {
		let p = new Popup(yesName, yes, noName, no, title, description, alpha);
		await sleepUntil( () => !Popup.curr) 
	}
	
	// Enables or disables selection and highlighting of rows specific to the card
	setSelectable(card, enable){
		if(!enable) {
			for (let row of board.row){
				row.elem.classList.remove("row-selectable");
				row.elem.classList.remove("noclick");
				row.elem_special.classList.remove("row-selectable");
				row.elem_special.classList.remove("noclick");
				row.elem.classList.add("card-selectable");
				
				for (let card of row.cards) {
					card.elem.classList.add("noclick");
				}
			}
			weather.elem.classList.remove("row-selectable");
			weather.elem.classList.remove("noclick");
			return;
		}
		if (card.faction === "weather") {
			for (let row of board.row){
				row.elem.classList.add("noclick");
				row.elem_special.classList.add("noclick");
			}
			weather.elem.classList.add("row-selectable");
			return;
		}
		
		weather.elem.classList.add("noclick");
		
		if (card.abilities.includes("scorch") || card.abilities.includes("cyber_scorch")) {
			for (let r of board.row){
				r.elem.classList.add("row-selectable");
				r.elem_special.classList.add("row-selectable");
			}
			return;
		}
		if (card.isSpecial()){
			for (let i=0; i<6; i++){
				let r = board.row[i];
				if (i < 3 || r.special !== null){
					r.elem.classList.add("noclick");
					r.elem_special.classList.add("noclick");
				} else {
					r.elem_special.classList.add("row-selectable");
				}
			}
			return;
		}
		
		board.row.forEach( r => r.elem_special.classList.add("noclick") );
		
		if (card.isDecoy()){
			for (let i=0; i<6; ++i) {
				let r = board.row[i];
				let units = r.cards.filter(c => c.isUnit() &&
					(c.holder === player_me || c.owner === player_me && c.abilities.includes("spy")));
				if (units.length === 0) {
					r.elem.classList.add("noclick");
					r.elem_special.classList.add("noclick");
					r.elem.classList.remove("card-selectable");
				} else {
					r.elem.classList.add("row-selectable");
					units.forEach( c => c.elem.classList.remove("noclick") );
				}
			}
			return;
		}
		
		let currRows = card.row === "agile" ? [board.getRow(card, "close", card.holder), board.getRow(card, "ranged", card.holder)] : [board.getRow(card, card.row, card.holder)];
		for (let i=0; i<6; i++){
			let row = board.row[i];
			if (currRows.includes(row)) {
				row.elem.classList.add("row-selectable");
			} else {
				row.elem.classList.add("noclick");
			}
		}
	}

	// used to handle row selection when resetoring agile units via medics
	async waitForRowSelection(card)
	{
		game.placedEffectsActive = true;
		ui.setSelectable(null, false);
		ui.showPreview(card, false);
		ui.enablePlayer(true);
		let selectedRow = null;
		let bRowSelected = false;
		const rowSelect = event => {
			const {row, player} = event.detail;
			bRowSelected = true;
			selectedRow = row;
		};
		EventManager.rowSelected.bind(rowSelect);
		EventManager.previewCancelled.bind(rowSelect);
		await sleepUntil(() => bRowSelected === true);
		EventManager.rowSelected.unbind(rowSelect);
		EventManager.previewCancelled.unbind(rowSelect);
		ui.hidePreview();
		game.placedEffectsActive = false;
		return selectedRow;
	}
}

// Displays up to 5 cards for the client to cycle through and select to perform an action
// Clicking the middle card performs the action on that card "count" times
// Clicking adejacent cards shifts the menu to focus on that card
class Carousel {
	constructor(container, count, action, predicate, bSort, bExit = false, title) {
		if (count <= 0 || !container || !action || container.cards.length === 0)
			return ;
		this.container = container;
		this.count = count;
		this.action = action ? action : () => this.cancel();
		this.predicate = predicate;
		this.bSort = bSort;
		this.indices = [];
		this.index = 0;
		this.bExit = bExit;
		this.title = title;
		this.cancelled = false;
		
		if (!Carousel.elem) {
			Carousel.elem = document.getElementById("carousel");
			Carousel.elem.children[0].addEventListener("click", () => Carousel.curr.cancel(), false);
		}
		this.elem = Carousel.elem;
		document.getElementsByTagName("main")[0].classList.remove("noclick");
		
		this.elem.children[0].classList.remove("noclick");
		this.previews = this.elem.getElementsByClassName("card-lg");
		this.desc = this.elem.getElementsByClassName("card-description")[0];
		this.title_elem = this.elem.children[2];
		[...this.elem.children[0].children].forEach(e => e.addEventListener("mouseout", evt=>Carousel.curr?.nudge(0)));
		this.elem.children[0].style.setProperty('--carousel-trans-time', "0.25s");
	}
	
	// Initializes the current Carousel
	start(){
		if (!this.elem)
			return;
		this.indices = this.container.cards.reduce((a,c,i)=> (!this.predicate || this.predicate(c)) ? a.concat([i]) : a, []);
		if (this.indices.length <= 0)
			return this.exit();
		if (this.bSort)
			this.indices.sort( (a, b) => Card.compare(this.container.cards[a],this.container.cards[b]) );
		
		this.update();
		Carousel.setCurrent(this);
		
		if (this.title) {
			this.title_elem.innerHTML = this.title;
			this.title_elem.classList.remove("hide");
		} else {
			this.title_elem.classList.add("hide");
		}
		AudioManager.playSFX('open');
		this.elem.classList.remove("hide");
		ui.enablePlayer(true);
	}
	
	// Called by the client to cycle cards displayed by n
	shift(event, n){
		(event || window.event).stopPropagation();
		this.index = Math.max(0, Math.min(this.indices.length-1, this.index+n));
		AudioManager.playSFX('ui_card');
		this.update();
	}

	// called when mousing over/out of one of the carousel cards
	nudge(offset = 0)
	{
		const parentClasslist = this.elem.children[0].classList;
		parentClasslist.remove('left');
		parentClasslist.remove('right');
		const magnitude = (offset === 2) ? -1 * Math.sign(offset) : -0.6 * offset;
		this.elem.children[0].style.setProperty('--magnitude', magnitude);
		if (offset < 0)
		{
			parentClasslist.add('left');
		} else if (offset > 0)
		{
			parentClasslist.add('right')
		}
	}
	
	// Called by client to perform action on the middle card in focus
	async select(event) {
		(event || window.event).stopPropagation();
		--this.count;
		if (this.isLastSelection())
			this.elem.classList.add("hide");
		if (this.count <= 0)
			ui.enablePlayer(false);
		await this.action(this.container, this.indices[this.index]);
		if (this.isLastSelection() && !this.cancelled)
			return this.exit();
		this.update();
	}
	
	// Called by client to exit out of the current Carousel if allowed. Enables player interraction.
	cancel(){
		if (this.bExit){
			this.cancelled = true;
			AudioManager.playSFX('discard');
			this.exit();
		}
		ui.enablePlayer(true);
	}
	
	// Returns true if there are no more cards to view or select
	isLastSelection(){
		return this.count <= 0 || this.indices.length === 0;
	}
	
	// Updates the visuals of the current selection of cards
	update(){
		this.indices = this.container.cards.reduce((a,c,i)=> (!this.predicate || this.predicate(c)) ? a.concat([i]) : a, []);
		if (this.indices.length <= 0)
		{
			return this.exit();
		}
		if (this.index >= this.indices.length)
			this.index =  this.indices.length-1;
		for (let i=0; i<this.previews.length; i++) {
			let curr = this.index - 2 + i;
			if (curr >= 0 && curr < this.indices.length) {
				let card = this.container.cards[this.indices[curr]];
				setCardArtwork(this.previews[i], card);
				this.previews[i].classList.remove("hide");
				this.previews[i].classList.remove("noclick");
			} else {
				this.previews[i].style.backgroundImage = "";
				this.previews[i].classList.add("hide");
				this.previews[i].classList.add("noclick");
			}
		}
		ui.setDescription(this.container.cards[this.indices[this.index]], this.desc);
	}
	
	// Clears and quits the current carousel
	exit() {
		for (let x of this.previews)
			x.style.backgroundImage = "";
		this.elem.classList.add("hide");
		Carousel.clearCurrent();
		ui.quitCarousel();
	}
	
	// Statically sets the current carousel
	static setCurrent(curr) {
		this.curr = curr;
	}
	
	// Statically clears the current carousel
	static clearCurrent() {
		this.curr = null;
	}
}

// Custom confirmation windows
class Popup {
	constructor(yesName, yes, noName, no, header, description, alpha = .95){
		this.yes = yes ? yes : ()=>{};
		this.no = no ? no : ()=>{};
		
		this.elem = document.getElementById("popup");
		let main = this.elem.children[0];
		main.children[0].innerHTML = header ? header : "";
		main.children[1].innerHTML = description ? description : "";
		main.children[2].children[0].innerHTML = (yesName) ? yesName : "Yes";
		main.children[2].children[1].innerHTML = (noName) ? noName : "No";

		const bgColor = new RGBA(10, 10, 10, alpha);
		this.elem.style.backgroundColor = bgColor.toString();
		
		this.elem.classList.remove("hide");
		Popup.setCurrent(this);
		ui.enablePlayer(true);
	}
	
	// Sets this as the current popup window
	static setCurrent(curr){ this.curr = curr; }
	
	// Unsets this as the current popup window
	static clearCurrent()  { this.curr = null; }
	
	// Called when client selects the positive aciton
	selectYes() {
		this.clear()
		this.yes();
		return true;
	}
	
	// Called when client selects the negative option
	selectNo() {
		this.clear();
		this.no();
		return false;
	}
	
	// Clears the popup and diables player interraction
	clear() {
		ui.enablePlayer(false);
		this.elem.classList.add("hide");
		Popup.clearCurrent();
	}
	
}

// Screen used to customize, import and export deck contents
class DeckMaker {
	constructor() {
		this.elem = document.getElementById("deck-customization");
		this.bank_elem = document.getElementById("card-bank");
		this.deck_elem = document.getElementById("card-deck");
		this.leader_elem = document.getElementById("card-leader");
		this.leader_elem.children[1].addEventListener("click", () => this.selectLeader(), false);
		this.leader_elem.children[1].addEventListener('mouseenter', CLICK_EVENT_SFX);
		this.loadFactionDeck(Settings.lastFaction.get(), true);

		this.opponentData = Settings.opponentDeckCustom.get();
		this.updatedCustomOpponent();
		document.getElementById('op-preview-clear').addEventListener('click', () => this.clearOpponentDeck());
		document.getElementById('op-preview-open').addEventListener('click', ()=>this.viewOponentCards());
		document.getElementById("add-opponent").addEventListener("change", () => this.uploadOpponentDeck(), false);


		this.change_elem = document.getElementById("change-faction");
		this.change_elem.addEventListener("click", () => this.selectFaction(), false);
		
		document.getElementById("download-deck").addEventListener("click", () => this.downloadDeck(), false);
		document.getElementById("add-file").addEventListener("change", () => this.uploadPlayerDeck(), false);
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
		factionTitle.innerHTML = factions[faction_name].name;
		factionTitle.style.backgroundImage = factions[faction_name].group === "cyberpunk"
			? "none"
			: iconURL("deck_shield_" + faction_name);
		factionTitle.classList.toggle("cyberpunk-faction-title", factions[faction_name].group === "cyberpunk");
		const deckBrand = document.getElementById("deck-brand");
		const brandImg = deckBrand.querySelector("img");
		const isCyberpunk = factions[faction_name].group === "cyberpunk";
		deckBrand.classList.toggle("cyberpunk-deck-brand", isCyberpunk);
		if (isCyberpunk) {
			brandImg.src = factions[faction_name].emblem || "";
			brandImg.classList.toggle("hide", !factions[faction_name].emblem);
		} else {
			brandImg.src = "img/logos/the-witcher-3.png";
			brandImg.classList.remove("hide");
		}
		deckBrand.querySelector("span").textContent = factions[faction_name].group === "cyberpunk"
			? "Cyberpunk 2077 · Deck Workshop"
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
		this.leader = this.leaders.filter( l => l.index == index)[0];
		setCardArtwork(this.leader_elem.children[1], this.leader.card);
	}
	
	// Constructs a bank of cards that can be used by the faction's deck.
	// If a deck is provided, will not add cards to bank that are already in the deck.
	makeBank(faction, deck) {
		this.clear();
		const cyberpunkDeck = factions[faction]?.group === "cyberpunk";
		let cards = card_dict.map((c,i) => ({card:c, index:i})).filter(
		p => (cyberpunkDeck
			? p.card.collection === "cyberpunk" &&
				[faction, "neutral", "weather", "special"].includes(p.card.deck)
			: p.card.collection !== "cyberpunk" && [faction, "neutral", "weather", "special"].includes(p.card.deck)) &&
			p.card.row !== "leader");
		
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
			hero: hero, spies: spies, superUnits: superUnits};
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
		stats.children[1].innerHTML = this.stats.total;
		stats.children[3].innerHTML = this.stats.units +(this.stats.units < 22 ? "/22" : "");
		stats.children[5].innerHTML = this.stats.special + "/10";
		stats.children[7].innerHTML = this.stats.strength;
		stats.children[9].innerHTML = this.stats.hero;
		
		stats.children[3].style.color = this.stats.units < 22 ? "red" : "";
		stats.children[5].style.color = (this.stats.special > 10) ? "red" : "";
	}
	
	// Opens a Carousel to allow the client to select a leader for their deck
	selectLeader(){
		let container = new CardContainer();
		container.cards = this.leaders.map(c => {
			let card = new Card(c.card, player_me);
			card.data = c;
			return card;
		});
		
		let index = this.leaders.indexOf(this.leader);
		ui.queueCarousel(container, 1, (c,i) => {
			let data = c.cards[i].data;
			this.leader = data;
			setCardArtwork(this.leader_elem.children[1], data.card);
			Settings.getFactionSettings(this.leader.card.deck).setLeader(this.leader);
			AudioManager.playSFX('ui_card_bank');
		}, () => true, false, true);
		Carousel.curr.index = index;
		Carousel.curr.update();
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
		if (this.stats.units < 22)
			warning += "Your deck must have at least 22 unit cards. \n";
		if (this.stats.special > 10)
			warning += "Your deck must have no more than 10 special cards. \n";
		if (factions[this.faction]?.group === "cyberpunk") {
			if (this.stats.hero > 4)
				warning += "Cyberpunk decks may have no more than 4 Heroes. \n";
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
			// The opponent uses decks from the same game family (Witcher / Night City).
			const myGroup = factions[this.faction]?.group || "witcher";
			const matching = premade_deck.filter(deck => {
				try {
					const f = JSON.parse(deck).faction;
					return (factions[f]?.group || "witcher") === myGroup;
				} catch (e) { return false; }
			});
			const pool = matching.length ? matching : premade_deck;
			op_deck = JSON.parse( pool[randomInt(pool.length)] );
			op_deck.cards = op_deck.cards.map(c => ({index:c[0], count:c[1]}) );
			const leaders = card_dict.filter(c => c.row === "leader" && c.deck === op_deck.faction);
			op_deck.leader = leaders[randomInt(leaders.length)];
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
	
	// Converts the current deck to a JSON string
	deckToJSON(){
		let obj = {
			faction: this.faction,
			leader: this.leader.index, 
			cards: this.deck.filter(x => x.count > 0).map(x => [x.index, x.count] )
		};
		return JSON.stringify(obj);
	}
	
	// Called by the client to downlaod the current deck as a JSON file
	downloadDeck(){
		let json = this.deckToJSON();
		let str = "data:text/json;charset=utf-8," + encodeURIComponent(json);
		let hidden_elem = document.getElementById('download-json');
		hidden_elem.href = str;
		hidden_elem.download = "GwentDeck.json";
		hidden_elem.click();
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
	
	// Called by the client to upload a JSON file representing a new deck
	uploadPlayerDeck() {
		this.uploadDeck("add-file", deck => this.loadPlayerDeck(deck, false));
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
			if (factions[deck.faction]?.group === "cyberpunk" && card.collection !== "cyberpunk") {
				warning += "'" + card.name + "' is not part of the Cyberpunk card pool.\n";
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
			if (confirm(warning + "\n\nContinue importing deck?"))
			{
				return null;
			}
		}
		return {faction: deck.faction, leader: deck.leader, cards: cards};
	}

	loadPlayerDeck(deck, silent = true)
	{
		const loadedDeck = this.loadDeck(deck, silent);
		if (!loadedDeck)
			return;
		
		// Use deck to update current player faction and cards in deck maker
		this.setFaction(loadedDeck.faction, true);
		if (card_dict[loadedDeck.leader].row === "leader" && loadedDeck.faction === card_dict[loadedDeck.leader].deck){
			this.leader = this.leaders.filter(c => c.index === loadedDeck.leader)[0];
			setCardArtwork(this.leader_elem.children[1], this.leader.card);
		}
		this.makeBank(deck.faction, loadedDeck.cards);
		this.update();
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
					? `url("${faction.emblem}")`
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

class AudioManager
{
	static source = {};

	static init()
	{
		[
			'turn_me', 'turn_op', "ui_card", 'ui_card_bank', 'open', 'draw',
			'clear', 'fog', 'frost', 'rain', 
			'horn', 'spy', 'medic', 'morale', 'scorch', 'bond', 'decoy', "mardroeme",
			'hero', 'common_close', 'common_ranged', 'common_siege'
		].forEach(s => AudioManager.source[s] = getAudio(s));
	}

	static async play(key, waitTime = -1, forceWait = false)
	{
		if (AudioManager.source[key])
		{
			const audio = AudioManager.source[key];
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
			this.sources.push(audioURL(paths[i]));
		}
	}

	play()
	{
		this.sources[this.index].play().then(a => {
			a.pause();
			a.currentTime = 0;
		});
		this.index = (this.index + 1) % this.sources.length;
	}

	pause()
	{
		this.sources.forEach(a => a.pause());
	}
}

class ToggleOption
{
	constructor(key, enableByDefault = true, action = ()=>{})
	{
		this.key = key;
		const saved = localStorage?.getItem(this.key);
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
		if (localStorage)
		{
			localStorage.setItem(this.key, this.enabled);
		}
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
		const saved = localStorage?.getItem(this.key);
		if (typeof defaultValue === "string" || defaultValue instanceof String)
			defaultValue = JSON.parse(defaultValue);
		this.obj = (saved !== null && saved !== undefined) ? JSON.parse(saved) : defaultValue;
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
		localStorage?.setItem(this.key, JSON.stringify(newObj));
		if (this.action)
			this.action(this.obj);
	}
	clear()
	{
		this.obj = {};
		localStorage?.removeItem(this.key);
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
		if (temp_deck.cards)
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
		let saved = localStorage?.getItem(this.key);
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
		localStorage?.setItem(this.key, newValue);
		if (this.action)
			this.action(this.value);
	}
}

class Settings
{
	static music = new ToggleOption("gc-music", true);
	static notifications = new ToggleOption("gc-notifications", true);
	static soundEffects = new ToggleOption("gc-sound-effects", true);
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
	static ncCrewDeck = new SavedDeck("gc-deck-nc-crew-v2", nightcity_default_decks.nc_crew);
	static ncEdgerunnersDeck = new SavedDeck("gc-deck-nc-edgerunners-v2", nightcity_default_decks.nc_edgerunners);
	static ncCorpsDeck = new SavedDeck("gc-deck-nc-corps-v2", nightcity_default_decks.nc_corps);
	static ncGangsDeck = new SavedDeck("gc-deck-nc-gangs-v2", nightcity_default_decks.nc_gangs);
	static ncLegendsDeck = new SavedDeck("gc-deck-nc-legends-v2", nightcity_default_decks.nc_legends);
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
async function translateTo(card, container_source, container_dest){
	if (!container_dest || !container_source)
		return;
	if (container_dest === player_op.hand && container_source === player_op.deck)
		return;
	
	let elem = card.elem;
	let source = !container_source ? card.elem : getSourceElem(card, container_source, container_dest);
	let dest = getDestinationElem(card, container_source, container_dest);
	if (!isInDocument(elem))
		source.appendChild(elem);
	let x = trueOffsetLeft(dest) - trueOffsetLeft(elem) +dest.offsetWidth/2 - elem.offsetWidth;
	let y = trueOffsetTop(dest) - trueOffsetTop(elem) +dest.offsetHeight/2 - elem.offsetHeight/2;
	if (container_dest instanceof Row && container_dest.cards.length !== 0 && !card.isSpecial() ){
		x += (container_dest.getSortedIndex(card) === container_dest.cards.length) ? elem.offsetWidth/2 : -elem.offsetWidth/2;
	}
	if (card.holder.controller instanceof ControllerAI)
		x += elem.offsetWidth/2;
	if (container_source instanceof Row && container_dest instanceof Grave && !card.isSpecial()) {
		let mid = trueOffset(container_source.elem, true) + container_source.elem.offsetWidth/2;
		x += trueOffset(elem, true) - mid;
	}
	if (container_source instanceof Row && container_dest === player_me.hand)
		y *= 7/8;
	await translate(elem, x, y);
	
	// Returns true if the element is visible in the viewport
	function isInDocument(elem){
		return elem.getBoundingClientRect().width !== 0;
	}
	
	// Returns the true offset of a nested element in the viewport
	function trueOffset(elem, left){
		let total =0
		let curr = elem;
		while (curr){
			total += (left ? curr.offsetLeft : curr.offsetTop);
			curr = curr.parentElement;
		}
		return total;
	}
	function trueOffsetLeft(elem) {	return trueOffset(elem, true); }
	function trueOffsetTop(elem) { return trueOffset(elem, false); }
	
	// Returns the source container's element to transition from
	function getSourceElem(card, source, dest){
		if (source instanceof HandAI)
			return source.hidden_elem;
		if (source instanceof Deck)
			return source.elem.children[source.elem.children.length-2];
		return source.elem;
	}

	// Returns the destination container's element to transition to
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
async function translate(elem, x, y){
	let vw100 = 100 / document.getElementById("dimensions").offsetWidth;
	x*=vw100;
	y*=vw100 ;
	elem.style.transform = "translate(" + x + "vw, " + y + "vw)";
	let margin = elem.style.marginLeft;
	elem.style.marginRight = -elem.offsetWidth*vw100 + "vw";
	elem.style.marginLeft = "";
	await sleep(499);
	elem.style.transform = "";
	elem.style.position = "";
	elem.style.marginLeft = margin;
	elem.style.marginRight = margin;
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
	return "url('img/" + path + "." + ext + "')";
}

function setCardArtwork(elem, card, size = "large") {
	if (!elem || !card) return;
	if (card.artwork) {
		const artPath = size === "small" ? card.artwork.replace("img/lg/", "img/sm/") : card.artwork;
		elem.style.backgroundImage = `url("${artPath}")`;
		elem.classList.add("cyber-card-art");
		elem.classList.remove("no-art");
		elem.removeAttribute("data-title");
	} else if (card.filename) {
		elem.classList.remove("cyber-card-art");
		const faction = card.faction || card.deck;
		elem.style.backgroundImage = (size === "small" ? smallURL : largeURL)(faction + "_" + card.filename);
		elem.classList.remove("no-art");
		elem.removeAttribute("data-title");
	} else {
		elem.classList.remove("cyber-card-art");
		elem.style.backgroundImage = "none";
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

// Get audio instance
function getAudio(name, ext = "mp3")
{
	return new Audio(audioURL(name, ext));
}
// Play sound effect
async function playAudio(name, ext = "mp3")
{
	return await asyncAudio(getAudio(name, ext));
}

function asyncAudio(audio)
{
	if (!userInteracted || !audio)
		return
	return new Promise(r => {
		audio.play();
		audio.onended = r;
	});
}

// Pauses execution until the passed number of milliseconds as expired
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Suspends execution until the predicate condition is met, checking every ms milliseconds
function sleepUntil(predicate, ms) {
	return new Promise(resolve => {
		let timer = setInterval( function () {
			if (predicate()) {
				clearInterval(timer);
				resolve();
			}
		}, ms)
	});
}

// Initializes the interractive YouTube object
function onYouTubeIframeAPIReady() {
	ui.initYouTube();
}

/*----------------------------------------------------*/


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
			el.addEventListener("click", () => this.pickChoice(idx));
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
			const j = randomInt(i + 1);
			[arr[i], arr[j]] = [arr[j], arr[i]];
		}
		return arr;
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
				pairs.push(Math.random() < 0.5 ? [a, sorted[bestIdx]] : [sorted[bestIdx], a]);
			}
		}
		return pairs;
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
		const isCyberpunkCard = card =>
			card.collection === "cyberpunk" || factions[card.deck]?.group === "cyberpunk";
		const cardMatchesPool = card =>
			selectedPool === "mixed" ||
			(selectedPool === "cyberpunk" ? isCyberpunkCard(card) : !isCyberpunkCard(card));

		const leaders = card_dict
			.map((c, index) => ({ index, card: c }))
			.filter(item => item.card.row === "leader" && cardMatchesPool(item.card));
		this.shuffle(leaders);
		const leaderA = leaders[0];
		const leaderB = leaders.find(l => l.card.deck !== leaderA.card.deck) || leaders[1];
		this.leaderPair = [leaderA, leaderB];

		// Build Multiverse unit pool (cap 2 copies per card name for variety)
		const unitPool = [];
		const specialPool = [];
		const nameCounts = {};
		card_dict.forEach((c, index) => {
			const cnt = Number(c.count) || 0;
			if (cnt <= 0 || c.row === "leader" || !cardMatchesPool(c)) return;
			if (c.deck === "special" || c.deck === "weather") {
				specialPool.push({ index, card: c });
			} else {
				const allowed = Math.min(cnt, 2);
				for (let k = 0; k < allowed; k++) {
					nameCounts[c.name] = (nameCounts[c.name] || 0) + 1;
					if (nameCounts[c.name] <= 2) {
						unitPool.push({ index, card: c });
					}
				}
			}
		});

		this.shuffle(unitPool);
		const sortedUnits = unitPool.slice().sort((a, b) => this.scoreCard(b.card) - this.scoreCard(a.card));
		const q = Math.floor(sortedUnits.length / 4);
		const tierBuckets = [
			sortedUnits.slice(0, q),
			sortedUnits.slice(q, q * 2),
			sortedUnits.slice(q * 2, q * 3),
			sortedUnits.slice(q * 3)
		];

		// 3 pairs from Tier 1, 3 from Tier 2, 3 from Tier 3, 2 from Tier 4 = 11 unit pairs each for Player & AI
		const tierTargets = [6, 6, 6, 4];
		const allUnitPairs = [];
		tierBuckets.forEach((bucket, idx) => {
			this.shuffle(bucket);
			const pairs = this.buildBalancedPairs(bucket, tierTargets[idx], 3);
			allUnitPairs.push(...pairs);
		});
		this.shuffle(allUnitPairs);

		const playerUnitPairs = allUnitPairs.slice(0, 11);
		const aiUnitPairs = allUnitPairs.slice(11, 22);

		this.shuffle(specialPool);
		const specialPairs = this.buildBalancedPairs(specialPool, 2, 5);

		// AI drafts its 11 unit pairs + 1 special pair immediately using smart scoring
		const aiAllPairs = [...aiUnitPairs, ...(specialPairs[1] ? [specialPairs[1]] : [])];
		aiAllPairs.forEach(pair => {
			if (!pair || pair.length < 2) return;
			const s0 = this.scoreCard(pair[0].card);
			const s1 = this.scoreCard(pair[1].card);
			const aiPick = (s0 > s1 || (s0 === s1 && Math.random() < 0.5)) ? 0 : 1;
			this.opCards.push(pair[aiPick]);
			this.meFromOpDraft.push(pair[1 - aiPick]);
		});

		// Player picks: Leader first, then 11 unit pairs + 1 special pair (12 card picks)
		this.playerPairs = [...playerUnitPairs, ...(specialPairs[0] ? [specialPairs[0]] : [])];
		this.step = -1; // -1 = Leader pick, 0..11 = Card picks
		this.renderStep();
		this.updateStats();
		this.renderPickedPanel();
	}

	describeCard(card) {
		if (card.row === "leader") {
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
		if (this.step === -1) {
			this.progressElem.textContent = "Step 1 of " + (totalPicks + 1) + " — Choose Your Leader (Opponent gets the other)";
			pair = this.leaderPair;
		} else {
			this.progressElem.textContent = "Pick " + (this.step + 1) + " of " + totalPicks + " — Choose 1 card (Opponent gets the other)";
			pair = this.playerPairs[this.step];
		}

		pair.forEach((item, idx) => {
			const el = this.choiceElems[idx];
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
		});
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
		countEl.textContent = totalShown + " / 24";

		const listEl = document.getElementById("draft-picked-list");
		listEl.innerHTML = "";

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

			listEl.appendChild(cardEl);
		});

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
			? (s.total + " / 24")
			: (this.mePickedLive.length + " / 12");
		document.getElementById("draft-stat-units").textContent = s.units;
		document.getElementById("draft-stat-specials").textContent = s.specials;
		document.getElementById("draft-stat-power").textContent = s.power;
		document.getElementById("draft-stat-heroes").textContent = s.heroes;
		document.getElementById("draft-stat-leader").textContent = this.meLeader ? this.meLeader.card.name.split(" - ")[0] : "—";
		document.getElementById("draft-stat-op-leader").textContent = this.opLeader ? this.opLeader.card.name.split(" - ")[0] : "—";
	}

	showComplete() {
		this.choicesWrap.classList.add("hide");
		this.completeWrap.classList.remove("hide");
		this.progressElem.textContent = "Draft Complete — Ready for Battle!";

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

	startMatch() {
		const me_deck = this.toDeckObject(this.meLeader, this.meCards);
		const op_deck = this.toDeckObject(this.opLeader, this.opCards);

		game.isDraftMode = true;
		player_me = new Player(0, "Player 1", me_deck);
		player_op = new Player(1, "Player 2", op_deck);

		this.screen.classList.add("hide");
		document.body.classList.remove("menu-open", "start-open", "draft-open");
		game.startGame();
	}
}

const eventManager = new EventManager(); 
let userInteracted = false;
var ui = new UI();
var board = new Board();
var weather = new Weather();
var game = new Game();
var player_me, player_op;
AudioManager.init();

ui.enablePlayer(false);
let dm = new DeckMaker();
let draftManager = new DraftManager();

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

// =========================================================
// FACTION SELECT SCREEN
// =========================================================
const FactionSelectScreen = (() => {
	const WITCHER_FACTIONS = [
		{
			key: "realms",
			name: "Northern Realms",
			shield: "img/icons/deck_shield_realms.png",
			desc: "Draw a card at the start of a round won. Forge an army of humans with leader Foltest.",
			ability: "Draw on win"
		},
		{
			key: "nilfgaard",
			name: "Nilfgaard",
			shield: "img/icons/deck_shield_nilfgaard.png",
			desc: "Win the round if the score is tied. The Emperor's legions do not fail.",
			ability: "Wins draws"
		},
		{
			key: "monsters",
			name: "Monsters",
			shield: "img/icons/deck_shield_monsters.png",
			desc: "One random Monster card remains after each round. Overwhelming numbers.",
			ability: "Card stays"
		},
		{
			key: "scoiatael",
			name: "Scoia'tael",
			shield: "img/icons/deck_shield_scoiatael.png",
			desc: "Choose who goes first at the start of the game. Ambush tactics.",
			ability: "Goes first"
		},
		{
			key: "skellige",
			name: "Skellige",
			shield: "img/icons/deck_shield_skellige.png",
			desc: "Two discard pile cards return to the battlefield at round start. Viking resilience.",
			ability: "Resurrect 2"
		}
	];

	const screen = document.getElementById("faction-select-screen");
	const witcherContainer = document.getElementById("fs-factions");
	const cyberpunkContainer = document.getElementById("fs-cyberpunk-factions");
	let returnTo = "menu";

	function factionCards() {
		return WITCHER_FACTIONS.concat(
			Object.keys(factions)
				.filter(key => factions[key].group === "cyberpunk")
				.map(key => ({
					key,
					name: factions[key].name,
					desc: factions[key].description,
					ability: factions[key].description.split(".")[0],
					initials: factions[key].initials,
					emblem: factions[key].emblem,
					factionArt: factions[key].factionArt,
					group: "cyberpunk"
				}))
		);
	}

	function build() {
		witcherContainer.innerHTML = "";
		cyberpunkContainer.innerHTML = "";
		factionCards().forEach(f => {
			const card = document.createElement("button");
			card.type = "button";
			card.className = "fs-faction-card" + (dm.faction === f.key ? " is-current" : "");
			card.setAttribute("aria-pressed", String(dm.faction === f.key));
			if (f.factionArt) {
				card.classList.add("has-faction-art");
				card.style.setProperty("--faction-art", `url("${f.factionArt}")`);
			}
			const emblem = f.shield
				? `<img class="fs-faction-shield" src="${f.shield}" alt="">`
				: f.emblem
					? `<img class="fs-faction-shield fs-faction-logo" src="${f.emblem}" alt="">`
				: `<span class="fs-faction-shield fs-faction-initials" aria-hidden="true">${f.initials}</span>`;
			card.innerHTML = `
				${emblem}
				<span class="fs-faction-name">${f.name}</span>
				<span class="fs-faction-desc">${f.desc}</span>
				<span class="fs-faction-cta">${dm.faction === f.key ? "Current Deck · Open" : "Choose Deck"}</span>
			`;
			card.addEventListener("click", () => choose(f.key));
			(f.group === "cyberpunk" ? cyberpunkContainer : witcherContainer).appendChild(card);
		});
	}

	function choose(factionKey) {
		AudioManager.playSFX('menu_opening');
		// Tell DeckMaker to load this faction
		if (typeof dm !== "undefined" && dm.loadFaction) {
			dm.loadFaction(factionKey);
		}
		screen.classList.add("hide");
		document.getElementById("deck-customization").classList.remove("hide");
		document.body.classList.remove("faction-select-open");
		document.body.classList.remove("menu-open", "start-open");
	}

	function show(destination = "menu") {
		returnTo = destination;
		if (destination === "deck")
			document.getElementById("deck-customization").classList.add("hide");
		build();
		screen.classList.remove("hide");
		document.body.classList.add("faction-select-open");
	}

	function hide() {
		screen.classList.add("hide");
		document.body.classList.remove("faction-select-open");
	}

	// Back button
	document.getElementById("fs-back-btn").addEventListener("click", () => {
		AudioManager.playSFX('menu_opening');
		hide();
		if (returnTo === "deck") {
			document.getElementById("deck-customization").classList.remove("hide");
		} else {
			document.getElementById("start-screen").classList.remove("hide");
			document.body.classList.add("menu-open", "start-open");
		}
	});

	return { show, hide };
})();

function fitBoardToViewport() {
	const boardH = window.innerWidth * 1080 / 1920;
	const scale = boardH > window.innerHeight ? (window.innerHeight / boardH) : 1;
	const mainEl = document.querySelector("main");
	const deckEl = document.getElementById("deck-customization");
	[mainEl, deckEl].forEach(el => {
		if (!el) return;
		el.style.transformOrigin = "top center";
		el.style.transform = scale < 1 ? `scale(${scale})` : "";
	});
	// Re-align row scores after resize
	alignRowScores();
	alignGameSettings();
}

function alignGameSettings() {
	const main = document.querySelector("main");
	if (!main) return;
	const controls = ["toggle-music", "toggle-sfx", "toggle-notifications"]
		.map(id => document.getElementById(id))
		.filter(element => element && !element.classList.contains("deck-menu"));
	if (!controls.length) return;

	const mainRect = main.getBoundingClientRect();
	const bottom = Math.max(12, window.innerHeight - mainRect.bottom + 12);
	let left = Math.max(12, mainRect.left + 12);
	controls.forEach(element => {
		element.style.position = "fixed";
		element.style.top = "auto";
		element.style.right = "auto";
		element.style.bottom = bottom + "px";
		element.style.left = left + "px";
		left += element.getBoundingClientRect().width + 10;
	});
}

window.addEventListener("resize", fitBoardToViewport);
fitBoardToViewport();

/**
- alignRowScores() — pixel-perfect centering of row-score circles.
 *
- board.jpg (1920×1080) has 6 circles at these Y-centers:
-   op-siege:  75px
-   op-ranged: 206px
-   op-close:  345px
-   me-close:  493px  (first row of me-field)
-   me-ranged: 626px
-   me-siege:  764px
- All circles are 54px tall → radius 27px
 *
- Strategy: for each .field-row we get the row's bounding rect,
- compute where the circle center should be in px, then set
- the .row-score element's top so it is centered there.
 */
function alignRowScores() {
	const main = document.querySelector("main");
	if (!main) return;
	const mainRect = main.getBoundingClientRect();
	const boardH = mainRect.height;
	const localBoardH = main.offsetHeight;
	const scaleY = localBoardH ? boardH / localBoardH : 1;
	if (!scaleY) return;

	// Score circles are measured in the 1920×1080 board image.
	const circleY = {
		"op-siege": 75,
		"op-ranged": 206,
		"op-close": 345,
		"me-close": 493,
		"me-ranged": 626,
		"me-siege": 764,
	};
	const circleCenterX = 537;
	const circleSize = 54;
	const scaleX = main.offsetWidth ? mainRect.width / main.offsetWidth : 1;
	const fitScoreNumber = (scoreEl, circleH) => {
		const digits = String(scoreEl.textContent || "0").trim().length;
		const ratio = digits >= 4 ? 0.47 : digits === 3 ? 0.68 : 0.9;
		const minRatio = digits >= 4 ? 0.5 : 0.68;
		const visibleFontSize = Math.max(Math.min(9, circleH * minRatio), Math.min(36, circleH * ratio));
		scoreEl.style.fontSize = (visibleFontSize / scaleY) + "px";
		scoreEl.classList.toggle("score-three-digits", digits >= 3);
	};

	const fieldOp = document.getElementById("field-op");
	const fieldMe = document.getElementById("field-me");
	if (!fieldOp || !fieldMe) return;

	// op rows: siege, ranged, close
	const opRows = fieldOp.querySelectorAll(".field-row");
	const opRowNames = ["siege", "ranged", "close"];
	opRows.forEach((row, i) => {
		const scoreEl = row.querySelector(".row-score");
		if (!scoreEl) return;
		const rowRect = row.getBoundingClientRect();
		const key = "op-" + opRowNames[i];
		// Circle center Y in page pixels
		const circleCenterY = mainRect.top + (circleY[key] / 1080) * boardH;
		const circleH = (circleSize / 1080) * boardH;
		const circleW = (circleSize / 1920) * mainRect.width;
		// Row top in page pixels
		const rowTop = rowRect.top;
		const scoreH = circleH / scaleY;
		const scoreTop = (circleCenterY - rowTop - circleH / 2) / scaleY;
		const scoreLeft = (
			mainRect.left + (circleCenterX / 1920) * mainRect.width - rowRect.left - circleW / 2
		) / scaleX;
		scoreEl.style.top = scoreTop + "px";
		scoreEl.style.height = scoreH + "px";
		scoreEl.style.left = scoreLeft + "px";
		scoreEl.style.width = circleW / scaleX + "px";
		fitScoreNumber(scoreEl, circleH);
	});

	// me rows: close, ranged, siege
	const meRows = fieldMe.querySelectorAll(".field-row");
	const meRowNames = ["close", "ranged", "siege"];
	meRows.forEach((row, i) => {
		const scoreEl = row.querySelector(".row-score");
		if (!scoreEl) return;
		const rowRect = row.getBoundingClientRect();
		const key = "me-" + meRowNames[i];
		const circleCenterY = mainRect.top + (circleY[key] / 1080) * boardH;
		const circleH = (circleSize / 1080) * boardH;
		const circleW = (circleSize / 1920) * mainRect.width;
		const rowTop = rowRect.top;
		const scoreH = circleH / scaleY;
		const scoreTop = (circleCenterY - rowTop - circleH / 2) / scaleY;
		const scoreLeft = (
			mainRect.left + (circleCenterX / 1920) * mainRect.width - rowRect.left - circleW / 2
		) / scaleX;
		scoreEl.style.top = scoreTop + "px";
		scoreEl.style.height = scoreH + "px";
		scoreEl.style.left = scoreLeft + "px";
		scoreEl.style.width = circleW / scaleX + "px";
		fitScoreNumber(scoreEl, circleH);
	});
}

// Run alignment at start and whenever game updates scores
window.addEventListener("load", () => setTimeout(() => {
	alignRowScores();
	alignGameSettings();
}, 150));
// MutationObserver to re-align whenever row-score content changes
(function setupScoreObserver() {
	const obs = new MutationObserver(() => alignRowScores());
	document.querySelectorAll(".row-score").forEach(el =>
		obs.observe(el, { childList: true, characterData: true, subtree: true })
	);
	// Also observe field sections appearing
	const main = document.querySelector("main");
	if (main) obs.observe(main, { subtree: false, childList: true });
})();

function initStartBgAnimation() {
	const canvas = document.getElementById("start-bg-canvas");
	if (!canvas) return;
	const ctx = canvas.getContext("2d");
	const embers = [];
	const COUNT = 65;

	function resize() {
		canvas.width = window.innerWidth;
		canvas.height = window.innerHeight;
	}
	resize();
	window.addEventListener("resize", resize);

	for (let i = 0; i < COUNT; i++) {
		embers.push({
			x: Math.random() * canvas.width,
			y: Math.random() * canvas.height,
			r: 0.8 + Math.random() * 2.4,
			vy: -(0.3 + Math.random() * 0.9),
			vx: (Math.random() - 0.5) * 0.45,
			alpha: 0.2 + Math.random() * 0.7,
			emerald: Math.random() < 0.28,
			phase: Math.random() * Math.PI * 2
		});
	}

	function tick(t) {
		const startScreen = document.getElementById("start-screen");
		if (startScreen && !startScreen.classList.contains("hide")) {
			const w = canvas.width, h = canvas.height;
			ctx.clearRect(0, 0, w, h);

			const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, h * 0.05, w * 0.5, h * 0.5, w * 0.7);
			grad.addColorStop(0, "rgba(38, 28, 16, 0.42)");
			grad.addColorStop(0.5, "rgba(12, 24, 19, 0.25)");
			grad.addColorStop(1, "rgba(3, 3, 3, 0.95)");
			ctx.fillStyle = grad;
			ctx.fillRect(0, 0, w, h);

			for (const e of embers) {
				e.y += e.vy;
				e.x += e.vx + Math.sin(t * 0.0012 + e.phase) * 0.22;
				if (e.y < -10) { e.y = h + 10; e.x = Math.random() * w; }
				if (e.x < -10) e.x = w + 10;
				if (e.x > w + 10) e.x = -10;

				const pulse = 0.65 + 0.35 * Math.sin(t * 0.003 + e.phase);
				const a = e.alpha * pulse;
				ctx.beginPath();
				ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
				ctx.fillStyle = e.emerald
					? `rgba(64, 232, 172, ${a})`
					: `rgba(255, 190, 75, ${a})`;
				ctx.shadowBlur = 10;
				ctx.shadowColor = e.emerald ? "rgba(64, 232, 172, 0.8)" : "rgba(255, 165, 45, 0.85)";
				ctx.fill();
			}
			ctx.shadowBlur = 0;
		}
		requestAnimationFrame(tick);
	}
	requestAnimationFrame(tick);
}
initStartBgAnimation();

document.addEventListener('click', () => userInteracted = true, { once: true });