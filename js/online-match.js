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

    let localCounter = 0;
    let guestInputReady = false;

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

    // Row indices are local-view indices. Resolving the side through seat IDs
    // keeps the same target meaningful after the guest mirrors the board.
    function getRowSideUserId(row) {
        const index = board.row.indexOf(row);
        const seats = game && game.onlineMatchContext && game.onlineMatchContext.seatUsers;
        if (index < 0 || !seats) return null;
        return index < 3 ? seats.op : seats.me;
    }

    // Returns the three rows that belong to `player` on the host's board.
    // player_op (the guest) owns the top three rows [0..2]; player_me owns
    // the bottom three [3..5]. This is the authoritative mapping used both
    // when serialising and when validating the target row of a remote intent.
    function ownRowsOf(player) {
        return player === player_op ? board.row.slice(0, 3) : board.row.slice(3, 6);
    }

    function rowTypeOf(row) {
        if (!row) return null;
        return row.type || (row.elem && row.elem.dataset && row.elem.dataset.row) || null;
    }

    function serializeCard(card, seats) {
        if (!card) return null;
        return {
            // ---- FIX 3b: uid ----
            // Lets the guest reuse its existing Card objects between snapshots
            // instead of rebuilding them from scratch. See the guest-side cache
            // in gwent-boot.js (Fix 3c).
            uid: card.uid,
            name: card.name,
            faction: card.faction,
            filename: card.filename,
            artwork: card.artwork || "",
            row: card.row,
            collection: card.collection,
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
        const finished = typeof GameState !== "undefined" && game.state === GameState.END_SCREEN;

        const rows = board.row.map((row, index) => ({
            sideUserId: index < 3 ? guestId : hostId,
            rowType: rowTypeOf(row),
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
            // Keep the original name arrays for older clients and compatibility.
            hand: player.hand.cards.map(card => card.name),
            deckOrder: player.deck.cards.map(card => card.name),
            // Stable card IDs let newer guests reuse the same card elements and animate moves.
            handCards: player.hand.cards.map(card => serializeCard(card, seats)),
            deckCards: player.deck.cards.map(card => serializeCard(card, seats))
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
            canGuestAct: guestInputReady,
            finished: finished,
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
    //
    // Row mapping (host perspective -> guest perspective):
    //   Host board.row: [op_siege, op_ranged, op_close, me_close, me_ranged, me_siege]
    //   Guest needs   : [host_siege, host_ranged, host_close, guest_close, guest_ranged, guest_siege]
    // Reversing the whole array maps index i -> 5-i, which keeps each card on
    // the correct side AND in the correct row type (siege stays siege, close
    // stays close).
    function mirrorSnapshot(snapshot) {
        const state = snapshot.state;
        const seats = state.seatUsers;
        const hostId = seats.me;
        const guestId = seats.op;

        // userIds (ownerUserId, holderUserId, sideUserId, firstPlayerUserId,
        // currentTurnUserId) are global player identities and must NOT be
        // swapped; only seatUsers, players order, and rows order are mirrored
        // so the guest sits at the bottom (player_me, rows 3..5).
        const rows = Array.isArray(state.rows) ? state.rows : [];
        const mirroredState = Object.assign({}, state, {
            seatUsers: { me: guestId, op: hostId },
            players: (state.players || []).slice().reverse(),
            rows: rows.slice().reverse()
        });

        return {
            state: mirroredState,
            privateState: snapshot.privateState,
            seq: Number.isSafeInteger(snapshot.seq) ? snapshot.seq : 0,
            eventSeq: Number.isSafeInteger(snapshot.eventSeq) ? snapshot.eventSeq : 0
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


    function createOrderedVisualEventQueue(onEvent, onProgress) {
        let lastSequence = 0;
        const pending = new Map();

        function notify() {
            if (typeof onProgress === "function") onProgress(lastSequence);
        }

        function drain() {
            while (pending.has(lastSequence + 1)) {
                const event = pending.get(lastSequence + 1);
                pending.delete(lastSequence + 1);
                lastSequence += 1;
                try {
                    if (typeof onEvent === "function") onEvent(event);
                } catch (error) {
                    // A failed cosmetic event must never stop later state updates.
                }
            }
            notify();
        }

        return {
            push(event) {
                if (!event || !Number.isSafeInteger(event.seq) || event.seq < 1)
                    return false;
                if (event.seq <= lastSequence) return false;
                pending.set(event.seq, event);
                drain();
                return true;
            },
            advanceTo(sequence) {
                if (!Number.isSafeInteger(sequence) || sequence <= lastSequence) return;
                lastSequence = sequence;
                pending.forEach((value, key) => {
                    if (key <= lastSequence) pending.delete(key);
                });
                drain();
            },
            reset() {
                lastSequence = 0;
                pending.clear();
                notify();
            },
            get sequence() {
                return lastSequence;
            }
        };
    }

    // Sent events and committed events are different watermarks. A move_hint
    // is sent before the host's card animation/model insertion starts, so a
    // snapshot must not claim to include that event until the engine finishes
    // moving the same UID into its destination container.
    function createHostVisualEventLedger() {
        let sentSequence = 0;
        let committedSequence = 0;
        const statusBySequence = new Map();
        const pendingMovesByUid = new Map();

        function advanceCommittedSequence() {
            while (statusBySequence.get(committedSequence + 1) === true) {
                statusBySequence.delete(committedSequence + 1);
                committedSequence += 1;
            }
        }

        return {
            nextSequence() { return sentSequence + 1; },
            record(sequence, kind, payload) {
                if (!Number.isSafeInteger(sequence) || sequence !== sentSequence + 1)
                    return false;
                sentSequence = sequence;
                const isMove = kind === "move_hint";
                statusBySequence.set(sequence, !isMove);
                if (isMove) {
                    const uid = payload && payload.uid;
                    if (!Number.isSafeInteger(uid)) {
                        // A hand move without a stable UID cannot be animated
                        // safely by the guest. Do not block later snapshots.
                        statusBySequence.set(sequence, true);
                    } else {
                        const queue = pendingMovesByUid.get(uid) || [];
                        queue.push(sequence);
                        pendingMovesByUid.set(uid, queue);
                    }
                }
                advanceCommittedSequence();
                return true;
            },
            commitCard(card) {
                if (!card || !Number.isSafeInteger(card.uid)) return false;
                const queue = pendingMovesByUid.get(card.uid);
                if (!queue || !queue.length) return false;
                const sequence = queue.shift();
                if (!queue.length) pendingMovesByUid.delete(card.uid);
                statusBySequence.set(sequence, true);
                advanceCommittedSequence();
                return true;
            },
            reset() {
                sentSequence = 0;
                committedSequence = 0;
                statusBySequence.clear();
                pendingMovesByUid.clear();
            },
            get sent() { return sentSequence; },
            get committed() { return committedSequence; }
        };
    }

    const hostVisualEventLedger = createHostVisualEventLedger();
    const guestVisualTasks = new Map();
    const guestVisualWaiters = new Set();

    function sendVisualEvent(kind, payload) {
        if (role() !== "host" || !game || !game.onlineMatchContext ||
            typeof kind !== "string" || !kind) return false;
        const safePayload = payload && typeof payload === "object" ? payload : {};
        const seq = hostVisualEventLedger.nextSequence();
        const sent = sendRaw({
            t: "visual_event",
            seq: seq,
            kind: kind,
            payload: safePayload
        });
        if (sent) hostVisualEventLedger.record(seq, kind, safePayload);
        return sent;
    }

    function commitMoveHint(card) {
        return hostVisualEventLedger.commitCard(card);
    }

    function notifyGuestVisualProgress() {
        Array.from(guestVisualWaiters).forEach(check => check());
    }

    function trackGuestVisualTask(eventSeq, task) {
        const promise = Promise.resolve(task).catch(error => {
            if (online() && typeof online().reportError === "function")
                online().reportError(error);
        });
        if (!Number.isSafeInteger(eventSeq) || eventSeq < 1) return promise;

        const previous = guestVisualTasks.get(eventSeq);
        const tracked = previous ? Promise.all([previous, promise]) : promise;
        guestVisualTasks.set(eventSeq, tracked);
        tracked.then(() => {
            if (guestVisualTasks.get(eventSeq) === tracked)
                guestVisualTasks.delete(eventSeq);
            notifyGuestVisualProgress();
        });
        notifyGuestVisualProgress();
        return tracked;
    }

    function waitForGuestVisualBarrier(targetSeq) {
        const target = Number.isSafeInteger(targetSeq) && targetSeq > 0 ? targetSeq : 0;
        return new Promise(resolve => {
            let settled = false;
            let waitingOnTasks = false;
            const check = forceResolve => {
                if (settled) return;
                if (forceResolve === true) {
                    settled = true;
                    guestVisualWaiters.delete(check);
                    resolve();
                    return;
                }
                const lastSequence = guestVisualEventQueue.sequence;
                if (lastSequence < target) {
                    guestVisualWaiters.add(check);
                    return;
                }
                const active = Array.from(guestVisualTasks.entries())
                    .filter(([seq]) => seq <= target)
                    .map(([, promise]) => promise);
                if (active.length) {
                    guestVisualWaiters.add(check);
                    if (!waitingOnTasks) {
                        waitingOnTasks = true;
                        Promise.all(active).then(() => {
                            waitingOnTasks = false;
                            check();
                        });
                    }
                    return;
                }
                settled = true;
                guestVisualWaiters.delete(check);
                resolve();
            };
            check();
        });
    }

    function resetGuestVisualStream() {
        hostVisualEventLedger.reset();
        guestVisualTasks.clear();
        guestVisualEventQueue.reset();
        Array.from(guestVisualWaiters).forEach(check => check(true));
        guestVisualWaiters.clear();
    }

    const guestVisualEventQueue = createOrderedVisualEventQueue(
        dispatchGuestVisualEvent,
        notifyGuestVisualProgress
    );

    function enqueueGuestVisualEvent(message) {
        if (role() !== "guest" || !message || message.t !== "visual_event") return false;
        return guestVisualEventQueue.push(message);
    }

    // ---- FIX 1: snapshot coalescing ----
    // A single turn currently triggers 2-3 pushSnapshot() calls in a burst.
    // Sending all of them makes the guest rebuild the board several times in a
    // row, which looks like flicker. We batch them: the first call schedules a
    // flush, subsequent calls in the same tick are merged into it.
    //
    // Two call sites (startCurrentEngineMatch and GwentRemoteController.startTurn)
    // MUST send the current board immediately, before the host starts waiting
    // for the guest's intent - they call pushSnapshotImmediate() instead.
    let pushPending = false;
    let pushTimer = null;
    let snapshotSeq = 0;

    function createSnapshotAckTracker() {
        let acknowledgedSequence = 0;
        const waiters = new Set();

        return {
            wait(sequence, timeoutMs = 20000) {
                if (!Number.isSafeInteger(sequence) || sequence < 1)
                    return Promise.resolve(false);
                if (sequence <= acknowledgedSequence)
                    return Promise.resolve(true);

                return new Promise(resolve => {
                    const waiter = { sequence: sequence, resolve: resolve, timer: null };
                    waiter.timer = setTimeout(() => {
                        waiters.delete(waiter);
                        resolve(false);
                    }, Math.max(1000, Number(timeoutMs) || 20000));
                    waiters.add(waiter);
                });
            },

            acknowledge(sequence) {
                if (!Number.isSafeInteger(sequence) || sequence < 1 ||
                    sequence <= acknowledgedSequence) return false;

                acknowledgedSequence = sequence;
                Array.from(waiters).forEach(waiter => {
                    if (waiter.sequence > acknowledgedSequence) return;
                    waiters.delete(waiter);
                    clearTimeout(waiter.timer);
                    waiter.resolve(true);
                });
                return true;
            },

            reset() {
                acknowledgedSequence = 0;
                Array.from(waiters).forEach(waiter => {
                    waiters.delete(waiter);
                    clearTimeout(waiter.timer);
                    waiter.resolve(false);
                });
            },

            get sequence() {
                return acknowledgedSequence;
            }
        };
    }

    const snapshotAckTracker = createSnapshotAckTracker();

    function flushSnapshotNow() {
        if (role() !== "host") { pushPending = false; return 0; }
        if (!pushPending) return 0;
        pushPending = false;
        if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }

        const snapshot = serializeMatch();
        const nextSequence = snapshotSeq + 1;
        const sent = sendRaw({
            t: "snapshot",
            seq: nextSequence,
            eventSeq: hostVisualEventLedger.committed,
            state: snapshot.state,
            privateState: snapshot.privateState
        });
        if (!sent) return 0;

        snapshotSeq = nextSequence;
        return snapshotSeq;
    }

    function resolveGuestContainer(desc) {
        if (!desc) return null;
        const seats = game.onlineMatchContext.seatUsers;
        const playerFor = userId => userId === seats.me ? player_me : player_op;
        switch (desc.kind) {
            case "hand": return playerFor(desc.userId).hand;
            case "deck": return playerFor(desc.userId).deck;
            case "grave": return playerFor(desc.userId).grave;
            case "weather": return weather;
            case "row": {
                const player = playerFor(desc.sideUserId);
                return ownRowsOf(player).find(row => rowTypeOf(row) === desc.rowType) || null;
            }
            default: return null;
        }
    }

    function guestCarousel(message) {
        if (typeof Carousel === "undefined") return;
        const container = resolveGuestContainer(message.container);
        const entries = (message.cards || []).map(entry => {
            if (typeof entry === "string") return { name: entry.replace(/ \(copy \d+\)$/, "") };
            return entry && typeof entry === "object"
                ? { name: String(entry.name || "").replace(/ \(copy \d+\)$/, ""), uid: entry.uid }
                : { name: "" };
        }).filter(entry => entry.name);
        const cards = [];
        const displayOnly = entry => {
            const data = card_dict.find(card => card.name === entry.name && card.row !== "leader") ||
                card_dict.find(card => card.name === entry.name);
            if (!data) return null;
            const copy = new Card(data, player_me);
            if (entry.uid !== undefined) copy.remoteChoiceUid = entry.uid;
            return copy;
        };
        if (container) {
            const byUid = new Map();
            const buckets = new Map();
            container.cards.forEach(card => {
                if (card.uid !== undefined) byUid.set(card.uid, card);
                if (!buckets.has(card.name)) buckets.set(card.name, []);
                buckets.get(card.name).push(card);
            });
            entries.forEach(entry => {
                let card = entry.uid !== undefined ? byUid.get(entry.uid) : null;
                if (!card && entry.uid === undefined) {
                    const list = buckets.get(entry.name);
                    if (list && list.length) card = list.shift();
                }
                // A card can be in flight between a snapshot and a choice request.
                // Show its art as a temporary card but return the host's UID on pick.
                if (!card && entry.uid !== undefined) card = displayOnly(entry);
                if (card) cards.push(card);
            });
        } else {
            // Ad-hoc containers have no local counterpart; temporary cards retain
            // the host UID so the selection still resolves to the original object.
            entries.forEach(entry => {
                const card = displayOnly(entry);
                if (card) cards.push(card);
            });
        }
        if (!cards.length) {
            sendRaw({ t: "intent", intent: { kind: "carousel_pick", picks: [] } });
            return;
        }
        const count = Math.max(1, Math.min(message.count || 1, cards.length || 1));
        const picks = [];
        const fake = { cards: cards };
        const carousel = new Carousel(fake, count, (target, index) => {
            const card = target.cards[index];
            if (card) {
                const uid = card.remoteChoiceUid !== undefined ? card.remoteChoiceUid : card.uid;
                picks.push(uid !== undefined ? { name: card.name, uid: uid } : card.name);
            }
        }, null, false, false, "Choose a card");
        carousel.start();
        const timer = setInterval(() => {
            if (Carousel.curr === carousel) return;
            clearInterval(timer);
            sendRaw({ t: "intent", intent: { kind: "carousel_pick", picks: picks } });
        }, 120);
    }

    const ROW_LABELS = { close: "Close combat", ranged: "Ranged combat", siege: "Siege" };

    function guestRowChoice(message) {
        const rows = Array.isArray(message.rows) && message.rows.length ? message.rows : ["close"];
        const send = type => sendRaw({ t: "intent", intent: { kind: "row_choice", choice: type } });
        if (rows.length <= 1) {
            send(rows[0]);
            return;
        }
        if (typeof ui === "undefined" || typeof ui.popup !== "function") {
            send(rows[0]);
            return;
        }
        const label = type => ROW_LABELS[type] || type;
        ui.popup(
            label(rows[0]), () => send(rows[0]),
            label(rows[1]), () => send(rows[1]),
            "Choose a row",
            "Where should the card be placed?",
            0.7
        );
    }

    function guestPopup(message) {        if (typeof ui === "undefined" || typeof ui.popup !== "function") {
            sendRaw({ t: "intent", intent: { kind: "choice", choice: "no" } });
            return;
        }
        ui.popup(
            message.yesName || "Yes",
            () => sendRaw({ t: "intent", intent: { kind: "choice", choice: "yes" } }),
            message.noName || "No",
            () => sendRaw({ t: "intent", intent: { kind: "choice", choice: "no" } }),
            message.title || "Choose",
            message.description || "",
            0.85
        );
    }

    // Mirrors the host's notification banners to the guest, swapping the
    // perspective-dependent keys so "Your turn" / "Opponent passed" are right.
    function mapNotificationKey(key) {
        if (typeof key !== "string") return null;
        if (key === "win-round") return "lose-round";
        if (key === "lose-round") return "win-round";
        if (key === "draw-round") return key;
        if (/^skellige-(me|op)$/.test(key))
            return "skellige-" + (key.endsWith("me") ? "op" : "me");
        if (/^(me|op)-(turn|pass|coin|first)$/.test(key))
            return key.replace(/^(me|op)/, side => side === "me" ? "op" : "me");
        if (/^(north|monsters|scoiatael|round-start)$/.test(key)) return key;
        return null;
    }

    function forwardNotification(key, duration) {
        if (role() !== "host" || !game || !game.onlineMatchContext) return;
        const mapped = mapNotificationKey(key);
        if (!mapped) return;
        sendVisualEvent("notification", {
            key: mapped,
            duration: Math.max(500, Math.round(duration || 1200))
        });
    }

    function pushSnapshot() {
        if (role() !== "host") return;
        if (pushPending) return;                // already scheduled - merge
        pushPending = true;
        pushTimer = setTimeout(flushSnapshotNow, 0);
    }

    function pushSnapshotImmediate() {
        if (role() !== "host") return 0;
        pushPending = true;
        return flushSnapshotNow();
    }

    function setGuestInputReady(ready) {
        if (role() === "host") guestInputReady = Boolean(ready);
    }

    function publishSnapshotAndWait(timeoutMs = 20000) {
        if (role() !== "host") return Promise.resolve(true);
        const sequence = pushSnapshotImmediate();
        if (!sequence) return Promise.resolve(false);
        return snapshotAckTracker.wait(sequence, timeoutMs);
    }

    let lastAppliedSeq = -1;
    let applyChain = Promise.resolve();
    let pendingGuestSnapshot = null;
    let guestApplyScheduled = false;
    let applyGeneration = 0;

    // Snapshots are complete states, not incremental events. If several arrive
    // while the guest is rebuilding the board, applying every intermediate
    // state only creates visible lag. Keep the newest pending state and skip
    // snapshots that have already been superseded.
    function scheduleGuestSnapshotDrain() {
        if (guestApplyScheduled || !pendingGuestSnapshot) return;
        guestApplyScheduled = true;
        const generation = applyGeneration;
        applyChain = applyChain.then(async () => {
            while (generation === applyGeneration && pendingGuestSnapshot) {
                const newest = pendingGuestSnapshot;
                pendingGuestSnapshot = null;
                await applySnapshot(newest);
            }
        }).catch(error => {
            if (online()) online().reportError(error);
        }).finally(() => {
            if (generation !== applyGeneration) return;
            guestApplyScheduled = false;
            if (pendingGuestSnapshot) scheduleGuestSnapshotDrain();
        });
    }

    function guestApply(snapshot) {
        if (role() !== "guest" || !snapshot || !snapshot.state || !snapshot.privateState) return;
        if (lastAppliedSeq === -1 && Number.isSafeInteger(snapshot.eventSeq))
            guestVisualEventQueue.advanceTo(snapshot.eventSeq);
        if (Number.isInteger(snapshot.seq)) {
            if (snapshot.seq === 1) lastRedrawKey = "";
            if (snapshot.seq <= lastAppliedSeq) return;
            lastAppliedSeq = snapshot.seq;
        }
        pendingGuestSnapshot = mirrorSnapshot(snapshot);
        scheduleGuestSnapshotDrain();
    }

    // All online card flights on the guest are started by the authoritative
    // move_hint event emitted by the host. The guest does not start a second,
    // locally timed prediction when it sends an intent. This gives both sides
    // the same translateTo path, destination-row layout and flight duration.

    function sendMoveHint(card, dest, srcKind, source) {
        if (role() !== "host" || !card || !game || !game.onlineMatchContext) return false;
        const seats = game.onlineMatchContext.seatUsers;
        if (!seats) return false;

        // A card can change holder during control/swap abilities. Its actual
        // source container is the reliable identity of the player moving it.
        const moverUserId = source === player_me.hand ? seats.me :
            source === player_op.hand ? seats.op : null;
        if (srcKind === "hand" && !moverUserId) return false;

        let destKey;
        let destSideUserId = null;
        let destRowType = null;
        if (dest === weather) {
            destKey = "weather";
        } else if (srcKind === "deck" && dest === card.holder.hand) {
            destKey = "hand";
        } else {
            const index = board.row.indexOf(dest);
            if (index < 0) return false;
            destKey = 5 - index; // legacy fallback for older clients
            destSideUserId = index < 3 ? seats.op : seats.me;
            destRowType = rowTypeOf(dest);
            if (!destRowType) return false;
        }

        const message = {
            mover: moverUserId === seats.me ? "host" : "guest",
            moverUserId: moverUserId,
            dest: destKey,
            destSideUserId: destSideUserId,
            destRowType: destRowType,
            src: srcKind || "hand",
            uid: Number.isSafeInteger(card.uid) ? card.uid : undefined
        };
        // Only public, already-played card values are mirrored. This lets the
        // visual-only copy show the same current points as the host.
        if (destKey !== "hand") {
            if (Number.isFinite(card.basePower)) message.basePower = card.basePower;
            if (Number.isFinite(card.power)) message.power = card.power;
            if (Number.isFinite(card.damage)) message.damage = card.damage;
            if (Number.isFinite(card.dynamicBonus)) message.dynamicBonus = card.dynamicBonus;
        }
        // Do not reveal the host's private draw when a card enters a hidden hand.
        if (destKey !== "hand") {
            message.name = card.name;
            message.faction = card.faction;
            message.deck = card.faction;
            message.filename = card.filename;
        }
        return sendVisualEvent("move_hint", message);
    }

    function getCardEffectLocation(card) {
        if (!card || !game || !game.onlineMatchContext) return null;
        const seats = game.onlineMatchContext.seatUsers;
        if (!seats) return null;

        if (typeof weather !== "undefined" && weather &&
            Array.isArray(weather.cards) && weather.cards.includes(card))
            return { kind: "weather" };

        const players = [
            { userId: seats.me, player: player_me },
            { userId: seats.op, player: player_op }
        ];
        for (const entry of players) {
            if (!entry.player) continue;
            for (const kind of ["hand", "deck", "grave"]) {
                const container = entry.player[kind];
                if (container && Array.isArray(container.cards) && container.cards.includes(card))
                    return { kind: kind, userId: entry.userId };
            }
        }

        for (const row of board.row) {
            if (row && ((Array.isArray(row.cards) && row.cards.includes(card)) || row.special === card)) {
                const sideUserId = getRowSideUserId(row);
                const rowType = rowTypeOf(row);
                return sideUserId && rowType
                    ? { kind: "row", rowType: rowType, sideUserId: sideUserId }
                    : null;
            }
        }
        return null;
    }

    function sendCardEffect(card, name, bFade, bExpand) {
        if (role() !== "host" || !game || !game.onlineMatchContext ||
            !card || !Number.isSafeInteger(card.uid) || typeof name !== "string") return false;
        const payload = {
            uid: card.uid,
            name: name,
            bFade: bFade !== false,
            bExpand: bExpand !== false
        };
        const location = getCardEffectLocation(card);
        if (location) payload.location = location;
        return sendVisualEvent("card_effect", payload);
    }

    let guestActionPreviewTimer = null;
    let guestActionPreviewToken = 0;

    function clearGuestActionPreviewTimer() {
        if (guestActionPreviewTimer) clearTimeout(guestActionPreviewTimer);
        guestActionPreviewTimer = null;
        guestActionPreviewToken += 1;
    }

    function showGuestActionPreview(card) {
        if (!card || typeof ui === "undefined" || !ui ||
            typeof ui.showPreviewVisuals !== "function") return;
        clearGuestActionPreviewTimer();
        const token = guestActionPreviewToken;
        if (ui.previewCard && ui.previewCard !== card &&
            typeof ui.hidePreview === "function") {
            ui.hidePreview();
        }
        ui.previewIsInspection = false;
        ui.showPreviewVisuals(card);
        // The host sends an explicit close event. This is only a safety net
        // for dropped messages or a peer disconnect during the preview.
        guestActionPreviewTimer = setTimeout(() => {
            if (token === guestActionPreviewToken && ui.previewCard === card &&
                typeof ui.hidePreview === "function") {
                ui.hidePreview();
            }
            if (token === guestActionPreviewToken) guestActionPreviewTimer = null;
        }, 15000);
    }

    function guestPreviewForIntent(intent) {
        if (role() !== "guest" || !intent) return;
        if (intent.kind === "leader") {
            const leader = typeof player_me !== "undefined" && player_me ? player_me.leader : null;
            if (leader) showGuestActionPreview(leader);
            return;
        }
        if (intent.kind !== "play" && intent.kind !== "decoy") return;
        const cards = typeof player_me !== "undefined" && player_me && player_me.hand
            ? player_me.hand.cards : [];
        const card = cards.find(item =>
            Number.isSafeInteger(intent.cardUid) && item.uid === intent.cardUid
        ) || cards.find(item => item && item.name === intent.cardName);
        if (card && typeof cardNeedsPreview === "function" && cardNeedsPreview(card))
            showGuestActionPreview(card);
    }

    function findGuestCardForPreview(message) {
        if (message.leader === true) {
            if (message.leaderSide === "guest")
                return typeof player_me !== "undefined" && player_me ? player_me.leader : null;
            if (message.leaderSide === "host")
                return typeof player_op !== "undefined" && player_op ? player_op.leader : null;
            return null;
        }
        if (!Number.isSafeInteger(message.uid) || typeof message.name !== "string") return null;

        const containers = [];
        if (typeof player_me !== "undefined" && player_me)
            containers.push(player_me.hand, player_me.grave, player_me.deck);
        if (typeof player_op !== "undefined" && player_op)
            containers.push(player_op.hand, player_op.grave, player_op.deck);
        if (typeof weather !== "undefined" && weather) containers.push(weather);
        if (typeof board !== "undefined" && board && Array.isArray(board.row))
            containers.push(...board.row);

        for (const container of containers) {
            if (!container) continue;
            if (container.special && container.special.uid === message.uid &&
                container.special.name === message.name) return container.special;
            const card = (container.cards || []).find(item =>
                item && item.uid === message.uid && item.name === message.name
            );
            if (card) return card;
        }
        const cached = typeof ONLINE_CARD_CACHE !== "undefined"
            ? ONLINE_CARD_CACHE.get(message.uid) : null;
        return cached && cached.name === message.name ? cached : null;
    }

    function handleCardPreview(message) {
        if (role() !== "guest" || !message || typeof message !== "object") return;
        if (message.close === true) {
            clearGuestActionPreviewTimer();
            const current = typeof ui !== "undefined" && ui ? ui.previewCard : null;
            const expectedLeader = message.leader === true
                ? (message.leaderSide === "guest" ? player_me?.leader : player_op?.leader)
                : null;
            const matches = current && (
                message.leader === true
                    ? current === expectedLeader
                    : current.uid === message.uid
            );
            if (matches && typeof ui.hidePreview === "function") ui.hidePreview();
            return;
        }
        const card = findGuestCardForPreview(message);
        if (card) showGuestActionPreview(card);
    }

    function sendCardPreview(card, close = false) {
        if (role() !== "host" || !game || !game.onlineMatchContext ||
            !card || !Number.isSafeInteger(card.uid) || typeof card.name !== "string") return false;
        return sendVisualEvent("card_preview", {
            uid: card.uid,
            name: card.name,
            faction: card.faction,
            leader: card.row === "leader",
            leaderSide: card.row === "leader"
                ? (card.holder === player_me ? "host" : "guest")
                : null,
            close: close === true
        });
    }

    // Card children get their positioning from their container; an online
    // stand-in needs the same offset and child positioning as an AI card.
    function styleStandIn(card) {
        card.onlineStandIn = card.holder === player_op;
        Array.from(card.elem.children).forEach(child => { child.style.position = "relative"; });
    }

    // Flight stand-ins use 300% of their original size, centered on the original hand/slot anchor.
    function getMoveFlightBounds(rect) {
        const scale = 3;
        const width = Math.round(rect.width * scale * 100) / 100;
        const height = Math.round(rect.height * scale * 100) / 100;
        return {
            left: Math.round((rect.left - (width - rect.width) / 2) * 100) / 100,
            top: Math.round((rect.top - (height - rect.height) / 2) * 100) / 100,
            width: width,
            height: height
        };
    }

    // Position an opponent card at the hidden-hand anchor using viewport
    // coordinates. This gives both visual flights the same fixed overlay path.
    function positionMoveStandInAtHand(card, hand) {
        if (!card || !card.elem || !card.elem.style ||
            typeof document === "undefined" || !document.body) return false;
        const anchor = hand && (hand.hidden_elem || hand.elem);
        if (!anchor || typeof anchor.getBoundingClientRect !== "function") return false;
        const rect = anchor.getBoundingClientRect();
        if (!rect || !(rect.width > 0) || !(rect.height > 0)) return false;
        const bounds = getMoveFlightBounds(rect);

        styleStandIn(card);
        Object.assign(card.elem.style, {
            position: "fixed",
            left: bounds.left + "px",
            top: bounds.top + "px",
            right: "auto",
            bottom: "auto",
            width: bounds.width + "px",
            height: bounds.height + "px",
            boxSizing: "border-box",
            margin: "0",
            marginLeft: "0",
            marginRight: "0",
            marginTop: "0",
            marginBottom: "0",
            flex: "none",
            minWidth: "0",
            zIndex: "9999",
            pointerEvents: "none",
            visibility: "visible",
            transform: "none",
            transition: "none",
            animation: "none"
        });
        document.body.appendChild(card.elem);
        return true;
    }

    // The host's printed and current power can differ after card effects.
    // Copy the public runtime value to the visual-only opponent card.
    function applyMoveHintCardPower(card, message) {
        if (!card || !message) return;
        if (Number.isFinite(message.basePower) && message.basePower !== card.basePower) {
            card.basePower = message.basePower;
            const number = card.elem && card.elem.children[0] &&
                card.elem.children[0].children[0];
            if (number) {
                number.textContent = String(message.basePower);
                if (number.dataset)
                    number.dataset.digits = String(Math.abs(message.basePower)).length;
            }
        }
        if (Number.isFinite(message.damage)) card.damage = message.damage;
        if (Number.isFinite(message.dynamicBonus)) card.dynamicBonus = message.dynamicBonus;
        if (Number.isFinite(message.power)) {
            if (typeof card.setPower === "function") card.setPower(message.power);
            else card.power = message.power;
        }
    }

    // The guest's own Card object must stay in the authoritative hand until the
    // host snapshot commits the move. Animate a DOM-only copy so this path has
    // the same temporary-element lifecycle as an opponent card flight.
    function createGuestOwnMoveStandIn(sourceCard) {
        if (!sourceCard || !sourceCard.elem || !sourceCard.elem.style ||
            typeof sourceCard.elem.cloneNode !== "function" ||
            !Number.isSafeInteger(sourceCard.uid) ||
            typeof document === "undefined" || !document.body) return null;

        const sourceElem = sourceCard.elem;
        const rect = sourceElem.getBoundingClientRect();
        if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null;
        const bounds = getMoveFlightBounds(rect);

        const elem = sourceElem.cloneNode(true);
        if (!elem || !elem.style) return null;
        if (typeof elem.removeAttribute === "function") elem.removeAttribute("id");
        if (typeof elem.querySelectorAll === "function") {
            Array.from(elem.querySelectorAll("[id]")).forEach(child => {
                if (child && typeof child.removeAttribute === "function")
                    child.removeAttribute("id");
            });
        }
        if (elem.classList) {
            elem.classList.remove("online-guest-inspectable");
            elem.classList.remove("online-card-enter");
            elem.classList.remove("online-card-move");
        }
        // Card badges, row icons and power values are positioned inside
        // their card slot. Keep the same child layout on the visual copy.
        Array.from(elem.children).forEach(child => {
            if (child && child.style) child.style.position = "relative";
        });

        Object.assign(elem.style, {
            position: "fixed",
            left: bounds.left + "px",
            top: bounds.top + "px",
            right: "auto",
            bottom: "auto",
            width: bounds.width + "px",
            height: bounds.height + "px",
            boxSizing: "border-box",
            margin: "0",
            marginLeft: "0",
            marginRight: "0",
            marginTop: "0",
            marginBottom: "0",
            flex: "none",
            minWidth: "0",
            zIndex: "9999",
            pointerEvents: "none",
            visibility: "visible",
            transform: "none",
            transition: "none",
            animation: "none"
        });
        if (typeof elem.setAttribute === "function")
            elem.setAttribute("aria-hidden", "true");

        // Keep the fixed overlay outside the board's containing block so its
        // origin remains the same viewport coordinate system as getBoundingClientRect().
        const root = document.body;
        if (!root || typeof root.appendChild !== "function") return null;
        try {
            root.appendChild(elem);
        } catch (error) {
            if (elem.parentElement && typeof elem.parentElement.removeChild === "function")
                elem.parentElement.removeChild(elem);
            return null;
        }

        const standIn = Object.create(Object.getPrototypeOf(sourceCard));
        Object.assign(standIn, sourceCard);
        standIn.elem = elem;
        standIn.onlineStandIn = false;
        standIn._onlineFlightSourceCard = sourceCard;
        standIn._onlineFlightSourceVisibility = sourceElem.style.visibility;

        // Leave the original in its hand slot but hide it until reconciliation.
        sourceElem.style.visibility = "hidden";
        sourceCard._onlineMoveFlight = true;
        return standIn;
    }

    let moveFlights = [];

    function findMoveFlight(uid) {
        if (!Number.isSafeInteger(uid)) return null;
        return moveFlights.find(entry => entry.uid === uid) || null;
    }

    function removeMoveFlight(entry, preserveRowLayout = false, preserveFlightVisual = false) {
        if (!entry) return;
        if (entry.timer) clearTimeout(entry.timer);
        moveFlights = moveFlights.filter(item => item !== entry);
        const elem = entry.card && entry.card.elem;
        if (elem) {
            if (entry.temporary) {
                if (typeof elem.remove === "function") elem.remove();
                else if (elem.parentElement && typeof elem.parentElement.removeChild === "function")
                    elem.parentElement.removeChild(elem);
            } else if (!preserveFlightVisual) {
                if (typeof restoreOnlineRowFlightStyles === "function")
                    restoreOnlineRowFlightStyles(entry.card);
                const style = elem.style;
                style.visibility = "";
                style.transform = "";
                style.position = "";
                style.transition = "";
                style.marginLeft = entry.saved ? entry.saved.ml : "";
                style.marginRight = entry.saved ? entry.saved.mr : "";
                delete entry.card._onlineMoveFlight;
            }
        }
        // A rejected/expired overlay flight must reveal its real source card.
        // On a matched snapshot keep it hidden: the restore path will place and
        // reveal that same model object in its authoritative destination.
        if (entry.sourceCard && !preserveFlightVisual) {
            if (entry.sourceCard.elem && entry.sourceCard.elem.style) {
                entry.sourceCard.elem.style.visibility =
                    typeof entry.sourceVisibility === "string" ? entry.sourceVisibility : "";
            }
            delete entry.sourceCard._onlineMoveFlight;
        }
        if (!preserveRowLayout && entry.rowDest &&
            !moveFlights.some(item => item.rowDest === entry.rowDest) &&
            typeof clearOnlineRowFlightPreview === "function") {
            clearOnlineRowFlightPreview(entry.rowDest, true);
        }
    }

    function startMoveFlight(message, card, source, dest, temporary) {
        if (!card || !card.elem || !source || !dest) return null;
        const uid = Number.isSafeInteger(message.uid) ? message.uid : null;
        if (uid !== null && findMoveFlight(uid)) return null;
        if (temporary && !card._onlineFlightSourceCard) styleStandIn(card);
        else if (temporary) card.onlineStandIn = false;
        else card._onlineMoveFlight = true;
        const entry = {
            uid: uid,
            mover: message.mover,
            moverUserId: message.moverUserId || null,
            source: message.src,
            dest: message.dest,
            destSideUserId: message.destSideUserId || null,
            destRowType: message.destRowType || null,
            eventSeq: Number.isSafeInteger(message.eventSeq) ? message.eventSeq : null,
            localPrediction: message.localPrediction === true,
            rowDest: dest instanceof Row ? dest : null,
            card: card,
            temporary: Boolean(temporary),
            sourceCard: card._onlineFlightSourceCard || null,
            sourceVisibility: card._onlineFlightSourceVisibility,
            saved: {
                ml: card.elem.style.marginLeft,
                mr: card.elem.style.marginRight
            },
            born: performance.now(),
            baseSnapshotSeq: Number.isSafeInteger(lastAppliedSeq) ? lastAppliedSeq : -1,
            timer: null,
            promise: null
        };
        moveFlights.push(entry);
        entry.timer = setTimeout(() => removeMoveFlight(entry), 6000);
        let flight;
        try {
            // The common translate() implementation supplies the same online
            // duration used by the host engine. Hold only the guest DOM node
            // at the destination until its matching authoritative snapshot.
            flight = translateTo(card, source, dest, true);
        } catch (error) {
            removeMoveFlight(entry);
            return null;
        }
        entry.promise = Promise.resolve(flight).catch(() => removeMoveFlight(entry));
        return entry.promise;
    }

    function resolveMoveHintMover(message) {
        if (!message) return null;
        const seats = game && game.onlineMatchContext && game.onlineMatchContext.seatUsers;
        if (message.moverUserId && seats) {
            if (message.moverUserId === seats.me) return "guest";
            if (message.moverUserId === seats.op) return "host";
            return null;
        }
        // Backward compatibility for already-open rooms using the older
        // visual-event payload shape.
        return message.mover === "host" || message.mover === "guest"
            ? message.mover : null;
    }

    function resolveMoveHintDestination(message) {
        if (!message) return null;
        if (message.dest === "weather") return weather;

        const seats = game && game.onlineMatchContext && game.onlineMatchContext.seatUsers;
        if (message.destSideUserId && message.destRowType && seats) {
            if (message.destSideUserId !== seats.me && message.destSideUserId !== seats.op)
                return null;
            // In the guest's mirrored board rows 0..2 belong to player_op
            // and rows 3..5 belong to player_me. Resolve by identity + type,
            // not by reversing an index supplied by the other browser.
            return board.row.find((row, index) => {
                const sideUserId = index < 3 ? seats.op : seats.me;
                return sideUserId === message.destSideUserId &&
                    rowTypeOf(row) === message.destRowType;
            }) || null;
        }

        // Compatibility with older visual events that only carried a reversed index.
        const legacyIndex = Number(message.dest);
        return Number.isInteger(legacyIndex) && legacyIndex >= 0 && legacyIndex < board.row.length
            ? board.row[legacyIndex] : null;
    }

    function findHintCardData(message, sourceCard) {
        const name = message.name || (sourceCard && sourceCard.name);
        if (!name) return null;

        let candidates = card_dict.filter(card => card.name === name && card.row !== "leader");
        const filename = message.filename || (sourceCard && sourceCard.filename);
        const deck = message.deck || message.faction || (sourceCard && sourceCard.faction);
        const faction = message.faction || (sourceCard && sourceCard.faction);

        if (filename) candidates = candidates.filter(card => card.filename === filename);
        if (deck) candidates = candidates.filter(card => card.deck === deck);
        else if (faction) {
            const factionMatches = candidates.filter(card =>
                card.deck === faction || card.faction === faction
            );
            if (factionMatches.length) candidates = factionMatches;
        }

        return candidates.length === 1 ? candidates[0] : null;
    }

    function handleMoveHint(message) {
        try {
            // Only hidden-hand plays use this event. Deck/grave moves are
            // reconciled from their real previous DOM positions in the snapshot.
            if (role() !== "guest" || !message || message.src !== "hand") return null;
            const mover = resolveMoveHintMover(message);
            if (!mover) return null;
            const dest = resolveMoveHintDestination(message);
            if (!dest) return null;

            // Reuse a guest-side prediction when the host confirms the same card move.
            const uid = Number.isSafeInteger(message.uid) ? message.uid : null;
            const activeFlight = uid !== null ? findMoveFlight(uid) : null;
            if (activeFlight) {
                const seats = game && game.onlineMatchContext && game.onlineMatchContext.seatUsers;
                const eventMoverUserId = message.moverUserId ||
                    (seats ? (mover === "guest" ? seats.me : seats.op) : null);
                const rowDestination = dest === weather ? null : dest;
                const sameMover = activeFlight.mover === mover &&
                    (!activeFlight.moverUserId || !eventMoverUserId ||
                        activeFlight.moverUserId === eventMoverUserId);
                if (sameMover && activeFlight.rowDest === rowDestination &&
                    (rowDestination || activeFlight.dest === message.dest)) {
                    if (Number.isSafeInteger(message.eventSeq))
                        activeFlight.eventSeq = message.eventSeq;
                    activeFlight.localPrediction = false;
                    activeFlight.moverUserId = eventMoverUserId || activeFlight.moverUserId;
                    activeFlight.dest = message.dest;
                    activeFlight.destSideUserId = message.destSideUserId || activeFlight.destSideUserId;
                    activeFlight.destRowType = message.destRowType || activeFlight.destRowType;
                    applyMoveHintCardPower(activeFlight.card, message);
                    return activeFlight.promise;
                }
                removeMoveFlight(activeFlight);
            }

            if (mover === "host") {
                if (typeof player_op === "undefined" || !player_op) return null;
                const data = findHintCardData(message);
                if (!data) return null;
                const card = new Card(data, player_op);
                applyMoveHintCardPower(card, message);
                // The temporary visual copy carries the authoritative ID so
                // deduplication and snapshot reconciliation refer to one card.
                if (Number.isSafeInteger(message.uid)) {
                    card.uid = message.uid;
                    if (Number.isFinite(Card._uidCounter))
                        Card._uidCounter = Math.max(Card._uidCounter, message.uid);
                }
                // Place it in the same viewport coordinate system as the
                // guest's own overlay. Keep the hidden-hand path as fallback
                // for older layouts where the anchor has no measurable box.
                positionMoveStandInAtHand(card, player_op.hand);
                return startMoveFlight(message, card, player_op.hand, dest, true);
            }

            // The guest's own animation must use the exact UID. Falling back
            // to a same-name card can animate the wrong copy when a deck has
            // duplicates, making the guest's and opponent's cards appear to swap.
            let existing = null;
            if (typeof player_me !== "undefined" && player_me && player_me.hand) {
                if (Number.isSafeInteger(message.uid)) {
                    existing = player_me.hand.cards.find(item => item.uid === message.uid) || null;
                    if (!existing) return null;
                } else {
                    const candidates = player_me.hand.cards.filter(item =>
                        item && item.name === message.name &&
                        (!message.filename || item.filename === message.filename)
                    );
                    if (candidates.length === 1) existing = candidates[0];
                }
            }
            if (!existing || !existing.elem || existing.name !== message.name) return null;

            // Prefer a visual clone for a UID-addressable move. This prevents
            // the live hand card from reflowing or being reparented before the
            // authoritative snapshot, and matches the opponent-flight path.
            if (!Number.isSafeInteger(message.uid) || findMoveFlight(message.uid))
                return startMoveFlight(message, existing, player_me.hand, dest, false);
            const standIn = createGuestOwnMoveStandIn(existing);
            if (!standIn)
                return startMoveFlight(message, existing, player_me.hand, dest, false);
            return startMoveFlight(message, standIn, player_me.hand, dest, true);
        } catch (error) {
            // A failed cosmetic event must never interrupt the real snapshot.
            return null;
        }
    }

    // Start the guest's own board flight as soon as the play intent is sent.
    // The host remains authoritative: the matching move_hint later confirms
    // this same UID/destination, and a rejected snapshot rolls the prediction back.
    function predictGuestMoveForIntent(intent) {
        if (role() !== "guest" || !intent || intent.kind !== "play" ||
            !Number.isSafeInteger(intent.cardUid) || !player_me || !player_me.hand ||
            !Array.isArray(player_me.hand.cards) || !game || !game.onlineMatchContext)
            return null;

        const card = player_me.hand.cards.find(item => item && item.uid === intent.cardUid);
        if (!card || !card.elem || findMoveFlight(card.uid)) return null;

        const validRows = ["close", "ranged", "siege", "weather"];
        const rowName = intent.row || (validRows.includes(card.row) ? card.row : null);
        if (!validRows.includes(rowName)) return null;

        const seats = game.onlineMatchContext.seatUsers;
        if (!seats || !seats.me) return null;

        let destination = null;
        if (rowName === "weather") {
            destination = weather;
        } else if (intent.rowSideUserId) {
            destination = board.row.find(row =>
                getRowSideUserId(row) === intent.rowSideUserId &&
                rowTypeOf(row) === rowName
            ) || null;
        } else {
            destination = board.getRow(card, rowName, player_me);
        }
        if (!destination || (destination !== weather && !board.row.includes(destination)))
            return null;

        const rowIndex = destination === weather ? -1 : board.row.indexOf(destination);
        const message = {
            mover: "guest",
            moverUserId: seats.me,
            dest: destination === weather ? "weather" : 5 - rowIndex,
            destSideUserId: destination === weather ? null : getRowSideUserId(destination),
            destRowType: destination === weather ? null : rowTypeOf(destination),
            src: "hand",
            uid: card.uid,
            name: card.name,
            faction: card.faction,
            deck: card.faction,
            filename: card.filename,
            localPrediction: true
        };
        if (Number.isFinite(card.basePower)) message.basePower = card.basePower;
        if (Number.isFinite(card.power)) message.power = card.power;
        if (Number.isFinite(card.damage)) message.damage = card.damage;
        if (Number.isFinite(card.dynamicBonus)) message.dynamicBonus = card.dynamicBonus;

        const flight = handleMoveHint(message);
        return flight ? { uid: card.uid } : null;
    }

    function cancelGuestPredictedMove(prediction) {
        if (!prediction || !Number.isSafeInteger(prediction.uid)) return;
        const flight = findMoveFlight(prediction.uid);
        if (flight && flight.localPrediction) removeMoveFlight(flight);
    }

    function snapshotRejectsMove(mirrored, entry) {
        if (!entry || !Number.isSafeInteger(entry.uid) || !mirrored || !mirrored.state ||
            !Number.isSafeInteger(mirrored.seq) ||
            !Number.isSafeInteger(entry.baseSnapshotSeq) ||
            mirrored.seq <= entry.baseSnapshotSeq) return false;
        // A later snapshot can still describe a state that predates this card's
        // move_hint. Only a snapshot whose visual-event watermark includes the
        // flight may reject it while the UID remains in the source hand.
        if (Number.isSafeInteger(entry.eventSeq) &&
            (!Number.isSafeInteger(mirrored.eventSeq) || mirrored.eventSeq < entry.eventSeq))
            return false;

        const seats = mirrored.state.seatUsers || {};
        const sourceUserId = entry.moverUserId ||
            (entry.mover === "guest" ? seats.me : entry.mover === "host" ? seats.op : null);
        if (sourceUserId !== seats.me && sourceUserId !== seats.op) return false;
        if (!sourceUserId) return false;
        const privateSeats = mirrored.privateState && mirrored.privateState.seats;
        const sourceSeat = privateSeats && privateSeats[sourceUserId];
        const hand = sourceSeat && sourceSeat.handCards;
        return Array.isArray(hand) && hand.some(card => card && card.uid === entry.uid);
    }

    function snapshotContainsMove(mirrored, entry) {
        if (!entry || !Number.isSafeInteger(entry.uid) || !mirrored || !mirrored.state)
            return false;
        if (entry.dest === "weather")
            return (mirrored.state.weather || []).some(card => card && card.uid === entry.uid);
        if (entry.dest === "hand") {
            const seatId = mirrored.state.seatUsers && mirrored.state.seatUsers.me;
            const seats = mirrored.privateState && mirrored.privateState.seats;
            const seat = seats && seats[seatId];
            const hand = seat && seat.handCards;
            return Array.isArray(hand) && hand.some(card => card && card.uid === entry.uid);
        }

        let row = null;
        if (entry.destSideUserId && entry.destRowType) {
            row = (mirrored.state.rows || []).find(candidate =>
                candidate && candidate.sideUserId === entry.destSideUserId &&
                candidate.rowType === entry.destRowType
            ) || null;
        } else {
            // Compatibility fallback for snapshots from older payload versions.
            const index = Number(entry.dest);
            row = Number.isInteger(index) && mirrored.state.rows && mirrored.state.rows[index];
        }
        return Boolean(row && (
            (row.cards || []).some(card => card && card.uid === entry.uid) ||
            (row.special && row.special.uid === entry.uid)
        ));
    }

    function prepareMoveFlightsForSnapshot(mirrored) {
        const rejected = moveFlights.filter(entry =>
            !snapshotContainsMove(mirrored, entry) && snapshotRejectsMove(mirrored, entry)
        );
        rejected.forEach(entry => removeMoveFlight(entry));

        const matched = moveFlights.filter(entry => snapshotContainsMove(mirrored, entry));
        if (!matched.length) {
            window.GwentSkipFlipUids = null;
            return Promise.resolve();
        }
        return Promise.all(matched.map(entry => Promise.resolve(entry.promise).catch(() => {}))).then(() => {
            const skip = new Set(matched.filter(entry => entry.uid !== null).map(entry => entry.uid));
            matched.forEach(entry => removeMoveFlight(entry, true, true));
            window.GwentSkipFlipUids = skip;
        });
    }

    const pendingCardEffects = new Map();
    const cardEffectPlayback = new Map();

    function resolveGuestCardEffectContainer(location) {
        if (!location || typeof location !== "object") return null;
        if (location.kind === "weather")
            return typeof weather !== "undefined" ? weather : null;

        if (location.kind === "row") {
            if (!Array.isArray(board && board.row)) return null;
            return board.row.find(row =>
                row && rowTypeOf(row) === location.rowType &&
                getRowSideUserId(row) === location.sideUserId
            ) || null;
        }

        if (!["hand", "deck", "grave"].includes(location.kind)) return null;
        const seats = game && game.onlineMatchContext && game.onlineMatchContext.seatUsers;
        if (!seats) return null;
        const player = location.userId === seats.me ? player_me :
            location.userId === seats.op ? player_op : null;
        return player && player[location.kind] ? player[location.kind] : null;
    }

    function findGuestCardForEffect(uid, location) {
        // New events carry the host-side container identity. Never fall back to
        // a same-UID cache entry in another container: that can animate a stale
        // visual copy while a Spy/Medic/row transition is being reconciled.
        if (location && typeof location === "object") {
            const container = resolveGuestCardEffectContainer(location);
            if (!container) return null;
            if (container.special && container.special.uid === uid &&
                container.special.elem && container.special.elem.isConnected)
                return container.special;
            return (container.cards || []).find(item =>
                item && item.uid === uid && item.elem && item.elem.isConnected
            ) || null;
        }

        // Compatibility path for visual events sent by older clients.
        const containers = [];
        if (typeof player_me !== "undefined" && player_me)
            containers.push(player_me.hand, player_me.grave, player_me.deck);
        if (typeof player_op !== "undefined" && player_op)
            containers.push(player_op.hand, player_op.grave, player_op.deck);
        if (typeof weather !== "undefined" && weather) containers.push(weather);
        if (typeof board !== "undefined" && board && Array.isArray(board.row))
            containers.push(...board.row);

        for (const container of containers) {
            if (!container) continue;
            if (container.special && container.special.uid === uid &&
                container.special.elem && container.special.elem.isConnected)
                return container.special;
            const card = (container.cards || []).find(item =>
                item && item.uid === uid && item.elem && item.elem.isConnected
            );
            if (card) return card;
        }
        const cached = typeof ONLINE_CARD_CACHE !== "undefined"
            ? ONLINE_CARD_CACHE.get(uid) : null;
        return cached && cached.elem && cached.elem.isConnected ? cached : null;
    }

    function shouldDeferCardEffect(location) {
        if (!location || location.kind !== "row") return false;
        const row = resolveGuestCardEffectContainer(location);
        return Boolean(row && moveFlights.some(entry => entry && entry.rowDest === row));
    }

    function playGuestCardEffect(card, effect) {
        if (!card || !card.elem || !card.elem.isConnected ||
            typeof card.animate !== "function") return;
        const previous = cardEffectPlayback.get(effect.uid) || Promise.resolve();
        const next = previous.catch(() => {}).then(() =>
            card.animate(effect.name, effect.bFade !== false, effect.bExpand !== false)
        ).catch(() => {});
        cardEffectPlayback.set(effect.uid, next);
        next.then(() => {
            if (cardEffectPlayback.get(effect.uid) === next)
                cardEffectPlayback.delete(effect.uid);
        });
        return trackGuestVisualTask(effect.eventSeq, next);
    }


    function dispatchGuestVisualEvent(event) {
        if (role() !== "guest" || !event || !Number.isSafeInteger(event.seq)) return;
        const payload = event.payload && typeof event.payload === "object" ? event.payload : {};
        switch (event.kind) {
            case "card_effect":
                handleCardEffect(Object.assign({}, payload, { eventSeq: event.seq }));
                break;
            case "move_hint": {
                // Carry the visual-event watermark into the flight registry.
                // A snapshot generated before this event must never roll this
                // new flight back merely because its snapshot sequence is newer.
                const flight = handleMoveHint(Object.assign({}, payload, { eventSeq: event.seq }));
                if (flight) trackGuestVisualTask(event.seq, flight);
                break;
            }
            case "card_preview":
                handleCardPreview(payload);
                break;
            case "notification":
                if (typeof ui !== "undefined" && typeof ui.notification === "function")
                    ui.notification(payload.key, payload.duration || 1200);
                break;
        }
    }

    function handleCardEffect(message) {
        if (role() !== "guest" || !message || !Number.isSafeInteger(message.uid) ||
            typeof message.name !== "string") return;
        const location = message.location && typeof message.location === "object"
            ? Object.assign({}, message.location) : null;
        const card = findGuestCardForEffect(message.uid, location);
        if (card && card.elem && card.elem.isConnected && !shouldDeferCardEffect(location)) {
            playGuestCardEffect(card, Object.assign({}, message, { location: location }));
            return;
        }

        // Effects can arrive before the snapshot moves the real card between
        // containers, or while its placement flight is still rearranging a row.
        // Queue by UID + exact location and resolve after reconciliation.
        const pending = pendingCardEffects.get(message.uid) || [];
        pending.push({
            uid: message.uid,
            name: message.name,
            bFade: message.bFade,
            bExpand: message.bExpand,
            location: location,
            eventSeq: message.eventSeq,
            expiresAt: Date.now() + 10000
        });
        pendingCardEffects.set(message.uid, pending);
    }

    function flushPendingCardEffects() {
        const now = Date.now();
        for (const [uid, effects] of pendingCardEffects) {
            const valid = effects.filter(effect => effect.expiresAt > now);
            if (!valid.length) {
                pendingCardEffects.delete(uid);
                continue;
            }

            const ready = [];
            const waiting = [];
            valid.forEach(effect => {
                const card = findGuestCardForEffect(uid, effect.location);
                if (!card || !card.elem || !card.elem.isConnected ||
                    shouldDeferCardEffect(effect.location)) {
                    waiting.push(effect);
                    return;
                }
                ready.push({ card: card, effect: effect });
            });

            if (waiting.length) pendingCardEffects.set(uid, waiting);
            else pendingCardEffects.delete(uid);
            ready.forEach(entry => playGuestCardEffect(entry.card, entry.effect));
        }
    }

    function acknowledgeAppliedSnapshot(sequence) {
        if (Number.isSafeInteger(sequence) && sequence > 0)
            sendRaw({ t: "snapshot_ack", seq: sequence });
    }

    function applySnapshot(mirrored) {
        return waitForGuestVisualBarrier(mirrored.eventSeq).then(() =>
            prepareMoveFlightsForSnapshot(mirrored)
        ).then(() => {
        // move_hint flights have already completed behind the event barrier.
        // prepareMoveFlightsForSnapshot either commits their matching card
        // elements or rolls back a move rejected by this newer snapshot.
        if (typeof ui !== "undefined" && ui.previewCard) ui.cancel();
        return Promise.resolve(window.GwentRestoreOnlineMatch({
            room: online().getRoom(),
            sync: online().getMatchSync(),
            state: mirrored.state,
            privateState: mirrored.privateState,
            selections: online()._selections ? online()._selections() : []
        })).then(() => {
            // Some card effects target cards that do not exist in the guest's
            // current model until this snapshot creates them. Start those
            // deferred effects now, then wait for the same visual watermark
            // before enabling the next interaction.
            flushPendingCardEffects();
            return waitForGuestVisualBarrier(mirrored.eventSeq);
        }).then(() => {
            const localTurn = game.currPlayer === player_me;
            const canAct = localTurn && mirrored.state.canGuestAct === true;
            ui.enablePlayer(canAct);
            const pass = document.getElementById("pass-button");
            if (pass) pass.classList.toggle("noclick", !canAct);
            ["me", "op"].forEach(tag => {
                const player = tag === "me" ? player_me : player_op;
                const stats = document.getElementById("stats-" + tag);
                if (stats) stats.classList.toggle("current-turn", Boolean(player && player === game.currPlayer));
            });
            if (mirrored.state.finished && typeof GameState !== "undefined" &&
                game.state !== GameState.END_SCREEN) {
                Promise.resolve(game.endGame()).catch(error => online().reportError(error));
                acknowledgeAppliedSnapshot(mirrored.seq);
                return;
            }
            // The guest never runs startGame(), so its local state stays
            // CUSTOMIZE. Put it back into PLAYING, otherwise turn indicators and
            // other state-driven UI stay hidden for the whole match.
            if (!mirrored.state.finished && typeof GameState !== "undefined" &&
                game.state !== GameState.PLAYING) {
                game.setState(GameState.PLAYING);
            }
            game.updateTurnStatus();
            maybeGuestRedraw(mirrored.state);
            acknowledgeAppliedSnapshot(mirrored.seq);
        }).finally(() => {
            window.GwentSkipFlipUids = null;
        });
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
                swapped.push(card.uid !== undefined ? { name: card.name, uid: card.uid } : card.name);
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

    function resolveRemotePlayRow(player, card, rowName, requestedSideUserId) {
        if (rowName === "weather") return weather;
        if (!["close", "ranged", "siege"].includes(rowName))
            throw new Error("The selected row is invalid: " + rowName + ".");

        // Default rules remain player-relative (including Spy and Agile).
        const expected = board.getRow(card, rowName, player);
        if (!expected) throw new Error("The selected row is not available.");
        if (!requestedSideUserId) return expected;

        const seats = game && game.onlineMatchContext && game.onlineMatchContext.seatUsers;
        if (!seats || ![seats.me, seats.op].includes(requestedSideUserId))
            throw new Error("The selected row belongs to an unknown player.");

        // Resolve the clicked row from stable seat identity + row type rather
        // than assuming the host and guest share the same array index.
        const selected = board.row.find(row =>
            getRowSideUserId(row) === requestedSideUserId &&
            rowTypeOf(row) === rowName
        );
        if (!selected) throw new Error("The selected row is not available.");

        const playerUserId = userIdOf(player, seats);
        const isGlobalSpecial = card.faction === "special" &&
            ((typeof ncIsNC === "function" && ncIsNC(card)) ||
             (typeof swIsSW === "function" && swIsSW(card))) &&
            !(card.isDecoySwap && card.isDecoySwap());
        const canChooseAnyOwnRow = Boolean(
            game && game.pokerMode && card.isUnit && card.isUnit() &&
            !(card.abilities || []).includes("spy")
        );
        const canChooseSpecialSlot = Boolean(card.isSpecial && card.isSpecial());

        const isExpected = selected === expected;
        const isAllowedOwnChoice = requestedSideUserId === playerUserId &&
            (canChooseAnyOwnRow || canChooseSpecialSlot);
        if (!isExpected && !isGlobalSpecial && !isAllowedOwnChoice)
            throw new Error("The selected row is not a legal destination for this card.");

        return selected;
    }

    class GwentRemoteController {
        constructor(player, userId, gameInstance) {
            this.player = player;
            this.userId = userId;
            this.game = gameInstance || (typeof game !== "undefined" ? game : null);
            this.pending = null;
            this.redrawWaiter = null;
            this.scoiataelWaiter = null;
            this.choiceWaiter = null;
            this.activeAction = null;
            this.actionCounter = 0;
        }

        reset() {
            if (this.pending) {
                if (typeof this.pending.reject === "function") this.pending.reject(new Error("The remote match was reset."));
                else if (typeof this.pending.resolve === "function") this.pending.resolve(null);
            }
            this.pending = null;
            this.redrawWaiter = null;
            this.scoiataelWaiter = null;
            this.choiceWaiter = null;
            this.activeAction = null;
        }

        cancel() { this.reset(); }

        requestRedraw(cards, limit) {
            // For simultaneous redraw: host calls this, then sends redraw_start to guest
            // This returns a promise that resolves when guest sends their redraw intent
            return new Promise(resolve => {
                this.redrawWaiter = { resolve: resolve, limit: limit, cards: (cards || []).map(card => ({ name: card.name, uid: card.uid })) };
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

        describeContainer(container) {
            if (!container) return null;
            const seats = game.onlineMatchContext.seatUsers;
            const players = [
                { userId: seats.me, player: player_me },
                { userId: seats.op, player: player_op }
            ];
            for (const entry of players) {
                if (container === entry.player.hand) return { kind: "hand", userId: entry.userId };
                if (container === entry.player.deck) return { kind: "deck", userId: entry.userId };
                if (container === entry.player.grave) return { kind: "grave", userId: entry.userId };
            }
            if (typeof weather !== "undefined" && container === weather) return { kind: "weather" };
            const index = board.row.indexOf(container);
            if (index >= 0) {
                return {
                    kind: "row",
                    rowType: rowTypeOf(container),
                    sideUserId: index < 3 ? seats.op : seats.me
                };
            }
            return null;
        }

        waitForChoice() {
            return new Promise(resolve => { this.choiceWaiter = { resolve: resolve }; });
        }

        async chooseFromContainer(container, count, action, predicate) {
            const candidates = [];
            (container.cards || []).forEach((card, index) => {
                if (predicate && !predicate(card)) return;
                candidates.push({ name: card.name, uid: card.uid, index: index });
            });
            if (!candidates.length) return;
            const wanted = Math.max(1, Math.min(count || 1, candidates.length));
            this.actionCounter += 1;
            sendRaw({
                t: "carousel_request",
                ids: this.actionCounter,
                count: wanted,
                container: this.describeContainer(container),
                cards: candidates.map(candidate => ({ name: candidate.name, uid: candidate.uid }))
            });
            const picks = await this.waitForChoice();
            const picked = Array.isArray(picks) ? picks.slice(0, wanted) : [];
            const used = new Set();
            // Some actions (e.g. view-only carousels) use the Carousel as
            // `this`; there is no carousel on the host for remote choices, so
            // provide a harmless stand-in.
            const context = { cancel() {}, exit() {}, container: container };
            for (const pickedCard of picked) {
                const hit = candidates.find(candidate =>
                    !used.has(candidate.index) &&
                    (pickedCard && typeof pickedCard === "object" && pickedCard.uid !== undefined
                        ? candidate.uid === pickedCard.uid
                        : candidate.name === (typeof pickedCard === "string" ? pickedCard : pickedCard?.name))
                );
                if (!hit) continue;
                used.add(hit.index);
                await action.call(context, container, hit.index);
            }
        }

        async chooseRow(card, rows) {
            const options = (rows || []).filter(Boolean);
            if (options.length <= 1) return options[0] || null;
            const types = options.map(row => rowTypeOf(row));
            this.actionCounter += 1;
            sendRaw({
                t: "row_request",
                ids: this.actionCounter,
                cardName: card ? card.name : "",
                rows: types
            });
            const choice = await this.waitForChoice();
            const index = types.indexOf(choice);
            return options[index >= 0 ? index : 0];
        }

        async chooseOption(yes, no, yesName, noName, title, description) {            this.actionCounter += 1;
            sendRaw({
                t: "popup_request",
                ids: this.actionCounter,
                yesName: yesName,
                noName: noName,
                title: title,
                description: description
            });
            const choice = await this.waitForChoice();
            if (choice === "yes" && typeof yes === "function") return yes();
            if (choice === "no" && typeof no === "function") return no();
        }

        async startTurn(player, runId = this.game && this.game.runId) {
            if (role() !== "host") return;
            // Keep the host authoritative. Invalid or stale actions are rejected
            // locally and the guest receives a fresh snapshot so the same turn
            // can be retried without accidentally passing the round.
            while (this.game && this.game.isCurrentRun(runId) && this.game.currPlayer === player) {
                setGuestInputReady(true);
                const intentPromise = this.waitForIntent();
                const snapshotSequence = pushSnapshotImmediate();
                const synchronized = await snapshotAckTracker.wait(snapshotSequence);
                if (!synchronized) {
                    this.cancel();
                    if (online()) online().reportError(new Error(
                        "The opponent did not confirm the latest board state. The match has been paused to prevent desynchronization."
                    ));
                    return;
                }
                const intent = await intentPromise;
                if (!intent) return;
                try {
                    await this.applyIntent(player, intent);
                    pushSnapshot();
                    return;
                } catch (error) {
                    if (online()) online().reportError(new Error(
                        "The opponent's move was not accepted. The board has been resynchronized; ask them to try again. " +
                        (error && error.message ? error.message : "")
                    ));
                    pushSnapshotImmediate();
                }
            }
        }

        waitForIntent() {
            if (this.pending) {
                if (typeof this.pending.reject === "function") this.pending.reject(new Error("The remote action was replaced."));
                else if (typeof this.pending.resolve === "function") this.pending.resolve(null);
            }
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
            this.activeAction = intent.kind;
            try {
                await this.applyIntentInner(player, intent);
            } finally {
                this.activeAction = null;
                this.choiceWaiter = null;
            }
        }

        async applyIntentInner(player, intent) {
            switch (intent.kind) {
                case "pass":
                    await player.passRound(this.game.runId);
                    break;
                case "leader":
                    await player.activateLeader(this.game.runId);
                    break;
                case "play": {
                    const card = player.hand.cards.find(item =>
                        intent.cardUid !== undefined ? item.uid === intent.cardUid : item.name === intent.cardName
                    );
                    if (!card) throw new Error("The remote card is not in the hand: " + intent.cardName + ".");
                    const abil = card.abilities || [];
                    if (card.faction === "special" && abil.includes("scorch")) {
                        await player.playScorch(card);
                    } else if (card.faction === "special" && abil.includes("cyber_scorch") && typeof cyberScorch === "function") {
                        await player.playCardAction(card, async () => {
                            await cyberScorch(card);
                            await board.toGrave(card, player.hand);
                        });
                    } else if (intent.row && typeof player.playCardToRow === "function") {
                        const targetRow = resolveRemotePlayRow(
                            player, card, intent.row, intent.rowSideUserId
                        );
                        await player.playCardToRow(card, targetRow);
                    } else if (card.row === "agile" && typeof player.playCardToRow === "function") {
                        // An agile card must never silently default to Close
                        // when the guest's row selection was not included in
                        // the intent. Ask the guest to choose between its two
                        // legal destinations on the mirrored board.
                        const rows = [
                            resolveRemotePlayRow(player, card, "close"),
                            resolveRemotePlayRow(player, card, "ranged")
                        ];
                        const selected = await this.chooseRow(card, rows);
                        if (!selected) throw new Error("No valid row was selected for the agile card.");
                        await player.playCardToRow(card, selected);
                    } else if (["close", "ranged", "siege"].includes(card.row) &&
                        typeof player.playCardToRow === "function") {
                        // Fixed-row cards also use an explicit player-relative
                        // destination instead of relying on card.holder defaults.
                        const targetRow = resolveRemotePlayRow(player, card, card.row);
                        await player.playCardToRow(card, targetRow);
                    } else if (card.row === "weather" && typeof player.playCardToRow === "function") {
                        await player.playCardToRow(card, weather);
                    } else {
                        await player.playCard(card);
                    }
                    break;
                }
                case "decoy": {
                    const pCard = player.hand.cards.find(item =>
                        intent.cardUid !== undefined ? item.uid === intent.cardUid : item.name === intent.cardName
                    );
                    if (!pCard) throw new Error("The remote card is not in the hand: " + intent.cardName + ".");
                    const sideRows = typeof ncSideRows === "function" ? ncSideRows(player) : board.row.slice(0, 3);
                    const targetMatches = card => intent.targetUid !== undefined
                        ? card.uid === intent.targetUid
                        : card.name === intent.targetName;
                    const targetRow = sideRows.find(r =>
                        (!intent.row || rowTypeOf(r) === intent.row) && r.cards.some(targetMatches)
                    );
                    const targetCard = targetRow && targetRow.cards.find(targetMatches);
                    if (!targetRow || !targetCard) throw new Error("The remote target card is not on the board: " + intent.targetName + ".");
                    if (!pCard.isDecoySwap || !pCard.isDecoySwap())
                        throw new Error("The selected card is not a Decoy-style special.");
                    const isDecoy = pCard.isDecoy();
                    const ownRows = player === player_me ? board.row.slice(3) : board.row.slice(0, 3);
                    if (!ownRows.includes(targetRow) || !targetCard.isUnit() ||
                        !isDecoy && targetCard.isResurrectableUnit && !targetCard.isResurrectableUnit() &&
                        !targetCard.abilities.includes("spy"))
                        throw new Error("The selected target is not a valid unit on your side.");
                    await player.playCardAction(pCard, async () => {
                        targetCard.holder = player;
                        targetCard.owner = player;
                        targetCard.fromMedic = false;
                        await board.moveTo(targetCard, player.hand, targetRow);
                        // Every swap (classic Decoy, Take Control, Mind Trick)
                        // leaves its own card on the board and only sends it to
                        // the graveyard when the round is cleared. Suppress the
                        // entry ability so it cannot ask for a target again.
                        const placed = pCard.placed;
                        pCard.placed = [];
                        try {
                            await board.moveTo(pCard, targetRow, player.hand);
                        } finally {
                            pCard.placed = placed;
                        }
                    });
                    break;
                }
                default:
                    throw new Error("Unknown remote action.");
            }
        }

        handleIntent(intent) {
            if (intent && !["carousel_pick", "choice", "row_choice", "redraw", "scoiatael_choice"].includes(intent.kind))
                setGuestInputReady(false);
            if (intent && (intent.kind === "carousel_pick" || intent.kind === "choice" || intent.kind === "row_choice")) {
                if (!this.choiceWaiter) return false;
                const waiter = this.choiceWaiter;
                this.choiceWaiter = null;
                waiter.resolve(intent.kind === "choice" || intent.kind === "row_choice" ? intent.choice : intent.picks);
                return true;
            }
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
            setGuestInputReady(false);
            // Do not open the first redraw/turn until the guest has restored the
            // initial hand and acknowledged the same authoritative state.
            return publishSnapshotAndWait().then(ready => {
                if (!ready) throw new Error("The opponent did not confirm the initial game state.");
            });
        },
        commitCurrentEngineTransition(context, actionId) {
            if (role() !== "host") return Promise.resolve();
            setGuestInputReady(false);
            // Turn transitions are lockstep: the next player is not released
            // until the other browser has applied this committed snapshot.
            return publishSnapshotAndWait().then(ready => {
                if (!ready) throw new Error("The opponent did not confirm the latest game state.");
            });
        },
        attachRemoteController(userId, controller, context) {
            // The host already owns the controller. On the guest the restored
            // player_op is the host and needs no local turn loop.
        },
        rejectAction(error) { return Promise.resolve(); },
        handleMessage(message) {
            if (!message) return false;
            if (message.t === "snapshot_ack" && role() === "host") {
                if (Number.isSafeInteger(message.seq) && message.seq <= snapshotSeq)
                    snapshotAckTracker.acknowledge(message.seq);
                return true;
            }
            if (message.t === "visual_event" && role() === "guest") {
                enqueueGuestVisualEvent(message);
                return true;
            }
            if (message.t === "snapshot" && role() === "guest" && message.state) {
                guestApply({
                    state: message.state,
                    privateState: message.privateState,
                    seq: message.seq,
                    eventSeq: message.eventSeq
                });
                return true;
            }
            if (message.t === "intent" && role() === "host") {
                const controller = player_op && player_op.controller;
                if (controller && typeof controller.handleIntent === "function")
                    controller.handleIntent(message.intent);
                return true;
            }
            if (message.t === "carousel_request" && role() === "guest") {
                guestCarousel(message);
                return true;
            }
            if (message.t === "popup_request" && role() === "guest") {
                guestPopup(message);
                return true;
            }
            if (message.t === "row_request" && role() === "guest") {
                guestRowChoice(message);
                return true;
            }
            if (message.t === "redraw_start" && role() === "guest") {
                handleGuestRedrawStart(message.myLimit, message.theirLimit);
                return true;
            }
            if (message.t === "move_hint") {
                handleMoveHint(message);
                return true;
            }
            if (message.t === "card_fx" && role() === "guest") {
                handleCardEffect(message);
                return true;
            }
            if (message.t === "card_preview" && role() === "guest") {
                handleCardPreview(message);
                return true;
            }
            if (message.t === "notify" && role() === "guest") {
                if (typeof ui !== "undefined" && typeof ui.notification === "function")
                    ui.notification(message.key, message.duration || 900);
                return true;
            }
            return false;
        },
        sendIntent(intent) {
            // Give the host an explicit semantic target even when a caller
            // submits a fixed-row card without going through the row click.
            const outgoing = intent && typeof intent === "object"
                ? Object.assign({}, intent) : intent;
            if (role() === "guest" && outgoing && outgoing.kind === "play") {
                const card = player_me && player_me.hand && player_me.hand.cards.find(item =>
                    Number.isSafeInteger(outgoing.cardUid) ? item.uid === outgoing.cardUid : item.name === outgoing.cardName
                );
                if (card) {
                    if (!outgoing.row && ["close", "ranged", "siege", "weather"].includes(card.row))
                        outgoing.row = card.row;
                    if (outgoing.row && outgoing.row !== "weather" && !outgoing.rowSideUserId) {
                        const selected = board.getRow(card, outgoing.row, player_me);
                        outgoing.rowSideUserId = getRowSideUserId(selected);
                    }
                }
            }
            // In the guest's browser, the host-authoritative engine does not
            // execute UI preview code. Render the same card/leader preview here.
            guestPreviewForIntent(outgoing);
            // Show the guest's own flight immediately without changing game state.
            const predictedMove = predictGuestMoveForIntent(outgoing);
            const sent = sendRaw({ t: "intent", intent: outgoing });
            // Do not lock the guest's controls if the DataChannel is already
            // closed: otherwise a failed send leaves the local game unusable.
            if (!sent) {
                cancelGuestPredictedMove(predictedMove);
                if (online()) online().reportError(new Error("The connection is unavailable. Reconnect before making a move."));
                return false;
            }
            // Keep the intended preview visible while the host processes the
            // move. The authoritative card_preview close event ends it.
            if (intent && intent.kind !== "redraw" && intent.kind !== "scoiatael_choice" &&
                role() === "guest" && typeof ui !== "undefined") {
                ui.enablePlayer(false);
                const pass = document.getElementById("pass-button");
                if (pass) pass.classList.add("noclick");
            }
            return true;
        },
        sendRedrawStart(myLimit, theirLimit) {
            sendRaw({ t: "redraw_start", myLimit: myLimit, theirLimit: theirLimit });
        },
        forwardNotification: forwardNotification,
        sendCardEffect: sendCardEffect,
        sendCardPreview: sendCardPreview,
        // Clears pending synchronisation state when a match is left. Called for
        // both hosts and guests so a new match never inherits an old seq/queue.
        reset() {
            pushPending = false;
            if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
            snapshotAckTracker.reset();
            guestInputReady = false;
            snapshotSeq = 0;
            resetGuestVisualStream();
            lastAppliedSeq = -1;
            applyGeneration += 1;
            pendingGuestSnapshot = null;
            guestApplyScheduled = false;
            applyChain = Promise.resolve();
            lastRedrawKey = "";
            guestRedrawPromise = null;
            pendingCardEffects.clear();
            cardEffectPlayback.clear();
            clearGuestActionPreviewTimer();
            moveFlights.slice().forEach(entry => removeMoveFlight(entry));
            window.GwentSkipFlipUids = null;
            if (typeof Carousel !== "undefined" && Carousel.curr) Carousel.curr.cancel();
        },
        pushSnapshot: pushSnapshot,
        pushSnapshotImmediate: pushSnapshotImmediate,
        publishSnapshotAndWait: publishSnapshotAndWait,
        setGuestInputReady: setGuestInputReady,
        hasPendingMoveFlightForRow(row) {
            return moveFlights.some(entry => entry.rowDest === row);
        },
        getRowSideUserId: getRowSideUserId,
        sendMoveHint: sendMoveHint,
        commitMoveHint: commitMoveHint,
        getVisualStreamState() {
            return {
                sent: hostVisualEventLedger.sent,
                committed: hostVisualEventLedger.committed,
                received: guestVisualEventQueue.sequence,
                activeTasks: guestVisualTasks.size
            };
        }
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
        api.pushSnapshotImmediate = sync.pushSnapshotImmediate;
        window.GwentRemoteController = GwentRemoteController;
        window.GwentOnlineMatch = sync;
    }

    if (window.GwentOnline) install();
    else document.addEventListener("DOMContentLoaded", install);
})();
