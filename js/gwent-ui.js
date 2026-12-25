// Handles notifications and client interration with menus
class UI {
	constructor() {
		this.carousels = [];
		this.notif_elem = document.getElementById("notification-bar");
		document.getElementById('exit-game').addEventListener('click', ()=>game.exitGame(), false);
		this.preview = document.getElementsByClassName("card-preview")[0];
		this.previewCard = null;
		this.previewBroadcasted = false;
		this.previewIsInspection = false;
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
			{ type: "local", src: "music/belleteyn_night.mp3", name: "Belleteyn Night — Songs of the Past" },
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
	

	// A guest whose main game surface is locked may still inspect public cards.
	// Inspection never unlocks the game controls or submits an intent.
	isReadOnlyGuestInspection() {
		const main = document.getElementsByTagName("main")[0];
		return Boolean(
			game && game.onlineMatchContext && main && main.classList.contains("noclick") &&
			window.GwentOnline && typeof window.GwentOnline.isGuestInput === "function" &&
			window.GwentOnline.isGuestInput()
		);
	}

	// In online matches, visible public cards remain inspectable even during the guest's turn.
	// The local hand and local leader keep their normal action flow.
	isOnlinePublicCardInspection(card) {
		if (!card || !game || !game.onlineMatchContext || !player_me || !player_me.hand ||
			!Array.isArray(player_me.hand.cards)) return false;
		if (card.row === "leader" && card.holder === player_me) return false;
		if (player_me.hand.cards.includes(card)) return false;
		if (player_op && player_op.hand && Array.isArray(player_op.hand.cards) &&
			player_op.hand.cards.includes(card)) return false;
		return true;
	}

	inspectCard(card) {
		if (!card || !this.preview || !card.elem) return;
		if (this.previewCard === card && !this.preview.classList.contains("hide")) return;

		// A read-only inspection is not an action-selection state. Switching
		// between public cards must not toggle selectable classes on every row.
		if (!this.previewIsInspection && this.previewCard) this.hidePreview();
		this.previewIsInspection = true;
		this.showPreviewVisuals(card, false);
		document.getElementById("click-background").classList.remove("noclick");
	}

	// Called when the player selects a selectable card
	async selectCard(card) {
		const isOwnHandCard = Boolean(player_me && player_me.hand &&
			Array.isArray(player_me.hand.cards) && player_me.hand.cards.includes(card));
		const isOwnLeaderCard = Boolean(card && card.row === "leader" && card.holder === player_me);
		// A battlefield/grave/weather card is public information, not a card
		// that can be replayed from the player's hand. Inspect it read-only
		// unless a real action card (e.g. Decoy) is already awaiting a target.
		if (this.isReadOnlyGuestInspection() ||
			(!isOwnHandCard && !isOwnLeaderCard &&
				(this.previewCard === null || this.previewIsInspection))) {
			this.inspectCard(card);
			return;
		}
		let pCard = this.previewCard;
		if (card === pCard)
			return;
		if (pCard === null || card.holder.hand.cards.includes(card)) {
			this.setSelectable(null, false);
			this.showPreview(card);
			return;
		}

		const isDecoy = pCard.isDecoy();
		if (!pCard.isDecoySwap || !pCard.isDecoySwap())
			return;

		// Read the row from the clicked unit itself. Never reuse a stale
		// lastRow, otherwise the replacement token lands in the wrong row.
		const targetRow = board.row.find(r => r.cards.includes(card));
		if (!targetRow)
			return;
		const player = pCard.holder || pCard.owner;
		const ownRows = player === player_me ? board.row.slice(3) : board.row.slice(0, 3);
		const onOwnSide = ownRows.includes(targetRow);
		const ordinary = typeof ncIsOrdinary === "function"
			? ncIsOrdinary(card)
			: card.isUnit() && !card.abilities.includes("spy") && !card.hero;
		const anyUnitSwap = isDecoy || pCard.abilities.includes("sw_mind_trick");
		const valid = card.isUnit() && onOwnSide &&
			(anyUnitSwap || ordinary || card.abilities.includes("spy"));
		if (!valid)
			return;

		this.hidePreview(card);
		this.enablePlayer(false);
		if (pCard.holder === player_me && window.GwentOnline && typeof window.GwentOnline.isGuestInput === "function" &&
			window.GwentOnline.isGuestInput()) {
			window.GwentOnline.sendIntent({
				kind: "decoy",
				cardName: pCard.name,
				cardUid: pCard.uid,
				targetName: card.name,
				targetUid: card.uid,
				row: targetRow.type
			});
			return;
		}
		// Decoy / Take Control / Mind Trick return the target to the hand of the player who
		// played the special, not to the target card's previous owner. This
		// matters when the target is an enemy Spy sitting on our side.
		card.holder = player;
		card.owner = player;
		card.fromMedic = false;
		await board.moveTo(card, player.hand, targetRow);
		// Both the Witcher Decoy and the Night City / Star Wars swaps keep their
		// own card on the board as a 0-power marker. It reaches the graveyard
		// only when the round is cleared. Suppress the entry ability so placing
		// the special does not ask for a target a second time.
		const placed = pCard.placed;
		pCard.placed = [];
		try {
			await board.moveTo(pCard, targetRow, pCard.holder.hand);
		} finally {
			pCard.placed = placed;
		}
		pCard.holder.endTurn();
	}
	
	// Called when the player selects a selectable CardContainer
	async selectRow(row){
		// Clicking an empty row while inspecting a public card must not turn
		// that inspected card into a move/play request.
		if (this.previewIsInspection) {
			this.hidePreview();
			return;
		}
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
		if (this.previewCard.isDecoySwap && this.previewCard.isDecoySwap())
			return;
		let card = this.previewCard;
		let holder = card.holder;
		this.hidePreview();
		this.enablePlayer(false);
		if (holder === player_me && window.GwentOnline && typeof window.GwentOnline.isGuestInput === "function" &&
			window.GwentOnline.isGuestInput()) {
			const rowName = row === weather ? "weather" : (row?.type || row?.elem?.dataset?.row);
			const rowSideUserId = row !== weather && window.GwentOnlineMatch &&
				typeof window.GwentOnlineMatch.getRowSideUserId === "function"
				? window.GwentOnlineMatch.getRowSideUserId(row) : null;
			window.GwentOnline.sendIntent(Object.assign(
				{ kind: "play", cardName: card.name, cardUid: card.uid },
				rowName ? { row: rowName } : {},
				rowSideUserId ? { rowSideUserId: rowSideUserId } : {}
			));
			return;
		}
		if (card.faction === "special" && card.abilities.includes("scorch")){
			this.hidePreview();
			await ability_dict["scorch"].activated(card);
		} else if (card.faction === "special" && card.abilities.includes("cyber_scorch")) {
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
		this.previewIsInspection = false;
		this.previewBroadcasted = false;
		// Online card selection is private. The other player only receives a
		// preview when the engine actually resolves/plays an ability card.
		const showOnlineCardDetails = Boolean(game && game.onlineMatchContext);
		if (allowClose && !showOnlineCardDetails && !cardNeedsPreview(card)) this.previewCard = card;
		else this.showPreviewVisuals(card, false);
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
	showPreviewVisuals(card, broadcast = true){
		this.previewCard = card;
		this.previewBroadcasted = Boolean(broadcast &&
			window.GwentOnlineMatch && typeof window.GwentOnlineMatch.sendCardPreview === "function" &&
			window.GwentOnlineMatch.sendCardPreview(card, false));
		this.preview.classList.toggle("online-card-preview", Boolean(game && game.onlineMatchContext));
		this.preview.classList.remove("hide");
		setCardArtwork(this.preview.getElementsByClassName("card-lg")[0], card);
		let desc_elem = this.preview.getElementsByClassName("card-description")[0];
		this.setDescription(card, desc_elem);
		if (this.preview.classList.contains("online-card-preview"))
			this.fitOnlineDescriptionText(desc_elem);
	}

	// Keep long ability text inside the compact online description frame.
	// The default font stays large; it is reduced only when this specific card overflows.
	fitOnlineDescriptionText(desc){
		if (!desc || !desc.children) return;
		const fitNode = (node, minRatio) => {
			if (!node || !(node.clientHeight > 0) || !node.style) return;
			const computedSize = Number.parseFloat(window.getComputedStyle(node).fontSize);
			if (!Number.isFinite(computedSize) || computedSize <= 0) return;
			const minSize = Math.max(12, computedSize * minRatio);
			let size = computedSize;
			node.style.fontSize = size + "px";
			let attempts = 0;
			while (node.scrollHeight > node.clientHeight + 1 && size > minSize && attempts < 48) {
				size = Math.max(minSize, size - 0.5);
				node.style.fontSize = size + "px";
				attempts++;
			}
		};
		fitNode(desc.children[1], 0.72);
		fitNode(desc.children[2], 0.56);
	}
	
	// Hides the card preview then disables and removes highlighting from card destinations
	hidePreview(){
		const wasInspection = this.previewIsInspection;
		this.previewIsInspection = false;
		if (this.previewBroadcasted && this.previewCard && window.GwentOnlineMatch &&
			typeof window.GwentOnlineMatch.sendCardPreview === "function") {
			window.GwentOnlineMatch.sendCardPreview(this.previewCard, true);
		}
		this.previewBroadcasted = false;
		document.getElementById("click-background").classList.add("noclick");
		player_me.hand.cards.forEach( c => c.elem.classList.remove("noclick") );
		document.getElementById('leader-me').classList.remove("noclick");
		document.getElementById('pass-button').classList.remove("noclick");
		
		this.preview.classList.add("hide");
		this.preview.classList.remove("online-card-preview");
		if (!wasInspection) this.setSelectable(null, false);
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
		if (window.GwentOnlineMatch && typeof window.GwentOnlineMatch.forwardNotification === "function")
			window.GwentOnlineMatch.forwardNotification(name, duration);
		if (!Settings.notifications.isEnabled())
			return;
		if (!duration)
			duration = 1200;
		const fadeSpeed = 100;
		duration = Math.max(200, Math.round(duration * 0.6) - 2*fadeSpeed);
		this.notif_elem.children[0].id = "notif-" + name;
		const kind = /^(win-round|lose-round|draw-round)$/.test(name)
			? "result"
			: /-(turn|pass)$/.test(name) ? "turn" : "announcement";
		this.notif_elem.dataset.kind = kind;
		this.notif_elem.classList.remove("notification-pop");
		void this.notif_elem.offsetWidth;
		this.notif_elem.classList.add("notification-pop");
		await fadeIn(this.notif_elem, fadeSpeed);
		await sleep(duration);
		await fadeOut(this.notif_elem, fadeSpeed);
		this.notif_elem.classList.remove("notification-pop");
		this.notif_elem.removeAttribute("data-kind");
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
		// Publish the hand size so CSS can lay out 15-card Poker hands without
		// overflowing the fixed 10-card classic grid.
		grid.dataset.cards = String(cards.length);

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
		const remoteChoice = typeof GwentRemoteController !== "undefined" &&
			player_op.controller instanceof GwentRemoteController && player_op.controller.activeAction;
		if (game.currPlayer === player_op || remoteChoice) {
			if (game.currPlayer === player_op && player_op.controller instanceof ControllerAI)
				for (let i=0; i<count; ++i){
					let cards = container.cards.reduce((a,c,i) => !predicate || predicate(c) ? a.concat([i]) : a, []);
					if (cards.length === 0)
						break;
					await action(container, cards[gameRandomInt(cards.length)]);
				}
			else if (remoteChoice)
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
		const remote = typeof GwentRemoteController !== "undefined"
			? [player_me, player_op].find(player => player && player.controller instanceof GwentRemoteController &&
				player.controller.activeAction)
			: null;
		if (remote)
			return remote.controller.chooseOption(yes, no, yesName, noName, title, description);
		let p = new Popup(yesName, yes, noName, no, title, description, alpha);
		await sleepUntil( () => !Popup.curr) 
	}
	
	// Enables or disables selection and highlighting of rows specific to the card
	setSelectable(card, enable){
		if(!enable) {
			for (let row of board.row){
				row.elem.classList.remove("row-selectable");
				row.elem.classList.remove("poker-row-target");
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
		
		if (card.faction === "special" &&
			(card.abilities.includes("scorch") || card.abilities.includes("cyber_scorch"))) {
			for (let r of board.row){
				r.elem.classList.add("row-selectable");
				r.elem_special.classList.add("row-selectable");
			}
			return;
		}
		if (card.abilities.includes("nc_take_control") || card.abilities.includes("sw_mind_trick")) {
			// Pick the unit directly — no row highlight and no carousel.
			for (let r of board.row) {
				r.elem.classList.remove("row-selectable", "noclick");
				r.elem_special.classList.remove("row-selectable");
				r.elem_special.classList.add("noclick");
			}
			const player = card.owner || card.holder;
			const sideRows = typeof ncSideRows === "function" ? ncSideRows(player) : [];
			const anyUnit = card.abilities.includes("sw_mind_trick");
			for (let r of board.row) {
				if (!sideRows.includes(r)) continue;
				for (let c of r.cards) {
					// Witcher Decoy may bounce any own unit; Mind Trick keeps the
					// same flexibility, Take Control stays limited to ordinary/spy.
					if (c !== card && (anyUnit ? c.isUnit() : (ncIsOrdinary(c) || c.abilities.includes("spy"))))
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
		if (((ncIsNC(card) && card.faction === "special") || ((typeof swIsSW === "function" && swIsSW(card)) && card.faction === "special")) &&
			!(card.isDecoySwap && card.isDecoySwap())) {
			// Night City / Star Wars specials are global: they may be dropped on any row.
			// Decoy / Hologram and Mind Trick are swap cards, not global specials.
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
		
		// Poker is an allocation puzzle: every unit may be placed in any of your
		// three rows, so you can build the best 5-card combos instead of being
		// locked to the card's printed row. All own rows stay clickable, but only
		// the hovered row lights up so the board is not washed in yellow.
		const pokerAnyRow = typeof game !== "undefined" && game && game.pokerMode &&
			card.isUnit() && !card.abilities.includes("spy");
		let currRows;
		if (pokerAnyRow) {
			currRows = (card.owner || card.holder) === player_me
				? board.row.slice(3, 6)
				: board.row.slice(0, 3);
		} else {
			currRows = card.row === "agile"
				? [board.getRow(card, "close", card.holder), board.getRow(card, "ranged", card.holder)]
				: [board.getRow(card, card.row, card.holder)];
		}
		for (let i=0; i<6; i++){
			let row = board.row[i];
			if (currRows.includes(row)) {
				if (pokerAnyRow) row.elem.classList.add("poker-row-target");
				else row.elem.classList.add("row-selectable");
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

// True for cards whose effect is worth showing enlarged (specials, weather,
// spies, medics, muster, scorch...). Plain units, heroes, agile, bond and
// morale units go straight to the board.
function cardNeedsPreview(card) {
	const plain = ["hero", "agile", "bond", "morale"];
	return typeof card.isUnit !== "function" || !card.isUnit() ||
		(card.abilities || []).some(a => !plain.includes(a));
}
