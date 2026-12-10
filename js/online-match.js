// js/online-match.js
// Host-authoritative Classic 1v1 synchronisation.
//
// The host runs the real engine. After every committed transition it publishes
// a full snapshot (public board + private hands) over the existing PeerJS
// DataChannel. The guest never simulates the game: it rebuilds the board from
// the snapshot and sends its moves back as intents. That keeps both browsers
// identical without needing a deterministic random generator.
(function () {
    "use strict";

    const PROTOCOL_VERSION = 1;
    let localCounter = 0;

    function online() { return window.GwentOnline; }
    function role() {
        const room = online() && online().getRoom();
        const state = online() && online()._role;
        return state || (room && room.hostUserId === room.userId ? "host" : "guest");
    }

    function userIdOf(player, seats) {
        if (!player) return null;
        if (player === player_me) return seats.me;
        if (player === player_op) return seats.op;
        return null;
    }

    function serializeCard(card, seats) {
        if (!card) return null;
        return {
            name: card.name,
            faction: card.faction,
            basePower: card.basePower,
            damage: card.damage,
            dynamicBonus: card.dynamicBonus,
            power: card.power,
            ownerUserId: userIdOf(card.owner, seats),
            holderUserId: userIdOf(card.holder, seats)
        };
    }

    function serializeMatch() {
        if (!game || !game.onlineMatchContext) throw new Error("No online match is running.");
        const seats = game.onlineMatchContext.seatUsers;
        const hostId = seats.me;
        const guestId = seats.op;
        const me = player_me;
        const op = player_op;

        const rows = board.row.map((row, index) => ({
            sideUserId: index < 3 ? guestId : hostId,
            effects: {
                weather: Boolean(row.effects && row.effects.weather),
                halfWeather: Boolean(row.effects && row.effects.halfWeather),
                bond: row.effects && row.effects.bond ? Object.assign({}, row.effects.bond) : {},
                morale: row.effects && Number.isFinite(row.effects.morale) ? row.effects.morale : 0,
                horn: row.effects && Number.isFinite(row.effects.horn) ? row.effects.horn : 0,
                mardroeme: row.effects && Number.isFinite(row.effects.mardroeme) ? row.effects.mardroeme : 0
            },
            cards: (row.cards || []).map(card => serializeCard(card, seats)),
            special: row.special ? serializeCard(row.special, seats) : null
        }));

        const publicPlayer = (player, userId) => ({
            userId: userId,
            faction: player.deck.faction,
            leader: player.leader.name,
            health: player.health,
            total: player.total,
            passed: player.passed,
            leaderAvailable: player.leaderAvailable,
            handCount: player.hand.cards.length,
            deckCount: player.deck.cards.length,
            graveyard: player.grave.cards.map(card => serializeCard(card, seats))
        });

        const privateSeat = player => ({
            hand: player.hand.cards.map(card => card.name),
            deckOrder: player.deck.cards.map(card => card.name)
        });

        const state = {
            mode: "classic",
            seatUsers: { me: hostId, op: guestId },
            players: [publicPlayer(me, hostId), publicPlayer(op, guestId)],
            rows: rows,
            weather: (weather.cards || []).map(card => serializeCard(card, seats)),
            round: game.roundCount,
            firstPlayerUserId: userIdOf(game.firstPlayer, seats),
            currentTurnUserId: userIdOf(game.currPlayer, seats),
            redraw: null
        };

        const controller = op.controller;
        if (controller && typeof GwentRemoteController !== "undefined" &&
            controller instanceof GwentRemoteController && controller.redrawWaiter) {
            state.redraw = {
                userId: controller.userId,
                limit: controller.redrawWaiter.limit
            };
        }

        const privateState = {
            seats: {
                [hostId]: privateSeat(me),
                [guestId]: privateSeat(op)
            },
            roundHistory: (game.roundHistory || []).map(round => ({
                winnerUserId: userIdOf(round.winner, seats),
                scoreMe: round.score_me,
                scoreOp: round.score_op
            }))
        };

        return { state: state, privateState: privateState };
    }

    // The guest sees itself at the bottom of the board. Restoring a mirrored
    // snapshot makes player_me the guest, so the normal hand/row UI belongs to
    // the local player and the opponent is hidden behind card backs.
    function mirrorSnapshot(snapshot) {
        const state = snapshot.state;
        const seats = state.seatUsers;
        const hostId = seats.me;
        const guestId = seats.op;
        
        // Deep clone and swap ownership for guest perspective
        const cloneAndSwapOwnership = (obj) => {
            if (!obj || typeof obj !== 'object') return obj;
            if (Array.isArray(obj)) return obj.map(cloneAndSwapOwnership);
            const cloned = {};
            for (const [key, value] of Object.entries(obj)) {
                if (key === 'ownerUserId' || key === 'holderUserId') {
                    if (value === hostId) cloned[key] = guestId;
                    else if (value === guestId) cloned[key] = hostId;
                    else cloned[key] = value;
                } else if (key === 'sideUserId') {
                    if (value === hostId) cloned[key] = guestId;
                    else if (value === guestId) cloned[key] = hostId;
                    else cloned[key] = value;
                } else {
                    cloned[key] = cloneAndSwapOwnership(value);
                }
            }
            return cloned;
        };
        
        const mirroredState = cloneAndSwapOwnership(state);
        mirroredState.seatUsers = { me: guestId, op: hostId };
        mirroredState.players = state.players.slice().reverse();
        // Rows are already swapped by cloneAndSwapOwnership via sideUserId
        // But we need to physically reorder them for the guest view (my rows at bottom)
        const rows = mirroredState.rows;
        mirroredState.rows = rows.slice(3, 6).concat(rows.slice(0, 3));
        
        return {
            state: mirroredState,
            privateState: snapshot.privateState
        };
    }

    function serializeMirrored() {
        // mirrorSnapshot expects host-perspective rows; serializeMatch always
        // returns host-perspective, so mirroring on the wire is symmetric.
        return mirrorSnapshot(serializeMatch());
    }

    function sendRaw(message) {
        if (online() && typeof online()._send === "function") return online()._send(message);
        return false;
    }

    function pushSnapshot() {
        if (role() !== "host") return;
        const snapshot = serializeMatch();
        snapshotSeq += 1;
        sendRaw({
            t: "snapshot",
            seq: snapshotSeq,
            state: snapshot.state,
            privateState: snapshot.privateState
        });
    }

    let snapshotSeq = 0;
    let lastAppliedSeq = -1;
    let applyChain = Promise.resolve();

    function guestApply(snapshot) {
        if (role() !== "guest") return;
        if (Number.isInteger(snapshot.seq)) {
            if (snapshot.seq === 1) lastRedrawKey = "";
            if (snapshot.seq <= lastAppliedSeq) return;
            lastAppliedSeq = snapshot.seq;
        }
        const mirrored = mirrorSnapshot(snapshot);
        applyChain = applyChain.then(() => applySnapshot(mirrored))
            .catch(error => online().reportError(error));
    }

    function applySnapshot(mirrored) {
        return Promise.resolve(window.GwentRestoreOnlineMatch({
            room: online().getRoom(),
            sync: online().getMatchSync(),
            state: mirrored.state,
            privateState: mirrored.privateState,
            selections: online()._selections ? online()._selections() : []
        })).then(() => {
            const localTurn = game.currPlayer === player_me;
            ui.enablePlayer(localTurn);
            const pass = document.getElementById("pass-button");
            if (pass) pass.classList.toggle("noclick", !localTurn);
            maybeGuestRedraw(mirrored.state);
        });
    }

    let lastRedrawKey = "";
    let guestRedrawPromise = null;

    function startGuestRedraw(limit, key) {
        if (guestRedrawPromise) return guestRedrawPromise;
        if (key && key === lastRedrawKey) return Promise.resolve({ cards: [] });
        if (key) lastRedrawKey = key;
        const safeLimit = Number.isInteger(limit) ? limit : 2;
        const swapped = [];
        guestRedrawPromise = new Promise(resolve => {
            if (typeof player_me === "undefined" || !player_me || !player_me.hand) {
                guestRedrawPromise = null;
                resolve({ cards: [] });
                return;
            }
            const timer = setTimeout(() => {
                if (guestRedrawPromise) {
                    guestRedrawPromise = null;
                    online().reportError(new Error("Redraw timed out"));
                    resolve({ cards: [] });
                }
            }, 60000);
            ui.chooseRedrawCards(player_me.hand.cards, safeLimit, card => {
                const before = new Set(player_me.hand.cards);
                swapped.push(card.name);
                player_me.deck.swap(player_me.hand, card);
                return player_me.hand.cards.find(item => !before.has(item)) || card;
            }).then(() => {
                clearTimeout(timer);
                guestRedrawPromise = null;
                sendRaw({ t: "intent", intent: { kind: "redraw", cards: swapped } });
                resolve({ cards: swapped });
            }).catch(error => {
                clearTimeout(timer);
                guestRedrawPromise = null;
                online().reportError(error);
                resolve({ cards: [] });
            });
        });
        return guestRedrawPromise;
    }

    // Guest-side simultaneous redraw handler (waits for snapshot restore if still running)
    function handleGuestRedrawStart(myLimit, theirLimit) {
        applyChain = applyChain.then(() => {
            const key = (typeof game !== "undefined" ? game.roundCount : 0) + ":" + myLimit + ":2";
            return startGuestRedraw(myLimit, key);
        });
        return applyChain;
    }

    function maybeGuestRedraw(state) {
        if (!state.redraw || !state.redraw.userId) return;
        if (state.redraw.userId !== online().getRoom().userId) return;
        const key = state.round + ":" + state.redraw.limit + ":" + state.players.length;
        startGuestRedraw(state.redraw.limit, key);
    }

    class GwentRemoteController {
        constructor(player, userId, gameInstance) {
            this.player = player;
            this.userId = userId;
            this.game = gameInstance || (typeof game !== "undefined" ? game : null);
            this.pending = null;
            this.redrawWaiter = null;
            this.scoiataelWaiter = null;
        }

        reset() {
            if (this.pending) this.pending.reject(new Error("The remote match was reset."));
            this.pending = null;
            this.redrawWaiter = null;
            this.scoiataelWaiter = null;
        }

        cancel() { this.reset(); }

        requestRedraw(cards, limit) {
            // For simultaneous redraw: host calls this, then sends redraw_start to guest
            // This returns a promise that resolves when guest sends their redraw intent
            return new Promise(resolve => {
                this.redrawWaiter = { resolve: resolve, limit: limit, cards: (cards || []).map(card => card.name) };
            });
        }

        handleRedrawIntent(intent) {
            if (this.redrawWaiter && intent && intent.kind === "redraw") {
                const waiter = this.redrawWaiter;
                this.redrawWaiter = null;
                waiter.resolve({ cards: Array.isArray(intent.cards) ? intent.cards : [] });
                return true;
            }
            return false;
        }

        requestScoiataelChoice() {
            if (role() === "host" && sendRaw) {
                sendRaw({ t: "scoiatael_prompt" });
            }
            return new Promise(resolve => {
                this.scoiataelWaiter = { resolve: resolve };
            });
        }

        async startTurn(player) {
            if (role() !== "host") return;
            // Publish the board before waiting so the guest sees its hand and
            // the current row totals while deciding on a move.
            pushSnapshot();
            const intent = await this.waitForIntent();
            if (!intent) return;
            try {
                await this.applyIntent(player, intent);
            } finally {
                pushSnapshot();
            }
        }

        waitForIntent() {
            if (this.pending) this.pending.reject(new Error("The remote action was replaced."));
            return new Promise(resolve => {
                this.pending = { resolve: resolve };
                window.__gwentRemoteWake = intent => {
                    const pending = this.pending;
                    this.pending = null;
                    if (pending) pending.resolve(intent);
                };
            });
        }

        async applyIntent(player, intent) {
            switch (intent.kind) {
                case "pass":
                    await player.passRound(this.game.runId);
                    break;
                case "leader":
                    await player.activateLeader(this.game.runId);
                    break;
                case "play": {
                    const card = player.hand.cards.find(item => item.name === intent.cardName);
                    if (!card) throw new Error("The remote card is not in the hand: " + intent.cardName + ".");
                    if (card.abilities && card.abilities.includes("scorch")) {
                        await player.playScorch(card);
                    } else if (card.abilities && card.abilities.includes("cyber_scorch") && typeof cyberScorch === "function") {
                        await player.playCardAction(card, async () => {
                            await cyberScorch(card);
                            await board.toGrave(card, player.hand);
                        });
                    } else if (intent.row === "weather") {
                        await player.playCardToRow(card, weather);
                    } else if (intent.row && typeof player.playCardToRow === "function") {
                        await player.playCardToRow(card, intent.row);
                    } else {
                        await player.playCard(card);
                    }
                    break;
                }
                case "decoy": {
                    const pCard = player.hand.cards.find(item => item.name === intent.cardName);
                    if (!pCard) throw new Error("The remote card is not in the hand: " + intent.cardName + ".");
                    const sideRows = typeof ncSideRows === "function" ? ncSideRows(player) : board.row.slice(0, 3);
                    const targetRow = sideRows.find(r => (!intent.row || r.type === intent.row) && r.cards.some(c => c.name === intent.targetName));
                    const targetCard = targetRow && targetRow.cards.find(c => c.name === intent.targetName);
                    if (!targetRow || !targetCard) throw new Error("The remote target card is not on the board: " + intent.targetName + ".");
                    const isDecoy = pCard.isDecoy();
                    await player.playCardAction(pCard, async () => {
                        targetCard.holder = player;
                        targetCard.owner = player;
                        await board.moveTo(targetCard, player.hand, targetRow);
                        if (isDecoy) {
                            await board.moveTo(pCard, targetRow, player.hand);
                        } else {
                            const tokenIndex = pCard.abilities.includes("sw_mind_trick") && typeof swIndices !== "undefined"
                                ? swIndices.token : ncIndices.token;
                            const token = new Card(card_dict[tokenIndex], player);
                            await board.moveTo(token, targetRow);
                            await board.toGrave(pCard, player.hand);
                        }
                    });
                    break;
                }
                default:
                    throw new Error("Unknown remote action.");
            }
        }

        handleIntent(intent) {
            if (this.redrawWaiter && intent && intent.kind === "redraw") {
                const waiter = this.redrawWaiter;
                this.redrawWaiter = null;
                waiter.resolve({ cards: Array.isArray(intent.cards) ? intent.cards : [] });
                return true;
            }
            if (this.scoiataelWaiter && intent && intent.kind === "scoiatael_choice") {
                const waiter = this.scoiataelWaiter;
                this.scoiataelWaiter = null;
                waiter.resolve(intent.choice === "me" ? this.player : this.player.opponent());
                return true;
            }
            if (this.pending && window.__gwentRemoteWake) {
                window.__gwentRemoteWake(intent);
                return true;
            }
            return false;
        }
    }

    // ---- Engine-facing API -----------------------------------------------------
    const sync = {
        isHost() { return role() === "host"; },
        isGuestInput() {
            return role() === "guest" && game && game.onlineMatchStarted;
        },
        startCurrentEngineMatch(context, firstTurnUserId) {
            if (role() !== "host") return Promise.resolve();
            pushSnapshot();
            return Promise.resolve();
        },
        commitCurrentEngineTransition(context, actionId) {
            if (role() !== "host") return Promise.resolve();
            pushSnapshot();
            return Promise.resolve();
        },
        attachRemoteController(userId, controller, context) {
            // The host already owns the controller. On the guest the restored
            // player_op is the host and needs no local turn loop.
        },
        rejectAction(error) { return Promise.resolve(); },
        handleMessage(message) {
            if (!message) return false;
            if (message.t === "snapshot" && role() === "guest" && message.state) {
                guestApply({ state: message.state, privateState: message.privateState, seq: message.seq });
                return true;
            }
            if (message.t === "intent" && role() === "host") {
                const controller = player_op && player_op.controller;
                if (controller && typeof controller.handleIntent === "function")
                    controller.handleIntent(message.intent);
                return true;
            }
            if (message.t === "redraw_start" && role() === "guest") {
                handleGuestRedrawStart(message.myLimit, message.theirLimit);
                return true;
            }
            return false;
        },
        sendIntent(intent) {
            sendRaw({ t: "intent", intent: intent });
        },
        sendRedrawStart(myLimit, theirLimit) {
            sendRaw({ t: "redraw_start", myLimit: myLimit, theirLimit: theirLimit });
        },
        pushSnapshot: pushSnapshot
    };

    function install() {
        const api = online();
        if (!api) return;
        const live = api.getMatchSync();
        Object.keys(sync).forEach(key => { live[key] = sync[key]; });
        api.beginLocalEngineAction = function (type, payload) {
            // Host actions run in the local authoritative engine; the id is only
            // used to tag the transition that follows.
            localCounter += 1;
            return Promise.resolve("local-" + localCounter);
        };
        api.isGuestInput = sync.isGuestInput;
        api.sendIntent = sync.sendIntent;
        api.handleOnlineMessage = sync.handleMessage;
        api.startCurrentEngineMatch = sync.startCurrentEngineMatch;
        api.commitCurrentEngineTransition = sync.commitCurrentEngineTransition;
        api.pushSnapshotNow = sync.pushSnapshot;
        window.GwentRemoteController = GwentRemoteController;
        window.GwentOnlineMatch = sync;
    }

    if (window.GwentOnline) install();
    else document.addEventListener("DOMContentLoaded", install);
})();
