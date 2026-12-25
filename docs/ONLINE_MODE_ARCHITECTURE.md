# Online mode architecture

This document describes the Classic/Draft WebRTC match path. The host is the
single authoritative game engine; the guest sends intents and renders the
authoritative snapshots received from the host.

## Ownership boundaries

| Area | File | Responsibility |
|---|---|---|
| Room and transport | `js/online.js` | PeerJS lifecycle, DataChannel messages, protocol version, reconnect/disconnect |
| Match protocol | `js/online-match.js` | Host snapshots, guest intents, seat identities, ordered visual events, acknowledgement barriers |
| Game actions | `js/gwent-board.js`, `js/gwent-game.js` | Normal engine actions, hand/row movement, turn and round lifecycle |
| Guest projection | `js/gwent-boot.js` | Reconcile authoritative snapshot data into the guest's card model and DOM |
| Guest input | `js/gwent-ui.js` | Convert user selections into semantic intents |
| Visual motion | `js/gwent-systems.js` | Shared `translateTo` and row-slot FLIP geometry |

Do not add a second guest-side game engine or a second local placement implementation.
The guest may predict a visual flight, but the model state is only committed by a
host snapshot.

## Message flow

### Playing a card

1. The guest selects a card from its own hand and clicks a destination row.
2. The UI sends an intent containing the card UID, semantic row type, and
   destination player's stable `userId`.
3. The host validates that the card UID is in the remote player's hand, resolves
   the requested side+row against its own board, and runs the normal engine
   placement path exactly once.
4. The host emits an ordered `move_hint` visual event. The guest animates a
   temporary DOM-only copy using the shared `translateTo` implementation. For
   the guest's own card, the real model object stays hidden in its hand slot.
5. The host publishes the canonical snapshot. The guest waits for all visual
   events covered by the snapshot watermark, removes the temporary flight copy,
   then reparents the real model card without replaying the same flight.
6. Snapshot acknowledgement releases the next host turn/input barrier.

### Identity rules

- A player is identified by the immutable room seat `userId`, not by
  `player_me` / `player_op` labels or a stale `card.holder`.
- A card is identified by its unique UID. Name-only matching is a last-resort
  compatibility path only when no UID was sent; a missing UID must never select
  an arbitrary duplicate-name card.
- Artwork metadata (`filename`, `faction`, `row`, `collection`) travels with
  card snapshots so a restored card cannot silently become a different variant.
- A row is identified by `{ sideUserId, rowType }`. Its array index is a local
  rendering detail and may be reversed for the guest's board orientation.

## Placement and snapshot invariants

- The engine moves a card once. Never move it to a default row and then issue a
  second corrective move to the clicked row.
- The host validates the requested destination against normal game rules:
  printed row, Spy, Agile, global faction specials, special slots, and Poker mode.
- Both browsers use the same battlefield sizing and row-slot geometry.
- A completed guest flight must remain visually at its destination until the
  matching snapshot captures its old rectangle. Only then may reconciliation
  clear temporary transform/size styles and attach the card to its authoritative
  container.
- A matching snapshot suppresses a duplicate FLIP from the source hand. A
  rejected move restores the real card and releases the placeholder.
- Temporary opponent-hand stand-ins are not model cards and are discarded when
  the authoritative snapshot arrives.
- Ordered visual events and snapshot sequence numbers are separate watermarks:
  a snapshot cannot overtake the visual event sequence it claims to include.

## State lifecycle

`online.js` owns the room/connection lifecycle. `online-match.js` owns the
match protocol lifecycle and resets its queues, waiters, snapshot sequence,
pending flights, and remote controller when a match is abandoned or restarted.
`gwent-boot.js` is the only layer that projects a host snapshot into the guest's
local game objects.

The protocol version must be incremented when an incompatible message shape is
introduced. Both peers must reload onto the same deployed version before joining.

## Regression tests

The CI suite checks:

- semantic row resolution on host and mirrored guest boards;
- exact UID matching with duplicate card names and different artwork;
- completed-flight -> snapshot-position-capture -> DOM-placement lifecycle;
- rejected move cleanup and row-placeholder release;
- ordered visual events and snapshot acknowledgement;
- card-preview synchronization and public-card inspection.

A Node regression test does not replace a real two-browser WebRTC visual test.
Before declaring full visual parity, test a real host+guest match with ordinary
units, Spy, Agile, a special card, a global special, duplicate-name cards,
Decoy/Take Control, Medic/Muster, and a multi-card effect.
