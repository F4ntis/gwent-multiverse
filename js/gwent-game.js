class GameStateEnum extends Enum {};
const GameState = Object.freeze({
	CUSTOMIZE: new GameStateEnum(0),
	PLAYING: new GameStateEnum(10),
	END_SCREEN: new GameStateEnum(100)
});

class Game {
	constructor() {
		this.endScreen = document.getElementById("end-screen");
		this.customize_elem = document.getElementById("end-customize");
		this.rematch_elem = document.getElementById("end-rematch");
		this.newGame_elem = document.getElementById("end-new-game");
		this.mainMenu_elem = document.getElementById("end-main-menu");
		this.mainMenu_elem.addEventListener("click", () => this.onlineMatchContext ? this.leaveOnlineMatch() : this.returnToStartMenu(), false);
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
			this.pokerMode = SafeStorage.get("gm_mode") === "poker";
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
		document.body?.classList.remove("online-guest-board");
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
		const nextTurn = this.currPlayer === player_me
			? "me"
			: this.currPlayer === player_op ? "op" : "pending";
		const changed = Boolean(status.dataset.turn && status.dataset.turn !== nextTurn && nextTurn !== "pending");
		const round = document.getElementById("turn-round");
		const current = document.getElementById("turn-current-player");
		if (round) round.textContent = "ROUND " + String(this.roundCount || 1);
		if (current) {
			current.textContent = nextTurn === "me"
				? "YOUR TURN"
				: nextTurn === "op" ? "OPPONENT'S TURN" : "WAITING";
		}
		status.dataset.turn = nextTurn;
		if (changed && this.state === GameState.PLAYING) {
			status.classList.remove("turn-changed");
			void status.offsetWidth;
			status.classList.add("turn-changed");
			window.setTimeout(() => status.classList.remove("turn-changed"), 650);
		}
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
			if (l1) initLeader(p1, l1);
			if (l2) initLeader(p2, l2);
		}
		if (p1.deck.faction === p2.deck.faction && p1.deck.faction === "scoiatael")
			return;
		initFaction(p1);
		initFaction(p2);
		
		function initLeader(player, leader){
			if (!leader) return;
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
		this.updateTurnStatus();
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
		// Poker deals 15 cards so both players can fill all three 5-card rows in
		// the single showdown. Classic keeps the original 10-card opening hand.
		const drawCount = this.pokerMode ? 15 : 10;
		await Promise.all([...Array(drawCount).keys()].map( async () => {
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
			const opponentLimit = this.pokerMode ? 4 : op.deck.faction === "afterlife" ? 3 : 2;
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
		if (window.GwentOnlineMatch) window.GwentOnlineMatch.pushSnapshot();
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
		if (this.onlineMatchContext) {
			// Online mode: simultaneous redraw for both players
			const playerLimit = this.pokerMode ? 4 : me.deck.faction === "afterlife" ? 3 : 2;
			const opponentLimit = this.pokerMode ? 4 : op.deck.faction === "afterlife" ? 3 : 2;
			
			// Notify guest to start redraw simultaneously (pass guest's limit first as myLimit)
			if (window.GwentOnlineMatch && typeof window.GwentOnlineMatch.sendRedrawStart === "function") {
				window.GwentOnlineMatch.sendRedrawStart(opponentLimit, playerLimit);
			}
			
			// Wait for both redraws to complete with timeout
			const myRedrawPromise = ui.chooseRedrawCards(me.hand.cards, playerLimit, card => {
				if (!this.isCurrentRun(runId)) return null;
				const before = new Set(me.hand.cards);
				AudioManager.playSFX('redraw');
				me.deck.swap(me.hand, card);
				return me.hand.cards.find(item => !before.has(item)) || card;
			});
			
			const theirRedrawPromise = remoteRedraw || Promise.resolve(null);
			
			// Add timeout to prevent hanging
			const timeoutPromise = new Promise(resolve => 
				setTimeout(() => resolve({ cards: [] }), 65000)
			);
			
			const [myResult, theirResult] = await Promise.all([
				Promise.race([myRedrawPromise, timeoutPromise]),
				Promise.race([theirRedrawPromise, timeoutPromise])
			]);
			
			if (!this.isCurrentRun(runId)) return;
			
			// Apply opponent's redraw if we have it
			if (theirResult && theirResult.cards) {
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
				for (const cardRef of theirResult.cards) {
					const card = op.hand.cards.find(item =>
						cardRef && typeof cardRef === "object" && cardRef.uid !== undefined
							? item.uid === cardRef.uid
							: item.name === (typeof cardRef === "string" ? cardRef : cardRef?.name)
					);
					if (card) {
						AudioManager.playSFX('redraw');
						op.deck.swap(op.hand, card);
					}
				}
			}
		} else {
			// Offline mode (vs AI)
			if (remoteRedraw) {
				const result = await remoteRedraw;
				if (!this.isCurrentRun(runId)) return;
				if (result) {
					for (const cardRef of result.cards) {
						const card = op.hand.cards.find(item =>
						cardRef && typeof cardRef === "object" && cardRef.uid !== undefined
							? item.uid === cardRef.uid
							: item.name === (typeof cardRef === "string" ? cardRef : cardRef?.name)
					);
						if (card) {
							AudioManager.playSFX('redraw');
							op.deck.swap(op.hand, card);
						}
					}
				}
			} else {
				const opponentLimit = this.pokerMode ? 4 : op.deck.faction === "afterlife" ? 3 : 2;
				for (let i=0; i<opponentLimit; i++) {
					if (typeof op.controller.redraw === "function") op.controller.redraw();
				}
			}
			const playerLimit = this.pokerMode ? 4 : me.deck.faction === "afterlife" ? 3 : 2;
			await ui.chooseRedrawCards(me.hand.cards, playerLimit, card => {
				if (!this.isCurrentRun(runId)) return null;
				const before = new Set(me.hand.cards);
				AudioManager.playSFX('redraw');
				me.deck.swap(me.hand, card);
				return me.hand.cards.find(item => !before.has(item)) || card;
			});
		}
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
				if (!this.onlineMatchStarted) {					const firstTurnUserId = this.currPlayer === player_me
						? this.onlineMatchContext.seatUsers.me
						: this.onlineMatchContext.seatUsers.op;
					await window.GwentOnline.startCurrentEngineMatch(
						this.onlineMatchContext,
						firstTurnUserId
					);
					this.onlineMatchStarted = true;
				} else if (this.activeOnlineActionId) {
					if (this.currPlayer === player_me) {
						await window.GwentOnline.commitCurrentEngineTransition(
							this.onlineMatchContext,
							this.activeOnlineActionId,
							"playing"
						);
					}
					// The remote controller publishes this state before releasing the
					// guest's input, so it is the barrier when the guest owns this turn.
					this.activeOnlineActionId = null;
				} else if (this.currPlayer === player_me && window.GwentOnlineMatch &&
					typeof window.GwentOnlineMatch.publishSnapshotAndWait === "function") {
					if (typeof window.GwentOnlineMatch.setGuestInputReady === "function")
						window.GwentOnlineMatch.setGuestInputReady(false);
					const synchronized = await window.GwentOnlineMatch.publishSnapshotAndWait();
					if (!synchronized)
						throw new Error("The opponent did not confirm the current turn state.");
				}
			} catch (error) {
				window.GwentOnline.reportError(error);
				ui.enablePlayer(false);
				return;
			}
			if (!this.isCurrentRun(runId)) return;
		}
		ui.enablePlayer(this.currPlayer === player_me);
		// Snapshot publication happens before input is enabled: local host turns
		// wait above, while remote guest turns wait in GwentRemoteController.
		this.currPlayer.startTurn(runId);
	}

	// Ends the current turn and may end round. Disables client interraction in client's turn.
	async endTurn(runId = this.runId) {
		// A stale action from a replaced game must never drive this one.
		if (!this.isCurrentRun(runId) || !this.currPlayer) return;
		// Publish the board (played card / pass / moved cards) right away so the
		// guest does not wait for the turn notifications before seeing the move.
		if (this.onlineMatchContext && window.GwentOnlineMatch)
			window.GwentOnlineMatch.pushSnapshotImmediate();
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
					// Online: do not hold the turn handover behind the banner; the other
					// player would otherwise wait for it before being able to act.
					const turnBanner = ui.notification(this.currPlayer.tag + "-turn", this.currPlayer === player_me ? 1200 : 700);
					if (!this.onlineMatchContext) await turnBanner;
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
			// The round winner leads the next round. On a draw, alternate
			// from the player who opened the round that just ended.
			this.currPlayer = dif > 0 ? player_me : dif < 0 ? player_op : this.firstPlayer.opponent();
			this.startRound(runId);
		}
	}
	
	// Sets up and displays the end-game screen
	async endGame() {
		if (this.onlineMatchContext && window.GwentOnlineMatch) {
			window.GwentOnlineMatch.pushSnapshot();
		}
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
		// Online matches cannot be rematched or customized locally: every
		// end-screen action leaves the match instead.
		if (this.onlineMatchContext) {
			if (this.customize_elem)
				this.customize_elem.textContent = "Main Menu";
			if (this.rematch_elem)
				this.rematch_elem.classList.add("hide");
			if (this.newGame_elem)
				this.newGame_elem.textContent = "Leave Match";
		} else {
			if (this.rematch_elem)
				this.rematch_elem.classList.remove("hide");
			// Poker mode has no deck builder, so make the end-screen actions match.
			if (this.customize_elem)
				this.customize_elem.textContent = this.pokerMode ? "Main Menu" : "Customize";
			if (this.newGame_elem)
				this.newGame_elem.textContent = "New Game";
		}
		// Customize already leads to the main menu online / in poker, so the
		// dedicated Main Menu button is only needed in the other modes.
		if (this.mainMenu_elem)
			this.mainMenu_elem.classList.toggle("hide", !!(this.onlineMatchContext || (this.pokerMode && !this.isDraftMode)));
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

		// Poker is a single showdown, so the history table shows one column
		// instead of two empty extra rounds.
		if (this.pokerMode) {
			rows[0].children[1].textContent = "Showdown";
			for (const tr of rows) {
				for (let c=2; c<4; ++c) if (tr.children[c]) tr.children[c].style.display = "none";
			}
		} else {
			rows[0].children[1].textContent = "Round 1";
			for (const tr of rows) {
				for (let c=2; c<4; ++c) if (tr.children[c]) tr.children[c].style.display = "";
			}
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
		// The help button belongs to a live poker match, not the end screen.
		if (this.pokerMode && typeof window.hidePokerCheatSheet === "function") window.hidePokerCheatSheet();
		this.setState(GameState.END_SCREEN);
		if (this.onlineMatchContext && window.GwentOnlineMatch)
			window.GwentOnlineMatch.pushSnapshotImmediate();
	}

	exitGame()
	{
		AudioManager.playSFX('warning');
		if (this.onlineMatchContext) {
			ui.popup(
				"Resume", ()=>{},
				"Leave Match", ()=> this.leaveOnlineMatch(),
				"Leave online match?",
				"This will end the match for both players."
			);
			return;
		}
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

	// Ends an online match locally, closes the peer connection and returns to
	// the main menu instead of starting a local game.
	leaveOnlineMatch() {
		if (window.GwentOnlineMatch && typeof window.GwentOnlineMatch.reset === "function")
			window.GwentOnlineMatch.reset();
		if (window.GwentOnline && typeof window.GwentOnline.close === "function")
			window.GwentOnline.close();
		this.returnToStartMenu();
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
		if (this.onlineMatchContext) {
			this.leaveOnlineMatch();
			return;
		}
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
		if (this.onlineMatchContext) {
			this.leaveOnlineMatch();
			return;
		}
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
		if (this.onlineMatchContext) {
			this.leaveOnlineMatch();
			return;
		}
		this.reset();
		player_me.reset();
		player_op.reset();
		this.endScreen.classList.add("hide");
		// The end screen hides the poker help button; a rematch is a live match again.
		if (this.pokerMode && typeof window.mountPokerCheatSheet === "function") window.mountPokerCheatSheet();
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
		// ---- FIX 3a: stable uid for online card reuse ----
		// The guest cache (gwent-boot.js Fix 3c) keys Card objects by this uid
		// so it can reuse existing DOM elements across snapshots instead of
		// rebuilding the whole board every time.
		if (!Card._uidCounter) Card._uidCounter = 0;
		Card._uidCounter += 1;
		this.uid = Card._uidCounter;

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
		// Ability overlays are local engine effects. Mirror them explicitly so
		// the guest sees Medic, Muster, Bond and other triggered animations too.
		if (game && game.onlineMatchContext && window.GwentOnlineMatch &&
			typeof window.GwentOnlineMatch.sendCardEffect === "function") {
			window.GwentOnlineMatch.sendCardEffect(this, name, bFade, bExpand);
		}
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

	// All collections use the same battlefield-to-hand exchange flow.
	// Mind Trick and Take Control replace themselves with a token; classic
	// Decoy returns its own card to the selected row.
	isDecoySwap() {
		return this.isDecoy() ||
			this.abilities.includes("nc_take_control") ||
			this.abilities.includes("sw_mind_trick");
	}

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
