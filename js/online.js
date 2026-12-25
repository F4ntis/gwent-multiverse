// js/online.js
// Peer-to-peer online lobby for Gwent Multiverse.
//
// GitHub Pages is a static host, so WebRTC connections are signalled through
// the public PeerJS broker: only the tiny SDP/ICE handshake passes through it,
// all game traffic goes directly between the two browsers over a DataChannel.
// This file owns the room lifecycle, the invite code/link and the deck
// handshake. The engine snapshot synchronisation lives in the next layer.
(function () {
    "use strict";

    const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const CODE_LENGTH = 6;
    const PEER_PREFIX = "gwentmultiverse-";
    // Version 6 adds semantic row-side IDs to play intents and row metadata to snapshots.
    const PROTOCOL_VERSION = 6;

    const state = {
        peer: null,
        conn: null,
        role: null, // "host" | "guest"
        room: null,
        selections: new Map(),
        hostSelection: null,
        guestSelection: null,
        showJoin: false,
        pendingHostStart: false,
        connectTimer: null,
        protocolMismatch: false
    };

    function $(id) { return document.getElementById(id); }

    function randomCode() {
        let code = "";
        const values = new Uint32Array(CODE_LENGTH);
        if (window.crypto && window.crypto.getRandomValues) {
            window.crypto.getRandomValues(values);
            for (let i = 0; i < CODE_LENGTH; i++)
                code += CODE_ALPHABET[values[i] % CODE_ALPHABET.length];
        } else {
            for (let i = 0; i < CODE_LENGTH; i++)
                code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
        }
        return code;
    }

    function normalizeCode(raw) {
        if (!raw) return "";
        let value = String(raw).trim();
        const hashMatch = value.match(/[#?&]room=([^&]+)/i);
        if (hashMatch) {
            try { value = decodeURIComponent(hashMatch[1]); }
            catch (error) { return ""; }
        }
        value = value.replace(/^.*\//, "").replace(/[^a-z0-9]/gi, "").toUpperCase();
        if (value.startsWith("GWENTMULTIVERSE")) value = value.slice("GWENTMULTIVERSE".length);
        return value.slice(0, CODE_LENGTH);
    }

    function inviteLink(code) {
        if (!code) return "";
        const base = window.location.href.split("#")[0];
        return base + "#room=" + code;
    }

    function feedback(message, kind) {
        const el = $("online-feedback");
        if (!el) return;
        el.textContent = message;
        el.dataset.kind = kind || "info";
        el.classList.toggle("hide", !message);
        // Trigger reflow to restart animation
        if (message) {
            el.style.animation = "none";
            el.offsetHeight; // force reflow
            el.style.animation = "";
        }
    }

    function deckStatus(message, kind) {
        const el = $("online-deck-selection-status");
        if (!el) return;
        el.textContent = message;
        el.dataset.kind = kind || "info";
        el.classList.toggle("hide", !message);
    }

    function setStatus(status) {
        if (!state.room) return;
        state.room.status = status;
        if (status === "paired") {
            state.room.host_user_id = state.room.hostUserId;
            state.room.guest_user_id = state.room.guestUserId;
            state.room.game_mode = state.room.mode;
        }
        render();
    }

    function createRoom(role) {
        const localId = (role === "host" ? "host-" : "guest-") +
            Math.random().toString(36).slice(2, 10);
        return {
            mode: "classic",
            game_mode: "classic",
            visibility: "private",
            status: "connecting",
            userId: localId,
            hostUserId: role === "host" ? localId : null,
            guestUserId: role === "guest" ? localId : null,
            host_user_id: role === "host" ? localId : null,
            guest_user_id: role === "guest" ? localId : null,
            code: null
        };
    }

    function clearConnectTimer() {
        if (state.connectTimer) {
            clearTimeout(state.connectTimer);
            state.connectTimer = null;
        }
    }

    function send(message) {
        if (!state.conn || !state.conn.open) return false;
        try {
            state.conn.send(Object.assign({ v: PROTOCOL_VERSION }, message));
            return true;
        } catch (error) {
            reportError(error);
            return false;
        }
    }

    function broadcastSelections() {
        if (!state.room) return;
        const selection = state.room.userId === state.room.hostUserId
            ? state.hostSelection
            : state.guestSelection;
        if (selection) send({ t: "selection", userId: state.room.userId, selection: selection });
    }

    function handleMessage(message) {
        if (!message) return;
        if (message.v !== PROTOCOL_VERSION) {
            state.protocolMismatch = true;
            feedback("The two players are using different game versions. Reload the page on both devices, then reconnect.", "error");
            if (state.conn) {
                try { state.conn.close(); } catch (error) { /* ignore */ }
            }
            return;
        }
        if ((message.t === "snapshot" || message.t === "snapshot_ack" || message.t === "intent" || message.t === "redraw_start" ||
             message.t === "carousel_request" || message.t === "popup_request" || message.t === "row_request" ||
             message.t === "notify" || message.t === "move_hint" || message.t === "card_fx" ||
             message.t === "card_preview" || message.t === "visual_event") &&
            window.GwentOnlineMatch && window.GwentOnlineMatch.handleMessage(message))
            return;
        switch (message.t) {
            case "welcome":
                if (state.role !== "guest") return;
                clearConnectTimer();
                state.room.hostUserId = message.hostUserId;
                state.room.host_user_id = message.hostUserId;
                state.room.guestUserId = message.guestUserId;
                state.room.guest_user_id = message.guestUserId;
                state.room.userId = message.guestUserId;
                state.room.code = message.code;
                setStatus("paired");
                feedback("Connected to the host.", "success");
                // The host can assign a fresh seat ID after reconnecting.
                // Re-publish a saved deck under that authoritative ID.
                broadcastSelections();
                break;
            case "selection":
                if (!state.room || !message.userId ||
                    (message.userId !== state.room.hostUserId && message.userId !== state.room.guestUserId)) return;
                state.selections.set(message.userId, message.selection || null);
                if (message.userId === state.room.hostUserId) state.hostSelection = message.selection || null;
                if (message.userId === state.room.guestUserId) state.guestSelection = message.selection || null;
                render();
                maybeStartPending();
                break;
            case "start":
                if (state.role !== "guest") return;
                (Array.isArray(message.selections) ? message.selections : []).forEach(entry => {
                    if (!entry || !entry.userId || !entry.selection) return;
                    state.selections.set(entry.userId, entry.selection);
                    if (entry.userId === state.room.hostUserId) state.hostSelection = entry.selection;
                    if (entry.userId === state.room.guestUserId) state.guestSelection = entry.selection;
                });
                render();
                feedback("Match starting. Waiting for the game state…", "info");
                showConnectionProgress(4);
                break;
            case "scoiatael_prompt":
                if (state.role !== "guest") return;
                if (typeof ui !== "undefined" && typeof ui.popup === "function") {
                    ui.popup("Go First", () => sendIntent({ kind: "scoiatael_choice", choice: "me" }), "Let Opponent Start", () => sendIntent({ kind: "scoiatael_choice", choice: "opponent" }), "Would you like to go first?", "The Scoia'tael faction perk allows you to decide who will get to go first.", 0.55);
                }
                break;
            case "bye":
                if (abandonOnlineMatch()) break;
                if (state.role === "host") {
                    // Keep the host Peer and room alive so the guest can reconnect
                    // with the same code after leaving the lobby.
                    if (state.conn) {
                        try { state.conn.close(); } catch (error) { /* ignore */ }
                    }
                    feedback("The other player left. Your room is still open.", "info");
                } else {
                    disconnect(false);
                    feedback("The host closed the room. You can join again with a new invite.", "error");
                }
                break;
            default:
                break;
        }
    }

    function attachConnection(conn) {
        clearConnectTimer();
        state.conn = conn;
        state.protocolMismatch = false;
        state.connectTimer = setTimeout(() => {
            if (state.conn !== conn) return;
            const channelOpened = Boolean(conn.open);
            clearConnectTimer();
            state.conn = null;
            try { conn.close(); } catch (error) { /* ignore */ }
            if (state.room) setStatus("waiting");
            feedback(
                channelOpened
                    ? "The room handshake was not completed. Both players should refresh the game and reconnect."
                    : "Connection handshake timed out. Check your internet and try reconnecting.",
                "error"
            );
            hideConnectionProgress();
            render();
        }, 25000);

        conn.on("open", () => {
            if (state.role === "host") clearConnectTimer();
            if (state.conn !== conn || !state.room) {
                try { conn.close(); } catch (error) { /* ignore */ }
                return;
            }
            setStatus("paired");
            feedback("Connected. Choose your deck to get ready.", "success");
            if (state.role === "host") {
                send({
                    t: "welcome",
                    hostUserId: state.room.hostUserId,
                    guestUserId: state.room.guestUserId,
                    code: state.room.code
                });
                broadcastSelections();
            } else {
                send({ t: "hello", userId: state.room.userId });
            }
            showConnectionProgress(4);
            setTimeout(hideConnectionProgress, 1200);
            const panel = $("online-panel");
            if (panel) {
                panel.classList.add("connected");
                setTimeout(() => panel.classList.remove("connected"), 800);
            }
            render();
        });
        conn.on("data", handleMessage);
        conn.on("close", () => {
            clearConnectTimer();
            if (state.conn !== conn) return;
            state.conn = null;
            state.pendingHostStart = false;
            const wasHost = state.role === "host";
            const protocolMismatch = state.protocolMismatch;
            state.protocolMismatch = false;
            if (wasHost && state.room) {
                const departedId = state.room.guestUserId;
                if (departedId) state.selections.delete(departedId);
                state.guestSelection = null;
                state.room.guestUserId = null;
                state.room.guest_user_id = null;
            }
            if (state.room) setStatus("waiting");
            const panel = $("online-panel");
            if (panel) panel.classList.remove("connected", "starting-match");
            hideConnectionProgress();
            feedback(
                protocolMismatch
                    ? "The two players are using different game versions. Refresh both devices, then reconnect."
                    : wasHost
                        ? "Opponent disconnected. The room remains open for them to rejoin."
                        : "Connection lost. Reconnect to return to the same room.",
                "error"
            );
            render();
            if (abandonOnlineMatch()) return;
        });
        conn.on("error", error => {
            reportError(error);
            if (!conn.open) {
                try { conn.close(); } catch (closeError) { /* ignore */ }
            }
        });
    }
    function makePeer(id) {
        if (typeof window.Peer !== "function") {
            feedback("The PeerJS library did not load. Check your connection and reload.", "error");
            return null;
        }
        try {
            return new window.Peer(id, { debug: 0 });
        } catch (error) {
            reportError(error);
            return null;
        }
    }

    function hostRoom() {
        if (state.peer) return;
        state.role = "host";
        state.room = createRoom("host");
        render();
        showConnectionProgress(1);
        feedback("Creating room…", "info");
        const panel = $("online-panel");
        if (panel) panel.classList.add("connecting");
        const code = randomCode();
        const peer = makePeer(PEER_PREFIX + code);
        if (!peer) {
            if (panel) panel.classList.remove("connecting");
            hideConnectionProgress();
            return;
        }
        state.peer = peer;
        
        // Connection timeout
        const connectTimeout = setTimeout(() => {
            if (state.peer && !state.conn) {
                feedback("Connection timed out. Check your internet and try again.", "error");
                disconnect(false);
            }
        }, 30000);
        
        peer.on("open", () => {
            clearTimeout(connectTimeout);
            state.room.code = code;
            setStatus("waiting");
            showConnectionProgress(2);
            feedback("Room created. Share the code or invite link.", "success");
            if (panel) panel.classList.remove("connecting");
            render();
        });
        peer.on("connection", conn => {
            if (state.conn && state.conn.open) {
                try { conn.close(); } catch (error) { /* ignore */ }
                return;
            }
            if (state.conn) {
                try { state.conn.close(); } catch (error) { /* ignore */ }
                state.conn = null;
            }
            if (state.room.guestUserId) state.selections.delete(state.room.guestUserId);
            state.guestSelection = null;
            state.pendingHostStart = false;
            state.room.guestUserId = "guest-" + Math.random().toString(36).slice(2, 10);
            state.room.guest_user_id = state.room.guestUserId;
            showConnectionProgress(3);
            attachConnection(conn);
        });
        peer.on("error", handlePeerError);
        peer.on("disconnected", () => {
            if (state.peer && !state.peer.destroyed) state.peer.reconnect();
        });
    }

    function joinRoom(rawCode) {
        if (state.peer) return;
        const code = normalizeCode(rawCode);
        if (code.length !== CODE_LENGTH) {
            feedback("Enter the 6-character room code from your friend.", "error");
            return;
        }
        state.role = "guest";
        state.room = createRoom("guest");
        state.room.code = code;
        render();
        showConnectionProgress(1);
        feedback("Connecting…", "info");
        const panel = $("online-panel");
        if (panel) panel.classList.add("connecting");
        const peer = makePeer();
        if (!peer) {
            if (panel) panel.classList.remove("connecting");
            hideConnectionProgress();
            return;
        }
        state.peer = peer;
        
        // Connection timeout
        const connectTimeout = setTimeout(() => {
            if (state.peer && !state.conn) {
                feedback("Connection timed out. Check the room code and your internet.", "error");
                disconnect(false);
            }
        }, 30000);
        
        peer.on("open", () => {
            clearTimeout(connectTimeout);
            showConnectionProgress(2);
            const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
            attachConnection(conn);
        });
        peer.on("error", handlePeerError);
        peer.on("disconnected", () => {
            if (state.peer === peer && !peer.destroyed) {
                try { peer.reconnect(); } catch (error) { reportError(error); }
            }
        });
    }

    function reconnectGuest() {
        if (!state.room || state.role !== "guest" || !state.peer || state.conn) return;
        const peer = state.peer;
        const code = state.room.code;
        if (!code) {
            feedback("This room no longer has a valid code. Join again with your friend's code.", "error");
            return;
        }
        state.room.status = "connecting";
        render();
        showConnectionProgress(2);
        feedback("Reconnecting to your room…", "info");
        if (peer.disconnected || !peer.open) {
            clearConnectTimer();
            state.connectTimer = setTimeout(() => {
                if (state.peer !== peer || state.conn) return;
                clearConnectTimer();
                if (state.room) setStatus("waiting");
                feedback("Could not reconnect to the room. Check your internet and try again.", "error");
                hideConnectionProgress();
                render();
            }, 25000);
            try { peer.reconnect(); }
            catch (error) {
                clearConnectTimer();
                if (state.room) setStatus("waiting");
                feedback("Could not restore the room connection. Close the room and join again.", "error");
                hideConnectionProgress();
                render();
            }
            return;
        }
        try {
            attachConnection(peer.connect(PEER_PREFIX + code, { reliable: true }));
        } catch (error) {
            feedback("Could not reconnect. Check your connection and try again.", "error");
            hideConnectionProgress();
        }
    }

    function handlePeerError(error) {
        const type = error && error.type;
        if (type === "peer-unavailable") {
            feedback("No room found with that code. Ask your friend to check it.", "error");
            disconnect(false);
            return;
        }
        if (type === "unavailable-id") {
            feedback("That room code is already in use. Try creating the room again.", "error");
            disconnect(false);
            return;
        }
        const message = (error && error.message) || "The connection failed.";
        reportError(error);
        if (state.conn && state.conn.open) {
            feedback("Connection warning: " + message, "error");
            return;
        }
        disconnect(false);
        feedback(message + " You can try again.", "error");
    }

    // If the peer disappears while a match is running, the local player must
    // not be left on a frozen board. Returns true when it handled the match.
    function abandonOnlineMatch() {
        if (typeof game !== "undefined" && game && game.onlineMatchContext &&
            typeof game.leaveOnlineMatch === "function") {
            game.leaveOnlineMatch();
            return true;
        }
        return false;
    }

    function disconnect(closeScreen) {
        clearConnectTimer();
        const conn = state.conn;
        const peer = state.peer;
        if (conn) {
            try { conn.send(Object.assign({ v: PROTOCOL_VERSION }, { t: "bye" })); } catch (error) { /* ignore */ }
        }
        state.conn = null;
        state.peer = null;
        state.protocolMismatch = false;
        if (conn) {
            try { conn.close(); } catch (error) { /* ignore */ }
        }
        if (peer) {
            try { peer.destroy(); } catch (error) { /* ignore */ }
        }
        state.role = null;
        state.room = null;
        state.selections.clear();
        state.hostSelection = null;
        state.guestSelection = null;
        state.showJoin = false;
        state.pendingHostStart = false;
        deckStatus("", "info");
        feedback("", "info");
        hideConnectionProgress();
        render();
        if (closeScreen) hideOnlineScreen();
    }

    function showConnectionProgress(step) {
        const el = $("online-connection-progress");
        if (!el) return;
        el.classList.add("visible");
        el.className = "visible step-" + step;
        const steps = el.querySelectorAll(".progress-step");
        steps.forEach((s, i) => {
            const n = i + 1;
            s.classList.toggle("active", n === step);
            s.classList.toggle("complete", n < step);
        });
    }

    function hideConnectionProgress() {
        const el = $("online-connection-progress");
        if (!el) return;
        el.classList.remove("visible");
        setTimeout(() => {
            if (!el.classList.contains("visible")) {
                el.className = "";
                el.querySelectorAll(".progress-step").forEach(s => {
                    s.classList.remove("active", "complete");
                });
            }
        }, 400);
    }

    function maybeStartPending() {
        if (!state.pendingHostStart) return;
        if (!canHostStart()) return;
        startMatch();
    }

    function canHostStart() {
        return Boolean(
            state.role === "host" &&
            state.room && state.room.status === "paired" &&
            state.room.hostUserId && state.room.guestUserId &&
            state.hostSelection && state.guestSelection
        );
    }

    function startMatch() {
        if (!canHostStart()) return;
        const selections = [
            { userId: state.room.hostUserId, selection: state.hostSelection },
            { userId: state.room.guestUserId, selection: state.guestSelection }
        ];
        const start = window.GwentStartOnlineClassic;
        if (typeof start !== "function") {
            feedback("The Classic online engine is not loaded.", "error");
            return;
        }
        state.pendingHostStart = false;
        
        // Match start animation
        const panel = $("online-panel");
        if (panel) panel.classList.add("starting-match");
        
        feedback("Starting the match…", "info");
        if (!send({ t: "start", selections: selections })) {
            state.pendingHostStart = false;
            if (panel) panel.classList.remove("starting-match");
            feedback("Could not notify the other player. Check the connection and try again.", "error");
            render();
            return;
        }
        
        // Show match start progress
        showConnectionProgress(4);
        
        Promise.resolve(start({
            room: state.room,
            sync: api.getMatchSync(),
            selections: selections
        })).catch(reportError);
    }

    function render() {
        const screen = $("online-screen");
        if (!screen) return;
        const room = state.room;
        screen.dataset.mode = room ? room.mode : "classic";
        screen.dataset.visibility = room ? room.visibility : "private";

        const lobby = $("online-lobby");
        if (lobby) lobby.dataset.state = room ? room.status : "idle";
        const emptyRoom = $("online-room-empty");
        if (emptyRoom) emptyRoom.hidden = Boolean(room);

        const code = room && room.code ? room.code : "";
        const codeEl = $("online-room-code");
        if (codeEl) codeEl.textContent = code ? code.slice(0, 3) + "-" + code.slice(3) : "—";

        const linkEl = $("online-invite-link");
        if (linkEl) linkEl.value = inviteLink(code);

        const copyBtn = $("online-copy-link");
        if (copyBtn) copyBtn.disabled = !code;

        const joinRow = $("online-join-row");
        if (joinRow) joinRow.classList.toggle("hide", !state.showJoin || !!room);

        const quick = $("online-quick-actions");
        if (quick) quick.classList.toggle("hide", !!room);

        const statusEl = $("online-room-status");
        if (statusEl) {
            const status = room ? room.status : "idle";
            const labels = {
                idle: "Not connected",
                connecting: "Connecting…",
                waiting: state.role === "guest"
                    ? "Connection lost. Reconnect to return to this room."
                    : "Waiting for a player to join or reconnect…",
                paired: "Both players connected",
                closed: "Connection closed"
            };
            statusEl.textContent = labels[status] || status;
            statusEl.className = status;
        }

        const list = $("online-player-list");
        if (list) {
            const rows = [];
            const nameOf = id => id === (room && room.hostUserId) ? "Host" : "Guest";
            [room && room.hostUserId, room && room.guestUserId].forEach(id => {
                if (!id) return;
                const selection = id === room.hostUserId ? state.hostSelection : state.guestSelection;
                const ready = selection ? "ready" : "";
                const syncing = state.pendingHostStart && selection ? "syncing" : "";
                rows.push('<div class="online-room-row"><span>' + nameOf(id) +
                    '</span><strong><span class="status-badge ' + ready + ' ' + syncing + '">' + 
                    (state.pendingHostStart ? "Starting match…" : (selection ? "Deck ready" : "Choosing deck")) + "</span></strong></div>");
            });
            list.innerHTML = rows.join("") || '<p class="online-empty">No players yet.</p>';
        }

        const retry = $("online-retry");
        if (retry) {
            retry.classList.toggle("hide", !(room && state.role === "guest" &&
                room.status === "waiting" && state.peer && !state.conn));
            retry.disabled = Boolean(state.connectTimer);
        }

        const choose = $("online-choose-deck");
        if (choose) {
            choose.disabled = !room || room.status !== "paired" || state.pendingHostStart;
            choose.textContent = state.pendingHostStart ? "Starting…" : "Choose deck";
        }

        const startBtn = $("online-start");
        if (startBtn) {
            startBtn.hidden = !(room && state.role === "host" && room.status === "paired");
            startBtn.disabled = !canHostStart() || state.pendingHostStart;
            startBtn.textContent = state.pendingHostStart ? "Starting…" : "Start match";
        }
        if (state.room && state.room.status === "paired") {
            if (state.pendingHostStart) {
                deckStatus("Synchronizing decks and starting match…", "info");
            } else if (!state.hostSelection) {
                deckStatus("Choose your deck in the Deck Workshop to get ready.", "info");
            } else if (!state.guestSelection) {
                deckStatus("Waiting for the other player's deck.", "info");
            } else {
                deckStatus("Both decks are ready. The host can start the match.", "success");
            }
        }
    }

    function showOnlineScreen(mode, visibility) {
        const screen = $("online-screen");
        if (!screen) return;
        if (state.room) {
            if (mode) state.room.mode = mode;
            if (visibility) state.room.visibility = visibility;
        }
        screen.classList.remove("hide");
        ["start-screen", "faction-select-screen", "deck-customization", "draft-screen", "end-screen"]
            .forEach(id => $(id)?.classList.add("hide"));
        document.body.classList.remove("start-open", "draft-open", "faction-select-open");
        document.body.classList.add("menu-open");
        render();
    }

    function hideOnlineScreen() {
        $("online-screen")?.classList.add("hide");
        $("start-screen")?.classList.remove("hide");
        document.body.classList.remove("menu-open");
        document.body.classList.add("start-open");
    }

    function copyInviteLink() {
        const input = $("online-invite-link");
        if (!input || !input.value) return;
        const done = () => feedback("Invite link copied.", "success");
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(input.value).then(done).catch(() => {
                input.select();
                try { document.execCommand("copy"); done(); } catch (error) { /* ignore */ }
            });
        } else {
            input.select();
            try { document.execCommand("copy"); done(); } catch (error) { /* ignore */ }
        }
    }

    // ---- Public API used by the engine/deck workshop -------------------------
    const matchSync = {
        attachRemoteController() { /* wired with the match layer */ },
        rejectAction() { return Promise.resolve(); }
    };
    const api = {
        open(mode, visibility) {
            showOnlineScreen(mode || (state.room && state.room.mode) || "classic", visibility);
        },
        close() { disconnect(true); },
        isActive() { return Boolean(state.room); },
        isConnected() { return Boolean(state.conn && state.conn.open); },
        getRoom() { return state.room; },
        getMatchState() { return null; },
        getMatchSync() {
            return matchSync;
        },
        saveDeckSelection(selection) {
            if (!state.room) return Promise.reject(new Error("There is no active online room."));
            if (!selection || !selection.faction || !Array.isArray(selection.cards))
                return Promise.reject(new Error("The selected deck is incomplete."));
            if (!send({ t: "selection", userId: state.room.userId, selection: selection }))
                return Promise.reject(new Error("The connection is unavailable. Reconnect before saving your deck."));
            state.selections.set(state.room.userId, selection);
            if (state.room.userId === state.room.hostUserId) state.hostSelection = selection;
            else state.guestSelection = selection;
            render();
            return Promise.resolve();
        },
        readDeckSelections() {
            return Promise.resolve(Array.from(state.selections.entries()).map(([userId, selection]) =>
                ({ userId: userId, selection: selection })));
        },
        _selections() {
            return Array.from(state.selections.entries()).map(([userId, selection]) =>
                ({ userId: userId, selection: selection }));
        },
        _send(message) {
            return send(message);
        },
        sendIntent(intent) {
            return send({ t: "intent", intent: intent });
        },
        reportError(error) {
            console.error("Online:", error);
            feedback((error && error.message) || String(error) || "Online error.", "error");
        }
    };

    const GwentOnlineClassic = {
        getCardId(card) {
            return card ? (card.id || card.name) : "";
        },
        buildDeck(selection, cards, factions) {
            if (!selection || !selection.faction) throw new Error("The deck selection is incomplete.");
            const deck = {
                faction: selection.faction,
                cards: []
            };
            const leader = (cards || []).find(card =>
                card.row === "leader" && card.deck === selection.faction && card.name === selection.leader);
            if (!leader) throw new Error("The selected leader is unknown.");
            deck.leader = leader;
            (selection.cards || []).forEach(entry => {
                if (!entry || !entry.name) return;
                const index = (cards || []).findIndex(card =>
                    card.name === entry.name && card.row !== "leader" &&
                    (card.deck === selection.faction || ["neutral", "special", "weather"].includes(card.deck)));
                if (index < 0) throw new Error("Unknown card in the deck: " + entry.name + ".");
                deck.cards.push({ index: index, count: Math.max(1, Number(entry.count) || 1) });
            });
            if (!factions || !factions[deck.faction]) throw new Error("Unknown faction.");
            return deck;
        }
    };

    window.GwentOnline = api;
    window.GwentOnlineClassic = GwentOnlineClassic;

    // ---- DOM wiring ----------------------------------------------------------
    function init() {
        $("mode-online")?.addEventListener("click", () => {
            if (window.AudioManager) AudioManager.playSFX("menu_opening");
            showOnlineScreen("classic", "private");
        });
        $("online-host")?.addEventListener("click", hostRoom);
        $("online-join")?.addEventListener("click", () => {
            state.showJoin = true;
            render();
            $("online-code")?.focus();
        });
        $("online-join-submit")?.addEventListener("click", () => joinRoom($("online-code")?.value));
        $("online-retry")?.addEventListener("click", reconnectGuest);
        $("online-code")?.addEventListener("input", event => {
            event.target.value = normalizeCode(event.target.value);
        });
        $("online-code")?.addEventListener("keydown", event => {
            if (event.key === "Enter") joinRoom(event.target.value);
        });
        $("online-code")?.addEventListener("paste", event => {
            const pasted = event.clipboardData && event.clipboardData.getData("text");
            if (!pasted) return;
            event.preventDefault();
            const code = normalizeCode(pasted);
            $("online-code").value = code;
            if (code.length === CODE_LENGTH) joinRoom(code);
        });
        $("online-copy-link")?.addEventListener("click", copyInviteLink);
        $("online-close")?.addEventListener("click", () => disconnect(true));
        $("online-choose-deck")?.addEventListener("click", () => {
            const screen = $("online-screen");
            screen?.classList.add("hide");
            $("start-screen")?.classList.add("hide");
            $("mode-classic")?.click();
        });
        $("online-start")?.addEventListener("click", () => {
            state.pendingHostStart = true;
            maybeStartPending();
        });

        const inviteMatch = (window.location.hash + "&" + window.location.search).match(/[?#&]room=([^&]+)/i);
        render();
        if (inviteMatch) {
            const inviteCode = normalizeCode(inviteMatch[1]);
            if (inviteCode.length === CODE_LENGTH) {
                showOnlineScreen("classic", "private");
                state.showJoin = false;
                render();
                window.setTimeout(() => joinRoom(inviteCode), 0);
            } else {
                showOnlineScreen("classic", "private");
                feedback("This invite link is invalid. Ask the host for a new one.", "error");
            }
        }
    }

    if (document.readyState === "loading")
        document.addEventListener("DOMContentLoaded", init);
    else
        init();
})();
