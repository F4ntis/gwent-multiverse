"use strict"

class Enum {constructor(val){this.val = val;} toString(){return this.val;}};

const DURATION_CARD_PLACEMENT = 1000;

const DUR_FADE_STEP = 10;

// Bumped whenever local artwork/CSS/JS changes so Brave cannot serve stale files.
const GC_ASSET_VERSION = "20261206h";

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
	async startTurn(player, runId = game.runId){
		if (!game.isCurrentRun(runId) || game.currPlayer !== player) return;
		if (player.opponent().passed && (player.winning || 
				player.deck.faction === "nilfgaard" && player.total === player.opponent().total) ){
			await player.passRound(runId);
			return;
		}
		let data_max = this.getMaximums();
		let data_board = this.getBoardData();
		let weights = player.hand.cards.map(c => 
			({weight: this.weightCard(c, data_max, data_board), action: async () => await this.playCard(c, data_max, data_board)}) );
		if (player.leaderAvailable)
			weights.push( {weight: this.weightLeader(player.leader, data_max, data_board), action: async () => await player.activateLeader(runId)} );
		weights.push( {weight: this.weightPass(), action: async () => await player.passRound(runId)} );
		// A NaN, negative or fractional weight would make the pick below miss every
		// option and leave the bot stuck on its turn.
		weights.forEach(w => {
			if (!Number.isFinite(w.weight) || w.weight < 0) {
				if (Number.isNaN(w.weight)) console.warn("AI weight is NaN");
				w.weight = 0;
			} else w.weight = Math.ceil(w.weight);
		});
		let weightTotal = weights.reduce( (a,c) => a + c.weight, 0);
		if (weightTotal === 0){
			for (let i=0; i<player.hand.cards.length; ++i) {
				let card = player.hand.cards[i];
				if (card.row === "weather" && this.weightWeather(card) > 0 || card.abilities.includes("avenger")) {
					await weights[i].action();
					return;
				}
			}
			await player.passRound(runId);
		} else {
			let rand = gameRandomInt(weightTotal);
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
		let rmax = board.row.map(r => {
			const powerOf = c => r.calcCardScore(c);
			return {
				row: r,
				cards: r.cards.filter(c => c.isUnit()).reduce( (a, c) => {
					if (!a.length) return [c];
					const current = powerOf(a[0]);
					const next = powerOf(c);
					return next > current ? [c] : next === current ? a.concat([c]) : a;
				}, [])
			};
		});
		const rowMax = r => r.cards.length ? Math.max(...r.cards.map(c => r.row.calcCardScore(c))) : 0;
		
		let max = rmax.filter((r,i) => r.cards.length && i < 3).reduce((a,r) => Math.max(a, rowMax(r)), 0);
		let max_me = rmax.filter((r,i) => i < 3 && r.cards.length && rowMax(r) === max).reduce((a,r) => 
			a.concat(r.cards.map(c => ({row:r, card:c})))
		, []);
		
		max = rmax.filter((r,i) => r.cards.length && i > 2).reduce((a,r) => Math.max(a, rowMax(r)), 0);
		let max_op = rmax.filter((r,i) => i > 2 && r.cards.length && rowMax(r) === max).reduce((a,r) => 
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
			weathers.splice(gameRandomInt(weathers.length), 1);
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
		else if (typeof ncIsNC === "function" && ncIsNC(c) && c.faction === "special" && (!c.row || c.row === "special"))
			await this.ncSpecial(c);
		else if (typeof swIsSW === "function" && swIsSW(c) && c.faction === "special" && (!c.row || c.row === "special"))
			await this.swSpecial(c);
		else
			await this.player.playCard(c);
	}

	// Night City globals have no row of their own. Pick a sensible row on the
	// AI side instead of sending them to board.getRow("", ...) which is invalid.
	async ncSpecial(card){
		let row = null;
		if (typeof ncSideRows === "function") {
			const rows = ncSideRows(this.player);
			if (card.abilities.includes("nc_adrenaline_converter")) {
				const free = rows.filter(r => r.special === null);
				if (!free.length) {
					await board.toGrave(card, card.holder.hand);
					this.player.endTurn();
					return;
				}
				const candidates = free.filter(r => r.cards.some(c =>
					typeof ncIsOrdinary === "function" ? ncIsOrdinary(c) : c.isUnit()));
				row = (candidates.length ? candidates : free)
					.reduce((best, r) => r.cards.length > best.cards.length ? r : best);
			} else {
				row = rows[0];
			}
		}
		if (!row) row = board.getRow(card, "close", this.player);
		await this.player.playCardToRow(card, row);
	}

	// Star Wars specials have no row of their own. Pick a sensible row on the
	// AI side instead of sending them to board.getRow("", ...) which is invalid.
	async swSpecial(card){
		let row = null;
		if (typeof swSideRows === "function") {
			const rows = swSideRows(this.player);
			if (card.abilities.includes("sw_rally_cry")) {
				const free = rows.filter(r => r.special === null);
				if (!free.length) {
					await board.toGrave(card, card.holder.hand);
					this.player.endTurn();
					return;
				}
				const candidates = free.filter(r => r.cards.some(c =>
					typeof swIsOrdinary === "function" ? swIsOrdinary(c) : c.isUnit()));
				row = (candidates.length ? candidates : free)
					.reduce((best, r) => r.cards.length > best.cards.length ? r : best);
			} else {
				row = rows[0];
			}
		}
		if (!row) row = board.getRow(card, "close", this.player);
		await this.player.playCardToRow(card, row);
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
			targ = data.scorch[gameRandomInt(data.scorch.length)];
		} else {
			let units = grave.findCards(c => c.isResurrectableUnit());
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
			targ = data.medic[gameRandomInt(data.medic.length)];
		} else if (data.scorch.length) {
			targ = data.scorch[gameRandomInt(data.scorch.length)];
		} else {
			let pairs = max.rmax.filter((r,i) => i<3 && r.cards.length).reduce((a,r) => 
				r.cards.map(c => ({r:r.row, c:c})).concat(a)
			, []);
			let pair = pairs[gameRandomInt(pairs.length)];
			targ = pair.c;
			row = pair.r;
		}
		
		for (let i = 0; !row ; ++i){
			if (board.row[i].cards.indexOf(targ) !== -1){
				row = board.row[i];
				break;
			}
		}
		
		// Move the target first, then place Decoy. The old unawaited timeout
		// could fire after the turn had already ended and hand control to the
		// wrong side. Decoy returns the target to the hand of the player who
		// played it, even when the target is an enemy Spy.
		targ.holder = this.player;
		targ.owner = this.player;
		await board.moveTo(targ, this.player.hand, row);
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
		return dif > 0 ? close : dif < 0 ? ranged : gameRandom() > 0.5 ? close : ranged;
	}

	// Assigns a weight for how likely the controller is to Pass the round.
	// Passing while behind just gives the round away, so it is never chosen
	// voluntarily; a modest lead only gets a modest pass chance.
	weightPass(){
		if (this.player.health === 1)
			return 0;
		const opponent = this.player.opponent();
		const lead = this.player.total - opponent.total;
		if (lead < 0)
			return 0;
		// Far ahead but low on cards: preserve the lead for the next round.
		if (lead > 30 && opponent.hand.cards.length - this.player.hand.cards.length > 2)
			return 100;
		return Math.min(30, Math.floor(lead / 2));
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
		const row = board.row[index];
		// Fresh effective total: row.total is stale while the triggering card is
		// still being placed, and raw card.power ignores weather/Morale/buffs.
		if (row.calcScore() < 10)
			return 0;
		return row.maxUnits().reduce((a, c) => a + row.calcCardScore(c), 0);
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
		let delta = dif[1] - dif[0];
		if (typeof pokerWeightDelta === "function") {
			try { delta += Number(pokerWeightDelta(card, row, this.player)) || 0; } catch (e) { /* ignore */ }
		}
		return delta;
	}
	
	// Calculates the weight for playing a weather card
	weightWeather(card) {
		let rows;
		if (card.abilities.includes("clear"))
			rows = Object.values(weather.types).filter(t => t.count > 0).flatMap(t => t.rows);
		else
			rows = Object.values(weather.types).filter(t => t.count === 0 && t.name === card.abilities[0]).flatMap(t => t.rows);
		if (!rows.length)
			return 0;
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
		let units = owner.grave.findCards(c => c.isResurrectableUnit());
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
		return Math.max(0, this.weightWeather({abilities:[weather_id], row:"weather"}));
	}
	
	// Assigns a weights for how likely the controller with play a card from its hand
	weightCard(card, max, data){
		if (ncIsNC(card) && (card.faction === "special" || card.faction === "weather") &&
			typeof ncAIWeightSpecial === "function")
			return ncAIWeightSpecial(card);
		if (typeof swIsSW === "function" && swIsSW(card) &&
			(card.faction === "special" || card.faction === "weather") &&
			typeof swAIWeightSpecial === "function")
			return swAIWeightSpecial(card);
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
				// Effective power, not stale card.power: weather/Morale/Bond/buffs
				// change what Scorch actually destroys.
				const scorchPowerOf = c => typeof scorchPower === "function"
					? scorchPower(c) : (Number(c && c.power) || 0);
				let power_op = max.op.length ? scorchPowerOf(max.op[0].card) : 0;
				let power_me = max.me.length ? scorchPowerOf(max.me[0].card) : 0;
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
		// Poker mode: include combo delta for normal unit placements.
		if (typeof pokerWeightDelta === "function" && !card.isSpecial() && card.row !== "weather" && !card.abilities.includes("scorch") && !card.abilities.includes("cyber_scorch")) {
			try { score += Number(pokerWeightDelta(card, row, this.player)) || 0; } catch (e) { /* ignore */ }
		}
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

		// Poker mode can strongly discourage overflowing a full row. Keep a tiny
		// positive weight for a card that still has power so the AI never runs out
		// of legal plays and passes its turn by accident.
		if (game.pokerMode && score <= 0 && row.calcCardScore(card) > 0)
			score = 0.1;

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

function shouldSubmitOnlineAction(player) {
	const online = window.GwentOnline;
	const room = online && online.getRoom();
	return Boolean(
		game.onlineMatchContext &&
		player === player_me &&
		room &&
		room.userId === room.hostUserId
	);
}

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
		const rowName = typeof row === "string" ? row : row && row.elem && row.elem.dataset.row;
		await this.playCardAction(
			card,
			async () => await board.moveTo(card, row, this.hand),
			rowName ? { row: rowName } : {}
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
		ui.showPreviewVisuals(card);
		await sleep(this.controller instanceof ControllerAI ? 300 : 600);
		ui.hidePreview(card);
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
		try {
			for (let x of card.placed)
				await x(card, this);
		} finally {
			// A thrown ability must never leave card selection locked forever.
			game.placedEffectsActive = false;
		}
		if (typeof cyberRefreshConditions === "function") cyberRefreshConditions();
		card.elem.classList.add("noclick");
		await sleep(game.currPlayer?.controller instanceof ControllerAI ? 200 : 350);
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
		this.resizeCardContainer(10, 0.09, .00275);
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
		// Re-align score circles after each update (defensive)
		if (typeof alignRowScores === "function") alignRowScores();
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
		if (card.isDecoy())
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
		
		this.elem.addEventListener("click",() => ui.selectRow(this), false);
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
	async moveTo(card, dest, source) {
		if (!card)
			return;
		if (isString(dest))
			dest = this.getRow(card, dest);
		await translateTo(card, source ? source : null, dest);
		const playedFromHand = (card.collection === "cyberpunk" || card.collection === "starwars") &&
			dest instanceof Row && source === card.holder.hand;
		const preserveBoardState = source instanceof Row && dest instanceof Row;
		if (playedFromHand) card.playedFromHand = true;
		if (preserveBoardState) card.preserveBoardState = true;
		try {
			const movedCard = source ? source.removeCard(card) : card;
			if (movedCard)
				await dest.addCard(movedCard);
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
		// Incremented for every new game so async animation callbacks from an
		// abandoned game can no longer drive the current one.
		this.runId = 0;
		this.randomGenerator = null;
		// Restore poker mode from session preference; default to classic.
		try {
			this.pokerMode = localStorage?.getItem("gm_mode") === "poker";
		} catch (e) {
			this.pokerMode = false;
		}
		this.reset();
	}

	setRandomSeed(seed) {
		this.randomGenerator = typeof GwentSeededRandom !== "undefined" ? new GwentSeededRandom(seed) : null;
	}

	restoreRandomState(state) {
		if (typeof GwentSeededRandom === "undefined") return;
		if (!this.randomGenerator) {
			this.randomGenerator = new GwentSeededRandom(state);
		} else {
			this.randomGenerator.restore(state);
		}
	}

	getRandomState() {
		return this.randomGenerator ? this.randomGenerator.snapshot() : null;
	}

	random() {
		return this.randomGenerator ? this.randomGenerator.next() : Math.random();
	}

	reset() {
		[typeof player_me === "undefined" ? null : player_me, typeof player_op === "undefined" ? null : player_op]
			.forEach(player => {
				if (player && (typeof GwentRemoteController !== "undefined" && player.controller instanceof GwentRemoteController))
					player.controller.cancel();
			});
		this.runId = (this.runId || 0) + 1;
		this.onlineMatchContext = null;
		this.onlineMatchStarted = false;
		this.onlineStartActionId = null;
		this.activeOnlineActionId = null;
		if (typeof ui !== "undefined" && typeof ui.cancelRedraw === "function")
			ui.cancelRedraw();
		["me", "op"].forEach(tag =>
			document.getElementById("passed-" + tag)?.classList.remove("passed"));
		this.firstPlayer = null;
		this.currPlayer = null;
		
		this.gameStart = [];
		this.roundStart = [];
		this.roundEnd = [];
		this.roundPostClear = [];
		this.turnStart = [];
		this.turnEnd = [];
		
		this.roundCount = 0;
		this.endingTurn = false;
		this.pendingEndTurn = false;
		this.roundHistory = [];
		this.roundDamage = 0;
		this.lastRoundWinner = null;
		this.cyberMedicDepth = 0;
		if (typeof cyberResetEffects === "function") cyberResetEffects();
		
		this.randomRespawn = false;
		this.doubleSpyPower = false;
		// Keep pokerMode across resets/rematches; it's controlled by menu/UI.

		this.placedEffectsActive = false; //TODO replace with propper game state
		
		weather.reset();
		board.row.forEach(r => r.reset());
	}

	// True only while the async game loop started with this id is still current.
	isCurrentRun(runId) {
		return this.runId === runId;
	}

	updateTurnStatus() {
		const status = document.getElementById("turn-status");
		if (!status) return;
		status.classList.toggle("hide", this.state !== GameState.PLAYING);
		const playerLabel = player => !player
			? "—"
			: player === player_me
			? "You"
			: player === player_op ? "Opponent" : "—";
		document.getElementById("turn-round").textContent = String(this.roundCount || 1);
		document.getElementById("turn-first-player").textContent = playerLabel(this.firstPlayer);
		document.getElementById("turn-current-player").textContent = playerLabel(this.currPlayer);
		status.dataset.turn = this.currPlayer === player_me
			? "me"
			: this.currPlayer === player_op ? "op" : "pending";
	}
	
	// Sets up player faction abilities and psasive leader abilities
	initPlayers(p1, p2){
		let l1 = ability_dict[p1.leader.abilities[0]];
		let l2 = ability_dict[p2.leader.abilities[0]];
		if (this.pokerMode) {
			// Poker mode: leaders are artwork only, with no active or passive ability.
			p1.disableLeader();
			p2.disableLeader();
		} else if (l1 === ability_dict["emhyr_whiteflame"] || l2 === ability_dict["emhyr_whiteflame"]){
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
		// Capture the players and a run id: a second start cancels this one at
		// every await instead of continuing to draw into the newer game.
		const runId = ++this.runId;
		const me = player_me, op = player_op;
		EventManager.gameOpened.dispatch();
		this.initPlayers(me, op);
		this.setState(GameState.PLAYING);
		this.updateTurnStatus();
		AudioManager.playSFX('game_opening');
		await this.runEffects(this.gameStart);
		if (!this.isCurrentRun(runId)) return;
		await this.coinToss(runId, me, op);
		if (!this.isCurrentRun(runId)) return;
		AudioManager.playSFX('redraw');
		await Promise.all([...Array(10).keys()].map( async () => {
			if (!this.isCurrentRun(runId)) return;
			await me.deck.draw(me.hand);
			await op.deck.draw(op.hand);
		}));
		if (!this.isCurrentRun(runId)) return;

		// The guest's redraw has to be visible in the room state before the
		// match starts, otherwise the remote player has no authorized action
		// it can submit. Create the request first and publish it with the
		// initial snapshot.
		let remoteRedraw = null;
		if (this.onlineMatchContext && (typeof GwentRemoteController !== "undefined" && op.controller instanceof GwentRemoteController)) {
			const opponentLimit = op.deck.faction === "afterlife" ? 3 : 2;
			remoteRedraw = op.controller.requestRedraw(op.hand.cards, opponentLimit)
				.catch(error => {
					if (this.isCurrentRun(runId) && window.GwentOnline)
						window.GwentOnline.reportError(error);
					return null;
				});
		}
		if (this.onlineMatchContext) {
			try {
				if (this.onlineStartActionId) {
					// A Draft room is already in the drafting phase; the final
					// pick commits the transition into the game snapshot.
					await window.GwentOnline.commitCurrentEngineTransition(
						this.onlineMatchContext,
						this.onlineStartActionId,
						"playing"
					);
					this.onlineMatchStarted = true;
					this.onlineStartActionId = null;
				} else if (!this.onlineMatchStarted) {
					const firstTurnUserId = this.currPlayer === me
						? this.onlineMatchContext.seatUsers.me
						: this.onlineMatchContext.seatUsers.op;
					await window.GwentOnline.startCurrentEngineMatch(
						this.onlineMatchContext,
						firstTurnUserId
					);
					this.onlineMatchStarted = true;
				}
			} catch (error) {
				if ((typeof GwentRemoteController !== "undefined" && op.controller instanceof GwentRemoteController)) op.controller.cancel();
				if (window.GwentOnline) window.GwentOnline.reportError(error);
				ui.enablePlayer(false);
				return;
			}
		}
		if (!this.isCurrentRun(runId)) return;
		AudioManager.playSFX("game_start");
		await this.initialRedraw(runId, me, op, remoteRedraw);
		if (!this.isCurrentRun(runId)) return;
		this.currPlayer = this.firstPlayer;
		this.startRound(runId);
	}

	// Simulated coin toss to determine who starts game
	async coinToss(runId, me, op){
		if (this.firstPlayer) {
			this.updateTurnStatus();
			return;
		}
		this.firstPlayer = (gameRandom() < 0.5) ? me : op;
		this.updateTurnStatus();
		await ui.notification(this.firstPlayer.tag + "-coin", 1200);
		if (!this.isCurrentRun(runId)) return;
	}

	// Allows the player to swap out up to two cards from their iniitial hand
	async initialRedraw(runId, me, op, remoteRedraw = null){
		if (remoteRedraw) {
			const result = await remoteRedraw;
			if (!this.isCurrentRun(runId)) return;
			if (result) {
				if (this.activeOnlineActionId) {
					try {
						await window.GwentOnline.commitCurrentEngineTransition(
							this.onlineMatchContext,
							this.activeOnlineActionId,
							"playing"
						);
						this.activeOnlineActionId = null;
					} catch (error) {
						window.GwentOnline.reportError(error);
						ui.enablePlayer(false);
						return;
					}
				}
				for (const cardName of result.cards) {
					const card = op.hand.cards.find(item => item.name === cardName);
					if (card) {
						AudioManager.playSFX('redraw');
						op.deck.swap(op.hand, card);
					}
				}
			}
		} else {
			const opponentLimit = op.deck.faction === "afterlife" ? 3 : 2;
			for (let i=0; i<opponentLimit; i++) {
				if (typeof op.controller.redraw === "function") op.controller.redraw();
			}
		}
		const playerLimit = me.deck.faction === "afterlife" ? 3 : 2;
		await ui.chooseRedrawCards(me.hand.cards, playerLimit, card => {
			// Never touch the hand of a game that has already been replaced.
			if (!this.isCurrentRun(runId)) return null;
			const before = new Set(me.hand.cards);
			AudioManager.playSFX('redraw');
			me.deck.swap(me.hand, card);
			// The deck can hand the very same card back.
			return me.hand.cards.find(item => !before.has(item)) || card;
		});
		if (!this.isCurrentRun(runId)) return;
		ui.enablePlayer(false);
	}
	
	// Initiates a new round of the game
	async startRound(runId = this.runId){
		if (!this.isCurrentRun(runId)) return;
		// Pasywka wyboru pierwszego gracza (Scoia'tael / Legendy) ustawia firstPlayer przed startem.
		if (!this.currPlayer && this.firstPlayer) this.currPlayer = this.firstPlayer;
		this.firstPlayer = this.currPlayer;
		this.roundCount++;
		this.updateTurnStatus();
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
		if (!this.isCurrentRun(runId)) return;
		
		if ( !player_me.canPlay() )
			player_me.setPassed(true);
		if ( !player_op.canPlay() )
			player_op.setPassed(true);
		
		if (player_op.passed && player_me.passed)
			return this.endRound(runId);
		
		if (this.currPlayer.passed)
			this.currPlayer = this.currPlayer.opponent();
		
		this.updateTurnStatus();
		await ui.notification("round-start", 1200);
		if (!this.isCurrentRun(runId)) return;
		AudioManager.playSFX(this.currPlayer === player_me ? "turn_me" : "turn_op");
		await ui.notification(this.currPlayer.tag + "-turn", this.currPlayer === player_me ? 1200 : 700);
		if (!this.isCurrentRun(runId)) return;
		this.startTurn(runId);
	}

	// Starts a new turn. Enables client interraction in client's turn.
	async startTurn(runId = this.runId) {
		if (!this.isCurrentRun(runId)) return;
		this.updateTurnStatus();
		await this.runEffects(this.turnStart);
		if (!this.isCurrentRun(runId)) return;
		if (this.onlineMatchContext) {
			try {
				if (!this.onlineMatchStarted) {
					const firstTurnUserId = this.currPlayer === player_me
						? this.onlineMatchContext.seatUsers.me
						: this.onlineMatchContext.seatUsers.op;
					await window.GwentOnline.startCurrentEngineMatch(
						this.onlineMatchContext,
						firstTurnUserId
					);
					this.onlineMatchStarted = true;
				} else if (this.activeOnlineActionId) {
					await window.GwentOnline.commitCurrentEngineTransition(
						this.onlineMatchContext,
						this.activeOnlineActionId,
						"playing"
					);
					this.activeOnlineActionId = null;
				}
			} catch (error) {
				window.GwentOnline.reportError(error);
				ui.enablePlayer(false);
				return;
			}
			if (!this.isCurrentRun(runId)) return;
		}
		ui.enablePlayer(this.currPlayer === player_me);
		this.currPlayer.startTurn(runId);
	}

	// Ends the current turn and may end round. Disables client interraction in client's turn.
	async endTurn(runId = this.runId) {
		// A stale action from a replaced game must never drive this one.
		if (!this.isCurrentRun(runId) || !this.currPlayer) return;
		if (this.endingTurn) {
			// Never swallow a turn-end request that arrives while animations are
			// still running (AI card / pass). Queue it and run it as soon as the
			// current sequence finishes, otherwise a passed player keeps control
			// and the human cannot pass.
			this.pendingEndTurn = true;
			return;
		}
		const current = this.currPlayer;
		this.endingTurn = true;
		try {
			if (current === player_me)
				ui.enablePlayer(false);
			await this.runEffects(this.turnEnd);
			if (!this.isCurrentRun(runId)) return;
			if (current.passed)
				await ui.notification(current.tag + "-pass", current === player_me ? 1200 : 600);
			if (!this.isCurrentRun(runId)) return;
			if (player_op.passed && player_me.passed)
				this.endRound(runId);
			else
			{
				if (!current.opponent().passed)
				{
					this.currPlayer = current.opponent();
					this.updateTurnStatus();
					AudioManager.playSFX(this.currPlayer === player_me ? "turn_me" : "turn_op");
					await ui.notification(this.currPlayer.tag + "-turn", this.currPlayer === player_me ? 1200 : 700);
					if (!this.isCurrentRun(runId)) return;
				}
				await this.startTurn(runId);
			}
		} finally {
			this.endingTurn = false;
			if (this.pendingEndTurn) {
				this.pendingEndTurn = false;
				if (this.isCurrentRun(runId)) this.endTurn(runId);
			}
		}
	}
	
	// Ends the round and may end the game. Determines final scores and the round winner.
	async endRound(runId = this.runId) {
		if (!this.isCurrentRun(runId)) return;
		let dif = board.pokerMode() ? board.pokerDif() : player_me.total - player_op.total;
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
		if (!this.isCurrentRun(runId)) return;
		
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
		if (!this.isCurrentRun(runId)) return;
		await this.runEffects(this.roundPostClear);
		if (!this.isCurrentRun(runId)) return;

		EventManager.roundEnded.dispatch(this.roundCount, player_me.total, player_op.total);
		if (!this.isCurrentRun(runId)) return;
		if (player_me.health === 0 || player_op.health === 0)
			this.endGame();
		else
		{
			this.currPlayer = dif < 0 ? player_me : dif > 0 ? player_op : this.firstPlayer.opponent();
			this.startRound(runId);
		}
	}
	
	// Sets up and displays the end-game screen
	async endGame() {
		if (this.onlineMatchContext && this.onlineMatchStarted && this.activeOnlineActionId) {
			try {
				await window.GwentOnline.commitCurrentEngineTransition(
					this.onlineMatchContext,
					this.activeOnlineActionId,
					"finished"
				);
				this.activeOnlineActionId = null;
			} catch (error) {
				window.GwentOnline.reportError(error);
			}
		}
		let endScreen = document.getElementById("end-screen");
		// Poker mode has no deck builder, so make the end-screen actions match.
		if (this.customize_elem)
			this.customize_elem.textContent = this.pokerMode ? "Main Menu" : "Customize";
		if (this.newGame_elem)
			this.newGame_elem.textContent = this.pokerMode ? "New Random Game" : "New Game";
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
		// Poker mode has no deck builder, so Exit always goes to the main menu.
		const toMainMenu = this.isDraftMode || this.pokerMode;
		const msg = toMainMenu
			? "This will return you to the main menu."
			: "This will return you to the deck customization menu.";
		ui.popup(
			"Resume", ()=>{},
			"Exit", ()=> toMainMenu ? this.returnToStartMenu() : this.returnToCustomization(),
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
		// The poker help button belongs to a match, not to the main menu.
		if (typeof window.hidePokerCheatSheet === "function") window.hidePokerCheatSheet();
		AudioManager.playSFX('menu_opening');
		this.setState(GameState.CUSTOMIZE);
	}
	
	// Returns the client to the deck customization screen (or Draft screen in draft mode)
	returnToCustomization(){
		// Poker mode never shows deck customization; go back to the main menu.
		if (this.pokerMode && !this.isDraftMode) {
			this.returnToStartMenu();
			return;
		}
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
		// Poker mode always restarts with fresh random decks for both sides.
		if (this.pokerMode && typeof window.startPokerGame === "function") {
			this.endScreen.classList.add("hide");
			window.startPokerGame();
			return;
		}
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
		this.collection = card_data.collection || (
			factions[card_data.deck]?.group === "cyberpunk" ? "cyberpunk" :
			factions[card_data.deck]?.group === "starwars" ? "starwars" : "");
		this.superUnit = card_data.superUnit === true;
		this.abilities = (card_data.ability === "") ? [] : card_data.ability.split(" ");
		this.row = (card_data.deck === "weather") ? card_data.deck : card_data.row;
		this.filename = card_data.filename;
		this.artwork = card_data.artwork || "";
		if (card_data.muster)
		{
			this.muster = card_data.muster;
		}
		// Fields used by Night City / Star Wars mode data
		for (const key of ["pairWith", "ncSpecial", "ncRow", "swPairWith", "swSpecial", "swRow"]) {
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
			if (ncIsNC(card_data) && typeof ncAudioFor === "function") this.audio = ncAudioFor(this.audio);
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
		
		if (this.row === "leader" && card_data.description)
			this.desc = card_data.description;
		else
		{
			this.desc = this.row ==="agile" ? ability_dict["agile"].description : "";
			for (let i=this.abilities.length-1; i>=0; --i) {
				this.desc += ability_dict[this.abilities[i]].description;
			}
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
		let elem = this.elem?.children[0]?.children[0];
		if (n !== this.power) {
			this.power = n;
			if (elem) elem.textContent = this.power;
		}
		// Special and weather cards have no power-number element. Keep the
		// stored power in sync without touching the DOM in that case.
		if (!elem) return;
		elem.dataset.digits = String(Math.abs(this.power)).length;
		elem.style.color = (n>this.basePower) ? "goldenrod" : (n<this.basePower) ? "red" : "";
	}
	
	// Resets the power of this card to default
	resetPower(){
		if (!this.preserveBoardState) {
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
		
		if (bFade) fadeIn(anim, 200);
		if (bExpand) anim.style.backgroundSize = "100% auto";
		await sleep(200);
		
		if (bExpand) anim.style.backgroundSize = "80% auto";
		await sleep(500);
		
		if (bFade) fadeOut(anim, 200);
		if (bExpand) anim.style.backgroundSize = "40% auto";
		await sleep(200);
		
		anim.style.backgroundImage = "";
	}
	
	// Animates the scorch effect
	async scorch(name){
		let anim = this.elem.children[3];
		anim.style.backgroundSize = "cover";
		anim.style.backgroundImage = iconURL("anim_" + name);
		await sleep(50);
		
		fadeIn(anim, 200);
		await sleep(700);
		
		fadeOut(anim, 200);
		await sleep(200);
		
		anim.style.backgroundSize = "";
		anim.style.backgroundImage = "";
	}
	
	// Returns true if this is a combat card that is not a Hero
	isUnit(){
		return isCombatUnitCard(this);
	}
	
	// Returns true if card is sent to a Row's special slot
	isSpecial() {
		return this.faction === "special" &&
			["horn", "mardroeme", "sw_rally_cry", "nc_adrenaline_converter"].some(a => this.abilities.includes(a));
	}

	isHero() { return this.hero; }
	isDecoy() { return this.abilities.includes("decoy"); }

	isResurrectableUnit() {
		return this.isUnit() && !this.hero && !this.isDecoy() &&
			this.name !== "Take Control Token" && this.name !== "Mind Trick Token";
	}

	// Compares by type then power then name
	static compare(a, b){
		if (!a || !b)
			return a === b ? 0 : a ? 1 : -1;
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
		const isSwapToken = card.name === "Take Control Token" || card.name === "Mind Trick Token";
		if (card.hero) {
			bg = "power_hero";
			elem.classList.add("hero");
		} else if (card.faction === "weather") {
			const icon = (typeof swIsSW === "function" && swIsSW(card))
				? swPowerIcon(card)
				: (ncIsNC(card) && typeof ncPowerIcon === "function"
					? ncPowerIcon(card)
					: (ability_dict[card.abilities[0]]?.icon || card.abilities[0]));
			bg = "power_" + icon;
		} else if (card.faction === "special") {
			const icon = isSwapToken
				? "decoy"
				: ((typeof swIsSW === "function" && swIsSW(card))
					? swPowerIcon(card)
					: (ncIsNC(card) && typeof ncPowerIcon === "function"
						? ncPowerIcon(card)
						: (ability_dict[card.abilities[0]]?.icon || card.abilities[0])));
			bg = "power_" + icon;
		elem.classList.add("special");
		} else {
			bg = "power_normal";
		}
		if (bg) power.style.backgroundImage = iconURL(bg);
		
		let row = document.createElement("div");
		elem.appendChild(row);
		// Swap tokens (Take Control / Mind Trick) are Decoy-style markers. Keep
		// their row for scoring, but do not paint a power number or row badge.
		const hideCombatBadges = isSwapToken;
		if (!hideCombatBadges && (card.row === "close" || card.row === "ranged" || card.row === "siege" || card.row === "agile")) {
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
		this.musicStartTimer = null;
		// The soundtrack is served entirely from the six local MP3 files.
		this.musicTracks = [
			{ type: "local", src: "music/belleteyn_night.mp3", name: "Belleteyn Night â€” Songs of the Past" },
			{ type: "local", src: "music/back_on_the_path.mp3", name: "Back On The Path" },
			{ type: "local", src: "music/drink_up_theres_more.mp3", name: "Drink Up, There's More!" },
			{ type: "local", src: "music/the_nightingale.mp3", name: "The Nightingale" },
			{ type: "local", src: "music/a_story_you_wont_believe.mp3", name: "A Story You Won't Believe" },
			{ type: "local", src: "music/another_round_for_everyone.mp3", name: "Another Round For Everyone" }
		];
		this.musicTrackIndex = randomInt(this.musicTracks.length);
		this.backgroundAudio = document.getElementById("background-music");
		this.backgroundAudio?.addEventListener("ended", () => this.nextMusicTrack());
		this.toggleMusic_elem = document.getElementById("toggle-music");
		this.toggleSettings.push(this.toggleMusic_elem);
		// The icon reflects the SAVED state from the start (not always faded).
		this.toggleMusic_elem.classList.toggle("fade", !Settings.music.isEnabled());
		this.toggleMusic_elem.addEventListener("click", () => {
			this.toggleVolumePanel(this.toggleMusic_elem);
			this.toggleMusic();
		}, false);
		// Browsers only allow audible playback after a real gesture. Keep the
		// player muted at first, then restore sound on the first click/key.
		const resumeAudio = () => {
			const track = this.musicTracks[this.musicTrackIndex];
			if (track) this.playLocalTrack(track);
		};
		document.addEventListener('pointerdown', resumeAudio, { capture: true, once: true });
		document.addEventListener('keydown', resumeAudio, { capture: true, once: true });
		// Short pause before the first song, as before. If autoplay is blocked,
		// resumeAudio() restarts it at the player's first click/keypress.
		if (Settings.music.isEnabled()) {
			clearTimeout(this.musicStartTimer);
			this.musicStartTimer = setTimeout(() => this.playMusicTrack(), 2500);
		}
		this.toggleNotifications_elem = document.getElementById("toggle-notifications");
		this.toggleSettings.push(this.toggleNotifications_elem);
		this.toggleNotifications_elem.addEventListener("click", () => this.toggleNotifications(), false);
		if (!Settings.notifications.isEnabled())
			this.toggleNotifications_elem.classList.add("fade");
		this.toggleSFX_elem = document.getElementById("toggle-sfx");
		this.toggleSettings.push(this.toggleSFX_elem);
		this.toggleSFX_elem.addEventListener('click', () => {
			this.toggleVolumePanel(this.toggleSFX_elem);
			this.toggleSFX();
		});
		if (!Settings.soundEffects.isEnabled())
			this.toggleSFX_elem.classList.add("fade");

		this.fullscreen_elem = document.getElementById("toggle-fullscreen");
		if (this.fullscreen_elem) {
			this.toggleSettings.push(this.fullscreen_elem);
			this.fullscreen_elem.addEventListener('click', () => this.toggleFullscreen());
			this.fullscreen_elem.addEventListener('keydown', e => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					this.toggleFullscreen();
				}
			});
			document.addEventListener('fullscreenchange', () => this.updateFullscreenIcon());
			document.addEventListener('webkitfullscreenchange', () => this.updateFullscreenIcon());
			this.updateFullscreenIcon();
		}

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

		this.setupVolumeControls();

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
	
	// Wires the music and sound volume sliders.
	setupVolumeControls(){
		const volumeSettings = [this.toggleMusic_elem, this.toggleSFX_elem];
		document.addEventListener("pointerdown", event => {
			document.body.classList.toggle("touch-volume-mode", event.pointerType === "touch");
			if (volumeSettings.some(setting => setting.contains(event.target))) return;
			volumeSettings.forEach(setting => {
				setting.classList.remove("volume-open");
				setting.setAttribute("aria-expanded", "false");
			});
		});
		// Dragging a slider must not bubble up and toggle its parent icon.
		document.querySelectorAll(".volume-control").forEach(panel => {
			panel.addEventListener("click", e => e.stopPropagation());
			panel.addEventListener("mousedown", e => e.stopPropagation());
		});
		const setFill = slider => slider.style.setProperty("--fill", slider.value + "%");
		const musicSlider = document.getElementById("music-volume");
		if (musicSlider) {
			musicSlider.value = Settings.musicVolume.get();
			setFill(musicSlider);
			musicSlider.addEventListener("input", () => {
				Settings.musicVolume.set(musicSlider.value);
				setFill(musicSlider);
				this.applyMusicVolume();
			});
		}
		const sfxSlider = document.getElementById("sfx-volume");
		if (sfxSlider) {
			sfxSlider.value = Settings.sfxVolume.get();
			setFill(sfxSlider);
			sfxSlider.addEventListener("input", () => {
				Settings.sfxVolume.set(sfxSlider.value);
				setFill(sfxSlider);
				// Affects cached effects AND any effect currently playing.
				AudioManager.applyVolume();
			});
			sfxSlider.addEventListener("change", () => AudioManager.playSFX('ui_card'));
		}
		this.applyMusicVolume();
	}

	toggleVolumePanel(setting){
		if (!document.body.classList.contains("touch-volume-mode")) return;
		const shouldOpen = !setting.classList.contains("volume-open");
		[this.toggleMusic_elem, this.toggleSFX_elem].forEach(control => {
			const isOpen = control === setting && shouldOpen;
			control.classList.toggle("volume-open", isOpen);
			control.setAttribute("aria-expanded", String(isOpen));
		});
	}

	// Applies the saved volume to the local background track.
	applyMusicVolume(){
		const volume = Settings.musicVolume.get() / 100;
		if (this.backgroundAudio) this.backgroundAudio.volume = volume;
	}

	// Picks a random local track, avoiding an immediate repeat when possible.
	randomMusicTrack(exclude){
		const pool = this.musicTracks.filter(track => track !== exclude);
		const list = pool.length ? pool : this.musicTracks;
		return list[randomInt(list.length)];
	}

	// Advances to a RANDOM local MP3 track.
	nextMusicTrack(){
		const current = this.musicTracks[this.musicTrackIndex];
		const next = this.randomMusicTrack(current);
		this.musicTrackIndex = this.musicTracks.indexOf(next);
		if (Settings.music.isEnabled()) this.playMusicTrack();
	}

	// Starts (or resumes) one of the six local MP3 soundtrack files.
	playLocalTrack(track){
		if (!track || !this.backgroundAudio || !Settings.music.isEnabled()) return;
		if (this.backgroundAudio.getAttribute("src") !== track.src)
			this.backgroundAudio.src = track.src;
		this.applyMusicVolume();
		try {
			const playing = this.backgroundAudio.play();
			if (playing && typeof playing.catch === "function")
				playing.catch(() => { /* wait for the first user gesture */ });
		} catch (e) { /* autoplay blocked */ }
	}

	// Starts the selected local track after the initial 2.5s delay.
	playMusicTrack(){
		if (!Settings.music.isEnabled() || this.musicTracks.length === 0) return;
		let track = this.musicTracks[this.musicTrackIndex];
		if (!track) {
			track = this.musicTracks[0];
			this.musicTrackIndex = 0;
		}
		this.playLocalTrack(track);
	}

	// Called when client toggles the music
	toggleMusic(){
		const enabled = !Settings.music.isEnabled();
		Settings.music.setEnabled(enabled);
		this.toggleMusic_elem.classList.toggle("fade", !enabled);
		if (enabled) {
			// The icon click itself is a user gesture, so sound is allowed now.
			this.playMusicTrack();
		} else {
			clearTimeout(this.musicStartTimer);
			this.backgroundAudio?.pause();
		}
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
		this.toggleSFX_elem.classList.toggle("fade", !useSFX);
		if (useSFX) {
			// audible confirmation when switching effects back on
			AudioManager.playSFX('ui_card');
		} else {
			// immediately silence effects that are already playing
			AudioManager.stopAll();
		}
	}

	// Fullscreen works on desktop and on mobile browsers (with a prefix fallback).
	async toggleFullscreen() {
		try {
			const doc = document;
			const active = doc.fullscreenElement || doc.webkitFullscreenElement;
			if (active) {
				const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
				if (exit) await exit.call(doc);
			} else {
				const root = doc.documentElement;
				const enter = root.requestFullscreen || root.webkitRequestFullscreen;
				if (enter) await enter.call(root);
			}
		} catch (e) {
			/* Fullscreen can be blocked by the browser; ignore gracefully. */
		}
		this.updateFullscreenIcon();
	}

	updateFullscreenIcon() {
		if (!this.fullscreen_elem) return;
		const active = !!(document.fullscreenElement || document.webkitFullscreenElement);
		const img = this.fullscreen_elem.querySelector('img');
		if (img) img.src = active ? 'svg/fullscreen_exit.svg' : 'svg/fullscreen.svg';
		this.fullscreen_elem.classList.toggle('is-fullscreen', active);
	}
	

	// Called when the player selects a selectable card
	async selectCard(card) {
		let pCard = this.previewCard;
		if (card === pCard)
			return;
		if (pCard === null || card.holder.hand.cards.includes(card)) {
			this.setSelectable(null, false);
			this.showPreview(card);
			return;
		}

		const isDecoy = pCard.isDecoy();
		const isTakeControl = pCard.abilities.includes("nc_take_control") || pCard.abilities.includes("sw_mind_trick");
		if (!isDecoy && !isTakeControl)
			return;

		// Read the row from the clicked unit itself. Never reuse a stale
		// lastRow, otherwise the replacement token lands in the wrong row.
		const targetRow = board.row.find(r => r.cards.includes(card));
		if (!targetRow)
			return;
		const player = pCard.owner || pCard.holder;
		const onOwnSide = typeof ncSideRows === "function" && ncSideRows(player).includes(targetRow);
		const ordinary = typeof ncIsOrdinary === "function"
			? ncIsOrdinary(card)
			: card.isUnit() && !card.abilities.includes("spy") && !card.hero;
		const valid = card.isUnit() && onOwnSide &&
			(isDecoy || ordinary || card.abilities.includes("spy"));
		if (!valid)
			return;

		this.hidePreview(card);
		this.enablePlayer(false);
		// Decoy / Take Control / Mind Trick return the target to the hand of the player who
		// played the special, not to the target card's previous owner. This
		// matters when the target is an enemy Spy sitting on our side.
		card.holder = player;
		card.owner = player;
		await board.moveTo(card, player.hand, targetRow);
		if (isDecoy) {
			await board.moveTo(pCard, targetRow, pCard.holder.hand);
		} else {
			const tokenIndex = pCard.abilities.includes("sw_mind_trick") && typeof swIndices !== "undefined"
				? swIndices.token : ncIndices.token;
			const token = new Card(card_dict[tokenIndex], player);
			await board.moveTo(token, targetRow);
			await board.toGrave(pCard, pCard.holder.hand);
		}
		pCard.holder.endTurn();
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
		if (this.previewCard.isDecoy() || this.previewCard.abilities.includes("nc_take_control") ||
			this.previewCard.abilities.includes("sw_mind_trick"))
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
			if (card.row === "leader" || card.faction === "faction" ||
				card.abilities.length === 0 && card.row !== "agile")
				desc.children[0].style.backgroundImage = "";
			else {
				const icon = (typeof swIsSW === "function" && swIsSW(card) && card.faction === "weather")
					? swPowerIcon(card)
					: (card.faction === "weather" && ncIsNC(card) && typeof ncPowerIcon === "function"
						? ncPowerIcon(card) : (ability_dict[str]?.icon || str));
				desc.children[0].style.backgroundImage = iconURL("card_ability_" + icon);
			}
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
		const fadeSpeed = 100;
		duration = Math.max(200, Math.round(duration * 0.6) - 2*fadeSpeed);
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

	// Closes a redraw modal left over from an abandoned game. Its promise
	// resolves with an empty selection so the old startGame loop stops quietly.
	cancelRedraw() {
		const resolve = this.redrawResolve;
		if (!resolve) return;
		this.redrawResolve = null;
		if (this.redrawConfirm) {
			document.getElementById("initial-redraw-confirm")?.removeEventListener("click", this.redrawConfirm);
			this.redrawConfirm = null;
		}
		document.getElementById("initial-redraw")?.classList.add("hide");
		document.getElementById("initial-redraw-cards")?.replaceChildren();
		resolve([]);
	}

	// Redraws happen one at a time: clicking a card swaps it at once, the new card
	// takes its place and may be redrawn again while redraws remain.
	async chooseRedrawCards(cards, limit, swapCard) {
		this.cancelRedraw();
		const modal = document.getElementById("initial-redraw");
		const grid = document.getElementById("initial-redraw-cards");
		const count = document.getElementById("initial-redraw-count");
		const confirm = document.getElementById("initial-redraw-confirm");
		let used = 0;
		grid.replaceChildren();

		const updateSelection = () => {
			count.textContent = `${limit - used} / ${limit} redraws left`;
			confirm.textContent = used ? "Start match" : "Keep hand";
			grid.classList.toggle("is-spent", used >= limit);
		};

		cards.slice().forEach(initialCard => {
			let card = initialCard;
			const choice = document.createElement("button");
			choice.type = "button";
			choice.className = "initial-redraw-choice";
			const art = document.createElement("div");
			art.className = "initial-redraw-art card-lg";
			const show = () => {
				choice.setAttribute("aria-label", "Redraw " + card.name);
				setCardArtwork(art, card);
			};
			show();
			choice.appendChild(art);
			choice.addEventListener("click", () => {
				if (used >= limit) return;
				const next = swapCard(card);
				if (!next) return;
				card = next;
				used++;
				show();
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
				this.redrawResolve = null;
				this.redrawConfirm = null;
				resolve();
			};
			this.redrawResolve = resolve;
			this.redrawConfirm = confirmSelection;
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
					await action(container, cards[gameRandomInt(cards.length)]);
				}
			else if ((typeof GwentRemoteController !== "undefined" && player_op.controller instanceof GwentRemoteController) &&
				player_op.controller.activeAction)
				await player_op.controller.chooseFromContainer(container, count, action, predicate);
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
		if (game.currPlayer && (typeof GwentRemoteController !== "undefined" && game.currPlayer.controller instanceof GwentRemoteController) &&
			game.currPlayer.controller.activeAction)
			return game.currPlayer.controller.chooseOption(yes, no);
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
		if (card.abilities.includes("nc_take_control") || card.abilities.includes("sw_mind_trick")) {
			// Pick the unit directly â€” no row highlight and no carousel.
			for (let r of board.row) {
				r.elem.classList.remove("row-selectable", "noclick");
				r.elem_special.classList.remove("row-selectable");
				r.elem_special.classList.add("noclick");
			}
			const player = card.owner || card.holder;
			const sideRows = typeof ncSideRows === "function" ? ncSideRows(player) : [];
			for (let r of board.row) {
				if (!sideRows.includes(r)) continue;
				for (let c of r.cards) {
					if (c !== card && (ncIsOrdinary(c) || c.abilities.includes("spy")))
						c.elem.classList.remove("noclick");
				}
			}
			return;
		}
		if (card.abilities.includes("nc_adrenaline_converter") || card.abilities.includes("sw_rally_cry")) {
			// Row buffs go into the horn slot of one of your own rows.
			const own = ncSideRows(card.owner || card.holder);
			for (let r of board.row) {
				const mine = own.includes(r) && r.special === null;
				for (const el of [r.elem, r.elem_special]) {
					el.classList.toggle("row-selectable", mine);
					el.classList.toggle("noclick", !mine);
				}
			}
			return;
		}
		if (((ncIsNC(card) && card.faction === "special") || ((typeof swIsSW === "function" && swIsSW(card)) && card.faction === "special")) ) {
			// Night City / Star Wars specials are global: they may be dropped on any row.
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
			const myRows = typeof ncSideRows === "function" ? ncSideRows(card.holder) : board.row.slice(3);
			for (let i=0; i<6; ++i) {
				let r = board.row[i];
				let units = myRows.includes(r) ? r.cards.filter(c => c.isUnit()) : [];
				if (units.length === 0) {
					r.elem_special.classList.add("noclick");
					r.elem.classList.remove("card-selectable");
				} else {
					units.forEach( c => c.elem.classList.remove("noclick") );
				}
				r.elem.classList.remove("row-selectable");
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
		if (game.currPlayer && (typeof GwentRemoteController !== "undefined" && game.currPlayer.controller instanceof GwentRemoteController) &&
			game.currPlayer.controller.activeAction) {
			const rows = card.row === "agile"
				? [
					board.getRow(card, "close", card.holder),
					board.getRow(card, "ranged", card.holder)
				]
				: [board.getRow(card, card.row, card.holder)];
			return game.currPlayer.controller.chooseRow(card, rows);
		}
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
				this.previews[i].classList.toggle(
					"leader-choice-placeholder",
					card.row === "leader" && !card.artwork && !card.filename
				);
				this.previews[i].classList.remove("hide");
				this.previews[i].classList.remove("noclick");
			} else {
				this.previews[i].style.backgroundImage = "";
				this.previews[i].classList.remove("leader-choice-placeholder");
				this.previews[i].classList.add("hide");
				this.previews[i].classList.add("noclick");
			}
		}
		ui.setDescription(this.container.cards[this.indices[this.index]], this.desc);
	}
	
	// Clears and quits the current carousel
	exit() {
		for (let x of this.previews) {
			// Invalidate a pending art probe and remove stale placeholder state.
			x.dataset.artToken = String(Number(x.dataset.artToken || 0) + 1);
			x.style.backgroundImage = "";
			x.classList.remove("cyber-card-art", "no-art", "leader-choice-placeholder");
			x.removeAttribute("data-title");
			x.classList.add("hide", "noclick");
		}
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
		main.children[0].textContent = header ? header : "";
		main.children[1].textContent = description ? description : "";
		main.children[2].children[0].textContent = (yesName) ? yesName : "Yes";
		main.children[2].children[1].textContent = (noName) ? noName : "No";
		this.elem.dataset.variant = header === "Who starts round 1?" ? "choice" : "confirm";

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
		delete this.elem.dataset.variant;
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
			statusElem.textContent = "Saving your deck selectionâ€¦";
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

class AudioManager
{
	static source = {};
	// Every sound instance that has been played, cached or one-shot, is kept
	// here so the slider can change its volume even while it is playing.
	static active = new Set();
	static known = new WeakSet();

	static init()
	{
		[
			'turn_me', 'turn_op', "ui_card", 'ui_card_bank', 'open', 'draw',
			'clear', 'fog', 'frost', 'rain', 
			'horn', 'spy', 'medic', 'morale', 'scorch', 'bond', 'decoy', "mardroeme",
			'hero', 'common_close', 'common_ranged', 'common_siege'
		].forEach(s => AudioManager.source[s] = getAudio(s));
		AudioManager.applyVolume();
	}

	// Applies the saved volume to cached sounds and to sounds already playing.
	static applyVolume()
	{
		const volume = Settings.sfxVolume.get() / 100;
		const apply = a => {
			if (a && typeof a.volume === "number") a.volume = volume;
		};
		Object.values(AudioManager.source).forEach(apply);
		AudioManager.active.forEach(apply);
	}

	// Registers an Audio instance so later slider changes affect it too.
	static track(audio)
	{
		if (!audio || typeof audio.volume !== "number") return audio;
		AudioManager.active.add(audio);
		audio.volume = Settings.sfxVolume.get() / 100;
		if (!AudioManager.known.has(audio)) {
			AudioManager.known.add(audio);
			audio.addEventListener("ended", () => AudioManager.active.delete(audio), { once: true });
		}
		return audio;
	}

	// Used when the sound toggle is switched off: silence sounds already playing.
	static stopAll()
	{
		AudioManager.active.forEach(a => {
			try { a.pause(); a.currentTime = 0; } catch (e) { /* not loaded */ }
		});
		AudioManager.active.clear();
		Object.values(AudioManager.source).forEach(a => {
			try { a.pause(); a.currentTime = 0; } catch (e) { /* not loaded */ }
		});
	}

	static async play(key, waitTime = -1, forceWait = false)
	{
		if (AudioManager.source[key])
		{
			const audio = AudioManager.track(AudioManager.source[key]);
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
			this.sources.push(AudioManager.track(getAudio(paths[i])));
		}
	}

	play()
	{
		const audio = this.sources[this.index];
		AudioManager.track(audio);
		audio.play().then(() => {
			audio.pause();
			audio.currentTime = 0;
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

class SavedNumber
{
	constructor(key, defaultValue = 0, action = ()=>{})
	{
		this.key = key;
		this.action = action;
		const saved = localStorage?.getItem(key);
		const parsed = saved === null || saved === undefined ? NaN : Number(saved);
		this.value = Number.isFinite(parsed) ? parsed : defaultValue;
	}
	get() { return this.value; }
	set(newValue)
	{
		const number = clamp(0, 100, Math.round(Number(newValue) || 0));
		if (this.value === number) return;
		this.value = number;
		localStorage?.setItem(this.key, String(number));
		this.action(number);
	}
}

class Settings
{
	static music = new ToggleOption("gc-music", true);
	static notifications = new ToggleOption("gc-notifications", true);
	static soundEffects = new ToggleOption("gc-sound-effects", true);
	static musicVolume = new SavedNumber("gc-music-volume", 70);
	static sfxVolume = new SavedNumber("gc-sound-volume", 80);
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
	static ncCrewDeck = new SavedDeck("gc-deck-nc-crew-v3", nightcity_default_decks.nc_crew);
	static ncEdgerunnersDeck = new SavedDeck("gc-deck-nc-edgerunners-v2", nightcity_default_decks.nc_edgerunners);
	static ncCorpsDeck = new SavedDeck("gc-deck-nc-corps-v2", nightcity_default_decks.nc_corps);
	static ncGangsDeck = new SavedDeck("gc-deck-nc-gangs-v2", nightcity_default_decks.nc_gangs);
	static ncLegendsDeck = new SavedDeck("gc-deck-nc-legends-v2", nightcity_default_decks.nc_legends);
	static swRebelsDeck = new SavedDeck("gc-deck-sw-rebels-v1", starwars_default_decks.sw_rebels);
	static swEmpireDeck = new SavedDeck("gc-deck-sw-empire-v1", starwars_default_decks.sw_empire);
	static swClonesDeck = new SavedDeck("gc-deck-sw-clones-v1", starwars_default_decks.sw_clones);
	static swHuntersDeck = new SavedDeck("gc-deck-sw-hunters-v1", starwars_default_decks.sw_hunters);
	static swDroidsDeck = new SavedDeck("gc-deck-sw-droids-v1", starwars_default_decks.sw_droids);
	static brothelDeck = new SavedDeck("gc-deck-brothel-v1", nightcity_default_decks.brothel);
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
			case "sw_rebels":
				return Settings.swRebelsDeck;
			case "sw_empire":
				return Settings.swEmpireDeck;
			case "sw_clones":
				return Settings.swClonesDeck;
			case "sw_hunters":
				return Settings.swHuntersDeck;
			case "sw_droids":
				return Settings.swDroidsDeck;
			case "brothel":
				return Settings.brothelDeck;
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
// Appends a version to local images so cache-busting follows every asset.
function assetURL(path) {
	if (!path || !String(path).startsWith("img/")) return path;
	return path + (String(path).includes("?") ? "&" : "?") + "v=" + GC_ASSET_VERSION;
}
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
	return "url('" + assetURL("img/" + path + "." + ext) + "')";
}

function setCardArtwork(elem, card, size = "large") {
	if (!elem || !card) return;
	// Invalidate any older image probe before choosing the new artwork.
	const token = String(Number(elem.dataset.artToken || 0) + 1);
	elem.dataset.artToken = token;
	if (card.artwork) {
		// Night City cards may need an explicit small derivative when the large
		// and small folders use different file-name casing on case-sensitive hosts.
		const smallArt = (card.filename && String(card.filename).includes("/"))
			? card.filename
			: card.artwork.replace("img/lg/", "img/sm/");
		const artPath = assetURL(size === "small" ? smallArt : card.artwork);
		elem.style.backgroundImage = `url("${artPath}")`;
		elem.classList.add("cyber-card-art");
		elem.classList.remove("no-art");
		elem.removeAttribute("data-title");
		const artProbe = new Image();
		artProbe.onerror = () => {
			if (elem.dataset.artToken !== token) return;
			elem.classList.remove("cyber-card-art");
			elem.style.removeProperty("background-image");
			elem.classList.add("no-art");
			elem.setAttribute("data-title", card.name);
		};
		artProbe.src = artPath;
	} else if (card.filename) {
		elem.classList.remove("cyber-card-art");
		const faction = card.faction || card.deck;
		elem.style.backgroundImage = (size === "small" ? smallURL : largeURL)(faction + "_" + card.filename);
		elem.classList.remove("no-art");
		elem.removeAttribute("data-title");
	} else {
		elem.classList.remove("cyber-card-art");
		elem.style.removeProperty("background-image");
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

// Get audio instance. The volume is set immediately so one-shot sounds obey
// the slider from their very first frame (previously they played at 100%).
function getAudio(name, ext = "mp3")
{
	const audio = new Audio(audioURL(name, ext));
	audio.volume = Settings.sfxVolume.get() / 100;
	return audio;
}
// Play sound effect
async function playAudio(name, ext = "mp3")
{
	return await asyncAudio(AudioManager.track(getAudio(name, ext)));
}

function asyncAudio(audio)
{
	if (!userInteracted || !audio)
		return
	AudioManager.track(audio);
	return new Promise(r => {
		audio.play();
		audio.onended = () => {
			AudioManager.active.delete(audio);
			r();
		};
	});
}

// Pauses execution until the passed number of milliseconds as expired
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Suspends execution until the predicate condition is met, checking every ms milliseconds
function sleepUntil(predicate, ms) {
	// A 0 ms interval pegs the CPU and can make the UI feel frozen.
	ms = ms || 30;
	return new Promise(resolve => {
		let timer = setInterval( function () {
			if (predicate()) {
				clearInterval(timer);
				resolve();
			}
		}, ms)
	});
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
			el.addEventListener("click", () => this.chooseDraftCard(idx));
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
	// (Decoy / Hologram, V â€” Afterlife Legend, etc.) have no image at all.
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
		if (this.step === -1) {
			this.progressElem.textContent = "Step 1 of " + (totalPicks + 1) + " - Choose Your Leader (Opponent gets the other)";
			pair = this.leaderPair;
		} else {
			this.progressElem.textContent = "Pick " + (this.step + 1) + " of " + totalPicks + " - Choose 1 card (Opponent gets the other)";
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
		this.progressElem.textContent = "Draft Complete - Ready for Battle!";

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

	startMatch() {
		const onlineRoom = window.GwentOnline && window.GwentOnline.getRoom();
		if (onlineRoom && onlineRoom.game_mode === "draft" && onlineRoom.status === "paired") {
			if (onlineRoom.userId === onlineRoom.hostUserId) {
				this.startOnlineDraft().catch(error => window.GwentOnline.reportError(error));
			} else {
				window.GwentOnline.reportError(new Error("Waiting for the host to start the draft."));
			}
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
		if (Array.isArray(seatPrivate.hand)) names.push(...seatPrivate.hand);
		if (Array.isArray(seatPrivate.deckOrder)) names.push(...seatPrivate.deckOrder);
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

function onlineRestoreTakeCard(pool, serialized, fallbackFaction) {
	const preferredFaction = serialized.faction || fallbackFaction;
	let index = pool.findIndex(card => card.name === serialized.name &&
		(!preferredFaction || card.faction === preferredFaction));
	if (index < 0 && preferredFaction && serialized.faction) {
		index = pool.findIndex(card => card.name === serialized.name && card.faction === fallbackFaction);
	}
	if (index < 0) {
		index = pool.findIndex(card => card.name === serialized.name);
	}
	if (index < 0) {
		throw new Error("The saved match contains an unknown card: " + serialized.name + ".");
	}
	return pool.splice(index, 1)[0];
}

function onlineRestoreCardState(card, serialized, playersByUserId) {
	if (!card) return;
	if (Number.isFinite(serialized.basePower)) card.basePower = serialized.basePower;
	if (Number.isFinite(serialized.damage)) card.damage = serialized.damage;
	if (Number.isFinite(serialized.dynamicBonus)) card.dynamicBonus = serialized.dynamicBonus;
	if (Number.isFinite(serialized.power)) card.power = serialized.power;
	if (serialized.ownerUserId && playersByUserId[serialized.ownerUserId])
		card.owner = playersByUserId[serialized.ownerUserId];
	if (serialized.holderUserId && playersByUserId[serialized.holderUserId])
		card.holder = playersByUserId[serialized.holderUserId];
	if (typeof card.setPower === "function") card.setPower(card.power);
}

function onlineRestoreAddCard(container, card, index) {
	if (!card) return;
	CardContainer.prototype.addCard.call(container, card, index);
	if (typeof container.resize === "function") container.resize();
}

window.GwentRestoreOnlineMatch = async function (options) {
	if (!options || !options.room || !options.sync || !options.state || !options.privateState) {
		throw new Error("The online match cannot be restored.");
	}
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
	const seatUsers = { me: hostUserId, op: guestUserId };
	const hostDeck = onlineRestoreDeckForUser(options, hostUserId);
	const guestDeck = onlineRestoreDeckForUser(options, guestUserId);

	// Invalidate any game loop still running from before the reload without
	// clearing the online match context that has not been rebuilt yet.
	game.runId = (game.runId || 0) + 1;
	game.endingTurn = false;
	game.pendingEndTurn = false;
	game.placedEffectsActive = false;
	game.cyberMedicDepth = 0;
	game.roundDamage = 0;
	if (typeof ui !== "undefined" && typeof ui.cancelRedraw === "function") ui.cancelRedraw();
	weather.reset();
	board.row.forEach(row => row.reset());
	if (typeof player_me !== "undefined" && player_me) player_me.reset();
	if (typeof player_op !== "undefined" && player_op) player_op.reset();

	game.isDraftMode = state.mode === "draft";
	player_me = new Player(0, "Player 1", { faction: hostDeck.faction, leader: hostDeck.leader, cards: [] });
	player_op = new Player(1, "Player 2", { faction: guestDeck.faction, leader: guestDeck.leader, cards: [] });
	player_op.controller = new GwentRemoteController(player_op, guestUserId, game);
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
	(state.rows || []).forEach((rowState, index) => {
		const row = board.row[index];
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
		(rowState.cards || []).forEach(serialized => {
			const ownerId = serialized.ownerUserId || rowState.sideUserId || hostUserId;
			const owner = playersByUserId[ownerId] || player_me;
			const card = onlineRestoreTakeCard(pools[ownerId] || pools[hostUserId], serialized, owner.deck.faction);
			onlineRestoreCardState(card, serialized, playersByUserId);
			card.elem.classList.add("noclick");
			onlineRestoreAddCard(row, card);
		});
		if (rowState.special) {
			const ownerId = rowState.special.ownerUserId || rowState.sideUserId || hostUserId;
			const owner = playersByUserId[ownerId] || player_me;
			const card = onlineRestoreTakeCard(pools[ownerId] || pools[hostUserId], rowState.special, owner.deck.faction);
			onlineRestoreCardState(card, rowState.special, playersByUserId);
			row.special = card;
			row.elem_special.appendChild(card.elem);
			card.elem.classList.add("noclick");
		}
		row.updateScore();
	});

	(state.weather || []).forEach(serialized => {
		const owner = playersByUserId[serialized.ownerUserId] || player_me;
		const ownerId = owner === player_me ? hostUserId : guestUserId;
		const card = onlineRestoreTakeCard(pools[ownerId], serialized, owner.deck.faction);
		onlineRestoreCardState(card, serialized, playersByUserId);
		card.elem.classList.add("noclick");
		onlineRestoreAddCard(weather, card);
		const abilities = typeof swIsSW === "function" && swIsSW(card) &&
			typeof swWeatherAbilities === "function"
			? swWeatherAbilities(card)
			: typeof ncWeatherAbilities === "function"
				? ncWeatherAbilities(card)
				: card.abilities;
		abilities.forEach(ability => {
			if (weather.types[ability]) weather.types[ability].count++;
			weather.types[ability]?.rows.forEach(row => {
				const overlay = row.elem_parent?.getElementsByClassName("row-weather")[0];
				if (overlay) overlay.classList.add(ability);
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
		(publicPlayer.graveyard || []).forEach(serialized => {
			const card = onlineRestoreTakeCard(pool, serialized, player.deck.faction);
			onlineRestoreCardState(card, serialized, playersByUserId);
			card.elem.classList.add("noclick");
			onlineRestoreAddCard(player.grave, card);
		});
		(privatePlayer && Array.isArray(privatePlayer.hand) ? privatePlayer.hand : []).forEach(name => {
			const card = onlineRestoreTakeCard(pool, { name: name }, player.deck.faction);
			onlineRestoreAddCard(player.hand, card);
		});
		const deckOrder = privatePlayer && Array.isArray(privatePlayer.deckOrder)
			? privatePlayer.deckOrder
			: null;
		if (deckOrder) {
			deckOrder.forEach(name => {
				const card = onlineRestoreTakeCard(pool, { name: name }, player.deck.faction);
				onlineRestoreAddCard(player.deck, card);
			});
		}
		const handCount = Number.isInteger(publicPlayer.handCount) ? publicPlayer.handCount : player.hand.cards.length;
		const deckCount = Number.isInteger(publicPlayer.deckCount) ? publicPlayer.deckCount : player.deck.cards.length;
		while (player.hand.cards.length < handCount && pool.length) {
			onlineRestoreAddCard(player.hand, pool.shift());
		}
		while (player.deck.cards.length < deckCount && pool.length) {
			onlineRestoreAddCard(player.deck, pool.shift());
		}
		pool.forEach(card => onlineRestoreAddCard(player.deck, card));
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
	document.getElementById("start-screen").classList.add("hide");
	document.getElementById("draft-screen").classList.add("hide");
	document.body.classList.remove("menu-open", "start-open", "draft-open");
	ui.enablePlayer(room.userId === hostUserId && game.currPlayer === player_me);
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
	document.getElementById("start-screen").classList.add("hide");
	document.body.classList.remove("menu-open", "start-open", "draft-open");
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
	const WITCHER1_FACTIONS = [
		{
			key: "brothel",
			name: "Brothel",
			shield: "img/icons/deck_logo_brothel.png",
			desc: "After a lost round, draw a card. A standalone Witcher 1 deck using The Witcher 3 neutral, weather and special cards.",
			ability: "Draw on loss",
			group: "witcher1"
		}
	];

	const screen = document.getElementById("faction-select-screen");
	const witcherContainer = document.getElementById("fs-factions");
	const witcher1Container = document.getElementById("fs-witcher1-factions");
	const cyberpunkContainer = document.getElementById("fs-cyberpunk-factions");
	const starwarsContainer = document.getElementById("fs-starwars-factions");
	let returnTo = "menu";

	function factionCards() {
		const cyberpunk = Object.keys(factions)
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
			}));
		const starwars = Object.keys(factions)
			.filter(key => factions[key].group === "starwars")
			.map(key => ({
				key,
				name: factions[key].name,
				desc: factions[key].description,
				ability: factions[key].description.split(".")[0],
				initials: factions[key].initials,
				emblem: factions[key].emblem,
				factionArt: factions[key].factionArt,
				group: "starwars"
			}));
		// Order: Witcher 3, Cyberpunk 2077, Star Wars, Witcher 1
		return WITCHER_FACTIONS
			.concat(cyberpunk)
			.concat(starwars)
			.concat(WITCHER1_FACTIONS);
	}

	function build() {
		witcherContainer.innerHTML = "";
		if (witcher1Container) witcher1Container.innerHTML = "";
		cyberpunkContainer.innerHTML = "";
		if (starwarsContainer) starwarsContainer.innerHTML = "";
		factionCards().forEach(f => {
			const card = document.createElement("button");
			card.type = "button";
			card.className = "fs-faction-card" + (dm.faction === f.key ? " is-current" : "");
			card.setAttribute("aria-pressed", String(dm.faction === f.key));
			if (f.factionArt && f.group !== "cyberpunk" && f.group !== "starwars") {
				card.classList.add("has-faction-art");
				card.style.setProperty("--faction-art", `url("${assetURL(f.factionArt)}")`);
			}
			const emblem = f.shield
				? `<img class="fs-faction-shield" src="${assetURL(f.shield)}" alt="">`
				: f.emblem
					? `<img class="fs-faction-shield fs-faction-logo" src="${assetURL(f.emblem)}" alt="">`
				: `<span class="fs-faction-shield fs-faction-initials" aria-hidden="true">${f.initials}</span>`;
			card.innerHTML = `
				${emblem}
				<span class="fs-faction-name">${f.name}</span>
				<span class="fs-faction-desc">${f.desc}</span>
				<span class="fs-faction-cta">${dm.faction === f.key ? "Current Deck · Open" : "Choose Deck"}</span>
			`;
			card.addEventListener("click", () => choose(f.key));
			const targetContainer = f.group === "cyberpunk"
				? cyberpunkContainer
				: f.group === "starwars" && starwarsContainer
					? starwarsContainer
					: f.group === "witcher1" && witcher1Container
						? witcher1Container
						: witcherContainer;
			targetContainer.appendChild(card);
		});
	}

	function choose(factionKey) {
		AudioManager.playSFX('menu_opening');
		// Tell DeckMaker to load this faction
		if (typeof dm !== "undefined" && dm.loadFaction) {
			dm.loadFaction(factionKey);
		}
		screen.classList.add("hide");
		const deckScreen = document.getElementById("deck-customization");
		deckScreen.classList.remove("hide");
		deckScreen.querySelector("#card-bank").scrollTop = 0;
		deckScreen.querySelector("#card-deck").scrollTop = 0;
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

// =========================================================
// START MENU ART â€” randomized crests and hero cards
// =========================================================
const StartMenuArt = (() => {
	const WITCHER_CRESTS = [
		"img/icons/deck_shield_realms.png",
		"img/icons/deck_shield_nilfgaard.png",
		"img/icons/deck_shield_monsters.png",
		"img/icons/deck_shield_scoiatael.png",
		"img/icons/deck_shield_skellige.png"
	];
	const CYBERPUNK_CRESTS = [
		"img/icons/deck_logo_nc_crew.png",
		"img/icons/deck_logo_nc_edgerunners.png",
		"img/icons/deck_logo_nc_corpo.png",
		"img/icons/deck_logo_nc_gangs.png",
		"img/icons/deck_logo_nc_legends.png"
	];
	const STARWARS_CRESTS = [
		"img/icons/deck_logo_sw_rebels.png",
		"img/icons/deck_logo_sw_empire.png",
		"img/icons/deck_logo_sw_clones.png",
		"img/icons/deck_logo_sw_hunters.png",
		"img/icons/deck_logo_sw_droids.png"
	];

	// Hero art lives in img/lg for all franchises.
	const heroArtPath = card => {
		if (card.artwork && /^img\/lg\/[^/]+\.(jpg|png)$/.test(card.artwork))
			return card.artwork;
		if (card.filename && !card.filename.includes("/") && card.deck)
			return `img/lg/${card.deck}_${card.filename}.jpg`;
		return null;
	};
	const heroPool = franchise => card_dict
		.filter(card => {
			const abilities = (card.ability || "").split(" ");
			if (franchise === "cyberpunk") {
				// Include all Night City Hero units AND Night City Leaders for rich hover cycling.
				return /cyberpunk/i.test(card.collection || "") &&
					(abilities.includes("hero") || card.row === "leader");
			}
			if (franchise === "starwars") {
				return card.collection === "starwars" &&
					(abilities.includes("hero") || card.row === "leader");
			}
			return card.row !== "leader" && abilities.includes("hero") &&
				!/cyberpunk/i.test(card.collection || "") && card.collection !== "starwars";
		})
		.map(heroArtPath)
		.filter(Boolean);

	const slots = [
		{ id: "menu-crest-witcher", pool: WITCHER_CRESTS.map(assetURL) },
		{ id: "menu-crest-cyberpunk", pool: CYBERPUNK_CRESTS.map(assetURL) },
		{ id: "menu-crest-starwars", pool: STARWARS_CRESTS.map(assetURL) },
		{ id: "menu-hero-witcher", pool: [...new Set(heroPool("witcher"))].map(assetURL) },
		{ id: "menu-hero-cyberpunk", pool: [...new Set(heroPool("cyberpunk"))].map(assetURL) },
		{ id: "menu-hero-starwars", pool: [...new Set(heroPool("starwars"))].map(assetURL) }
	].map(slot => ({ ...slot, elem: document.getElementById(slot.id) }));

	function shufflePool(pool) {
		const shuffled = pool.slice();
		for (let i = shuffled.length - 1; i > 0; i--) {
			const j = randomInt(i + 1);
			[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
		}
		return shuffled;
	}
	function pickDifferent(slot, current) {
		if (!slot.pool.length) return current;
		if (!slot.bag || !slot.bag.length) {
			slot.bag = shufflePool(slot.pool);
			if (slot.bag.length > 1 && slot.bag[slot.bag.length - 1] === current) {
				[slot.bag[0], slot.bag[slot.bag.length - 1]] =
					[slot.bag[slot.bag.length - 1], slot.bag[0]];
			}
		}
		return slot.bag.pop();
	}

	// Continuous smooth cycling: a new image is shown every 650ms for as long
	// as the pointer stays on the mode card. Each swap gets a gentle pulse.
	const timers = new WeakMap();
	function startShuffle(slot) {
		stopShuffle(slot);
		const img = slot.elem;
		if (!img || !slot.pool.length) return;
		const cycle = () => {
			img.src = pickDifferent(slot, img.getAttribute("src"));
			img.classList.add("art-cycling");
			setTimeout(() => img.classList.remove("art-cycling"), 300);
		};
		cycle();
		timers.set(slot, setInterval(cycle, 650));
	}
	function stopShuffle(slot) {
		const timer = timers.get(slot);
		if (timer) clearInterval(timer);
		timers.delete(slot);
		slot.elem?.classList.remove("art-cycling");
	}

	// Initial picks (no animation), plus preloading so swaps never blink.
	slots.forEach(slot => {
		if (!slot.elem) return;
		if (slot.pool.length) {
			const initial = slot.pool[randomInt(slot.pool.length)];
			slot.elem.src = initial;
			slot.bag = shufflePool(slot.pool.filter(src => src !== initial));
		}
		slot.pool.forEach(src => { const preload = new Image(); preload.src = src; });
	});

	const classic = document.getElementById("mode-classic");
	const draft = document.getElementById("mode-draft");
	classic?.addEventListener("mouseenter", () => { startShuffle(slots[0]); startShuffle(slots[1]); startShuffle(slots[2]); });
	classic?.addEventListener("mouseleave", () => { stopShuffle(slots[0]); stopShuffle(slots[1]); stopShuffle(slots[2]); });
	draft?.addEventListener("mouseenter", () => { startShuffle(slots[3]); startShuffle(slots[4]); startShuffle(slots[5]); });
	draft?.addEventListener("mouseleave", () => { stopShuffle(slots[3]); stopShuffle(slots[4]); stopShuffle(slots[5]); });

	return { startShuffle, stopShuffle, slots };
})();

function fitBoardToViewport() {
	const boardH = window.innerWidth * 1080 / 1920;
	const scale = boardH > window.innerHeight ? (window.innerHeight / boardH) : 1;
	const mainEl = document.querySelector("main");
	const deckEl = document.getElementById("deck-customization");
	const carouselEl = document.getElementById("carousel");
	[mainEl, deckEl, carouselEl].forEach(el => {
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
	const controls = ["toggle-notifications", "toggle-music", "toggle-sfx"]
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
- alignRowScores() â€” pixel-perfect centering of row-score circles.
 *
- board.jpg (1920Ă—1080) has 6 circles at these Y-centers:
-   op-siege:  75px
-   op-ranged: 206px
-   op-close:  345px
-   me-close:  493px  (first row of me-field)
-   me-ranged: 626px
-   me-siege:  764px
- All circles are 54px tall â†’ radius 27px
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

	// Score circles are measured in the 1920Ă—1080 board image.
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
		const scoreTop = (circleCenterY - rowTop - circleH / 2) / scaleY - 1.5 / scaleY;
		const scoreLeft = (
			mainRect.left + (circleCenterX / 1920) * mainRect.width - rowRect.left - circleW / 2
		) / scaleX - 1.5 / scaleX;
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
		const scoreTop = (circleCenterY - rowTop - circleH / 2) / scaleY - 1.5 / scaleY;
		const scoreLeft = (
			mainRect.left + (circleCenterX / 1920) * mainRect.width - rowRect.left - circleW / 2
		) / scaleX - 1.5 / scaleX;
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
	const startScreen = document.getElementById("start-screen");
	if (!canvas || !startScreen) return;
	const ctx = canvas.getContext("2d");
	const embers = [];
	const touchDevice = navigator.maxTouchPoints > 0
		|| window.matchMedia("(hover: none), (pointer: coarse)").matches;
	const COUNT = touchDevice ? 24 : 65;
	const frameInterval = touchDevice ? 1000 / 30 : 0;
	let frameRequest = null;
	let lastFrame = 0;
	let backgroundGradient;

	function resize() {
		canvas.width = window.innerWidth;
		canvas.height = window.innerHeight;
		const w = canvas.width, h = canvas.height;
		backgroundGradient = ctx.createRadialGradient(w * 0.5, h * 0.45, h * 0.05, w * 0.5, h * 0.5, w * 0.7);
		backgroundGradient.addColorStop(0, "rgba(38, 28, 16, 0.42)");
		backgroundGradient.addColorStop(0.5, "rgba(18, 14, 10, 0.25)");
		backgroundGradient.addColorStop(1, "rgba(3, 3, 3, 0.95)");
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
			phase: Math.random() * Math.PI * 2
		});
	}

	// Every roughly a minute, eight random card arts fly upward at random speeds.
	const cardPool = [...new Set(StartMenuArt.slots.flatMap(s => s.pool))]
		.filter(Boolean)
		.map(src => { const image = new Image(); image.src = src; return image; });
	const flyingCards = [];
	let nextCardBurst = performance.now() + 45000 + Math.random() * 30000;

	function spawnCardBurst(w, h) {
		for (let i = 0; i < 8 && cardPool.length; i++) {
			const image = cardPool[randomInt(cardPool.length)];
			const width = 46 + Math.random() * 34;
			flyingCards.push({
				image,
				w: width,
				h: width * 1.45,
				x: Math.random() * w,
				y: h + width + Math.random() * h * 0.35,
				vy: -(1.7 + Math.random() * 2.4),
				vx: (Math.random() - 0.5) * 0.65,
				rotation: (Math.random() - 0.5) * 0.5,
				spin: (Math.random() - 0.5) * 0.004,
				alpha: 0.18 + Math.random() * 0.22
			});
		}
	}

	function isAnimationVisible() {
		return !document.hidden && !startScreen.classList.contains("hide");
	}

	function scheduleFrame() {
		if (!isAnimationVisible() || frameRequest !== null) return;
		frameRequest = requestAnimationFrame(tick);
	}

	function stopAnimation() {
		if (frameRequest !== null) cancelAnimationFrame(frameRequest);
		frameRequest = null;
	}

	function tick(t) {
		frameRequest = null;
		if (!isAnimationVisible()) return;
		if (frameInterval && t - lastFrame < frameInterval) {
			scheduleFrame();
			return;
		}
		lastFrame = t;
		const w = canvas.width, h = canvas.height;
		ctx.clearRect(0, 0, w, h);
		ctx.fillStyle = backgroundGradient;
		ctx.fillRect(0, 0, w, h);

		ctx.shadowBlur = touchDevice ? 0 : 10;
		ctx.shadowColor = "rgba(255, 165, 45, 0.85)";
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
			ctx.fillStyle = `rgba(255, 190, 75, ${a})`;
			ctx.fill();
		}
		ctx.shadowBlur = 0;

		// Rare card flyover: 8 random cards, random position and speed.
		if (t >= nextCardBurst) {
			spawnCardBurst(w, h);
			nextCardBurst = t + 60000 + Math.random() * 30000;
		}
		for (let i = flyingCards.length - 1; i >= 0; i--) {
			const card = flyingCards[i];
			card.y += card.vy;
			card.x += card.vx;
			card.rotation += card.spin;
			if (card.y < -card.h) { flyingCards.splice(i, 1); continue; }
			if (!card.image.complete || !card.image.naturalWidth) continue;
			ctx.save();
			ctx.globalAlpha = card.alpha;
			ctx.translate(card.x, card.y);
			ctx.rotate(card.rotation);
			ctx.shadowBlur = 12;
			ctx.shadowColor = "rgba(255, 190, 75, 0.35)";
			ctx.drawImage(card.image, -card.w / 2, -card.h / 2, card.w, card.h);
			ctx.restore();
		}
		scheduleFrame();
	}

	const startScreenObserver = new MutationObserver(() => {
		if (isAnimationVisible()) scheduleFrame();
		else stopAnimation();
	});
	startScreenObserver.observe(startScreen, { attributes: true, attributeFilter: ["class"] });
	document.addEventListener("visibilitychange", () => {
		if (isAnimationVisible()) scheduleFrame();
		else stopAnimation();
	});
	scheduleFrame();
}
initStartBgAnimation();

document.addEventListener('click', () => userInteracted = true, { once: true });
