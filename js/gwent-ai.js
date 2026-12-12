"use strict"

class Enum {constructor(val){this.val = val;} toString(){return this.val;}};

const DURATION_CARD_PLACEMENT = 1000;

const DUR_FADE_STEP = 10;

// Bumped whenever local artwork/CSS/JS changes so Brave cannot serve stale files.
const GC_ASSET_VERSION = "20261213-swap5";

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
		else if (c.isSpecial() && c.abilities.includes("scorch"))
			await this.scorch(c, max, data);
		else if (c.isSpecial() && c.abilities.includes("cyber_scorch")) {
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

	// Shared Take Control / Mind Trick behavior for Night City and Star Wars.
	async playDecoyStyleSpecial(card, faction) {
		const ownRows = this.player === player_me ? board.row.slice(3) : board.row.slice(0, 3);
		const candidates = ownRows.flatMap(row => row.cards
			.filter(unit => unit.isUnit() && !unit.hero &&
				(unit.isResurrectableUnit ? unit.isResurrectableUnit() : !unit.isDecoy())));
		if (!candidates.length) {
			await board.toGrave(card, this.player.hand);
			this.player.endTurn();
			return;
		}
		// Prefer recovering a Spy, then a Medic, then a high-value ordinary unit.
		const target = candidates.find(unit => unit.abilities.includes("spy")) ||
			candidates.find(unit => unit.abilities.includes("medic")) ||
			candidates.reduce((best, unit) => !best || unit.power > best.power ? unit : best, null);
		const row = ownRows.find(item => item.cards.includes(target));
		if (!row) {
			await board.toGrave(card, this.player.hand);
			this.player.endTurn();
			return;
		}
		target.holder = this.player;
		target.owner = this.player;
		target.fromMedic = false;
		await board.moveTo(target, this.player.hand, row);
		// Leave the special itself in the row as a 0-power marker (like a
		// Witcher Decoy) instead of sending it to the graveyard right away.
		const placed = card.placed;
		card.placed = [];
		try {
			await board.moveTo(card, row, this.player.hand);
		} finally {
			card.placed = placed;
		}
		this.player.endTurn();
	}

	// Night City globals have no row of their own. Pick a sensible row on the
	// AI side instead of sending them to board.getRow("", ...) which is invalid.
	async ncSpecial(card){
		if (card.abilities.includes("nc_take_control")) {
			await this.playDecoyStyleSpecial(card, "nightcity");
			return;
		}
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
		if (card.abilities.includes("sw_mind_trick")) {
			await this.playDecoyStyleSpecial(card, "starwars");
			return;
		}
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
