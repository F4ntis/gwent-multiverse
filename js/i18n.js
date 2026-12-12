// js/i18n.js
// Lightweight English/Polish UI translation layer.
//
// The game itself keeps writing English text into the DOM. This module walks
// text nodes and a few attributes and swaps known English strings for Polish.
// Character/brand names are deliberately absent from the dictionary so they
// stay untranslated; only generic roles and UI copy are localized.
(function () {
    "use strict";

    var STORAGE_KEY = "gm_lang";
    var lang = "en";
    var urlLang = null;
    try {
        urlLang = new URL(location.href).searchParams.get("lang");
    } catch (e) { /* file URLs without URL support */ }
    try {
        if (urlLang === "pl" || urlLang === "en") {
            lang = urlLang;
            localStorage.setItem(STORAGE_KEY, lang);
        } else {
            lang = localStorage.getItem(STORAGE_KEY) === "pl" ? "pl" : "en";
        }
    } catch (e) {
        lang = urlLang === "pl" ? "pl" : "en";
    }

    // English -> Polish. Keys are matched against the trimmed text of a node.
    // Longer entries are also used for phrase replacement inside composed
    // strings (ability descriptions are concatenated in the card model).
    var PL = {
        // ---- General UI / navigation -------------------------------------
        "Exit game": "Wyjdź z gry",
        "YOUR TURN": "TWOJA TURA",
        "OPPONENT'S TURN": "TURA PRZECIWNIKA",
        "WAITING": "OCZEKIWANIE",
        "Pass this round": "Pasuj w tej rundzie",
        "Pass round": "Pasuj",
        "Pass": "Pas",
        "Passed": "Pas",
        "View leader": "Zobacz lidera",
        "Play leader": "Zagraj lidera",
        "View discards": "Zobacz stos kart odrzuconych",
        "Deck workshop": "Warsztat talii",
        "Featured game worlds": "Światy gry",
        "Music settings": "Ustawienia muzyki",
        "Sound settings": "Ustawienia dźwięku",
        "Music volume": "Głośność muzyki",
        "Sound volume": "Głośność dźwięku",
        "Sound effects volume": "Głośność efektów dźwiękowych",
        "Toggle fullscreen": "Przełącz pełny ekran",
        "Upload opponent": "Wczytaj przeciwnika",
        "Clear opponent": "Wyczyść przeciwnika",
        "View opponent": "Zobacz przeciwnika",
        "Gwent Multiverse - The Witcher Card Game": "Gwent Multiverse - gra karciana Wiedźmina",
        "The Witcher 3: Wild Hunt": "Wiedźmin 3: Dziki Gon",
        "Rotate your device": "Obróć urządzenie",
        "The battle board is designed for landscape. Menus and Draft work in portrait.":
            "Plansza bitewna jest zaprojektowana poziomo. Menu i Draft działają w pionie.",

        // ---- Opening redraw ----------------------------------------------
        "Choose your opening hand": "Wybierz karty startowe",
        "Click a card to redraw it. The new card takes its place and can be redrawn again.":
            "Kliknij kartę, aby ją przerysować. Nowa karta zajmie jej miejsce i może zostać przerysowana ponownie.",
        "Keep hand": "Zatrzymaj rękę",
        "Start match": "Rozpocznij mecz",

        // ---- Start menu ---------------------------------------------------
        "Choose Your Battle": "Wybierz bitwę",
        "Original Rules": "Oryginalne zasady",
        "1 vs 1 Classic": "1 na 1 Klasyk",
        "Choose your faction and deck first, then customize your cards before facing the AI.":
            "Najpierw wybierz frakcję i talię, dopasuj karty, a potem zmierz się z AI.",
        "Choose Your Deck": "Wybierz talię",
        "Multiverse Arena": "Arena Multiverse",
        "Draft Mode": "Tryb Draft",
        "Pick 1 of 2 balanced cards each turn - the rejected card goes straight to your opponent!":
            "W każdym kroku wybierz 1 z 2 zbalansowanych kart - odrzucona karta trafia do przeciwnika!",
        "Start Draft": "Rozpocznij Draft",
        "Row Combos": "Kombinacje rzędów",
        "Poker Mode": "Tryb Poker",
        "One showdown, mixed decks. Place any unit in any row, build the best combos - pairs, runs, full houses - and win the row duels.":
            "Jedno starcie, wymieszane talie. Umieszczaj dowolną jednostkę w dowolnym rzędzie, twórz najlepsze kombinacje - pary, strity, fulle - i wygrywaj pojedynki rzędów.",
        "Start Random Game": "Zacznij losową grę",

        // ---- Draft --------------------------------------------------------
        "Main Menu": "Menu główne",
        "Multiverse Draft": "Draft Multiverse",
        "Choose your Leader (Opponent receives the other)": "Wybierz lidera (przeciwnik dostaje drugiego)",
        "Card pool": "Pula kart",
        "The Witcher 3": "Wiedźmin 3",
        "Cyberpunk 2077": "Cyberpunk 2077",
        "Star Wars": "Gwiezdne wojny",
        "The Witcher 1 - Brothel": "Wiedźmin 1 - Burdel",
        "Mix (All Decks)": "Miks (wszystkie talie)",
        "Re-draft": "Draft od nowa",
        "Pick for Your Deck": "Wybierz do swojej talii",
        "Other card goes to Opponent": "Druga karta trafia do przeciwnika",
        "OR": "LUB",
        "Your Multiverse Deck Is Ready": "Twoja talia Multiverse jest gotowa",
        "Start Match": "Rozpocznij mecz",
        "Draft Again": "Draft ponownie",
        "Picked": "Wybrano",
        "Units": "Jednostki",
        "Specials": "Karty specjalne",
        "Power": "Siła",
        "Heroes": "Bohaterowie",
        "Your Leader": "Twój lider",
        "Opponent Leader": "Lider przeciwnika",
        "Your Deck": "Twoja talia",
        "Leader": "Lider",
        "Cards": "Karty",
        "Not chosen yet": "Jeszcze nie wybrano",
        "Pick 1 of 2 leaders": "Wybierz 1 z 2 liderów",
        "Draft Complete - Ready for Battle!": "Draft ukończony - gotowy do bitwy!",
        "Leader ability.": "Zdolność lidera.",
        "Draft Complete": "Draft ukończony",
        "Choose your Leader": "Wybierz lidera",

        // ---- Faction select ----------------------------------------------
        "Back": "Wstecz",
        "Pick a world, then choose a faction deck": "Wybierz świat, a następnie talię frakcji",
        "Choose a faction to open and customize your deck.":
            "Wybierz frakcję, aby otworzyć i dostosować talię.",
        "Standalone Witcher 1 deck - uses The Witcher 3 neutral, weather and special cards.":
            "Samodzielna talia Wiedźmina 1 - korzysta z neutralnych, pogodowych i specjalnych kart Wiedźmina 3.",
        "The Witcher": "Wiedźmin",
        "Current Deck · Open": "Bieżąca talia · Otwórz",
        "Choose Deck": "Wybierz talię",

        // ---- Deck workshop ------------------------------------------------
        "Deck Workshop": "Warsztat talii",
        "Change Faction": "Zmień frakcję",
        "Card Collection": "Kolekcja kart",
        "Cards in Deck": "Karty w talii",
        "Total cards in deck": "Łączna liczba kart w talii",
        "Number of Unit Cards": "Liczba kart jednostek",
        "Special Cards": "Karty specjalne",
        "Total Unit Card Strength": "Łączna siła jednostek",
        "Hero Cards": "Karty bohaterów",
        "Start game": "Rozpocznij grę",
        "Oponent's Deck": "Talia przeciwnika",
        "Oponent's deck": "Talia przeciwnika",
        "Random": "Losowa",
        "The Witcher 1 Brothel deck workshop": "Warsztat talii Burdel Wiedźmina 1",
        "Cyberpunk 2077 deck workshop": "Warsztat talii Cyberpunk 2077",
        "Star Wars deck workshop": "Warsztat talii Gwiezdne wojny",
        "The Witcher 3 deck workshop": "Warsztat talii Wiedźmin 3",
        "Cyberpunk 2077 · Deck Workshop": "Cyberpunk 2077 · Warsztat talii",
        "Star Wars · Deck Workshop": "Gwiezdne wojny · Warsztat talii",
        "Brothel Deck Workshop": "Warsztat talii Burdel",

        "Your deck must have at least 22 unit cards.": "Talia musi mieć co najmniej 22 karty jednostek.",
        "Your deck must have no more than ": "Talia może mieć maksymalnie ",
        " special cards.": " kart specjalnych.",
        "Star Wars decks may have at most 2 different neutral cards.":
            "Talie Gwiezdnych wojen mogą mieć najwyżej 2 różne karty neutralne.",
        "Cyberpunk decks may have no more than 2 Super-units.":
            "Talie Cyberpunk mogą mieć maksymalnie 2 superjednostki.",
        "Cyberpunk decks may have no more than 3 Spies.":
            "Talie Cyberpunk mogą mieć maksymalnie 3 szpiegów.",
        "This is a Draft room. Choose cards in Draft Mode instead.":
            "To pokój Draftu. Wybieraj karty w trybie Draft.",
        "Saving your deck selection…": "Zapisywanie wyboru talii…",
        "Both players are ready. The host can start the match.":
            "Obaj gracze są gotowi. Gospodarz może rozpocząć mecz.",
        "Deck saved. Waiting for the other player to choose.":
            "Talia zapisana. Oczekiwanie na wybór drugiego gracza.",
        "Could not save your online deck selection.":
            "Nie udało się zapisać wyboru talii online.",
        "Uploaded deck is not formatted correctly!": "Wczytana talia ma nieprawidłowy format!",
        "Uploaded deck is not parsable!": "Nie można odczytać wczytanej talii!",
        "Deck contains ": "Talia zawiera ",

        // ---- In-game chrome ----------------------------------------------
        "Showdown": "Starcie",
        "Round 1": "Runda 1",
        "Round 2": "Runda 2",
        "Round 3": "Runda 3",
        "Leader Ability": "Zdolność lidera",
        "New Game": "Nowa gra",
        "Customize": "Dostosuj",
        "Rematch": "Rewanż",
        "Resume": "Wróć",
        "Exit": "Wyjdź",
        "Quit current game?": "Wyjść z bieżącej gry?",
        "This will return you to the main menu.": "Spowoduje to powrót do menu głównego.",
        "This will return you to the deck customization menu.":
            "Spowoduje to powrót do menu dostosowywania talii.",
        "Yes": "Tak",
        "No": "Nie",
        "OK": "OK",
        "Close": "Zamknij",
        "The battle cannot end in a draw. You can play a rematch using the same decks or surrender.":
            "Bitwa nie może zakończyć się remisem. Możesz zagrać rewanż na tych samych taliach albo się poddać.",
        "Opponent": "Przeciwnik",
        "Player 1": "Gracz 1",
        "Player 2": "Gracz 2",
        "Geralt": "Geralt",

        // ---- Popups / choosers -------------------------------------------
        "Who starts round 1?": "Kto zaczyna rundę 1?",
        "Would you like to go first?": "Czy chcesz zacząć pierwszy?",
        "The Scoia'tael faction perk allows you to decide who will get to go first.":
            "Przywilej frakcji Scoia'tael pozwala zdecydować, kto zacznie pierwszy.",
        "Go First": "Zacznij pierwszy",
        "Let Opponent Start": "Pozwól przeciwnikowi zacząć",
        "I go first": "Zaczynam pierwszy",
        "Opponent goes first": "Przeciwnik zaczyna pierwszy",
        "The Legends & Blackwall perk lets you choose the first player.":
            "Przywilej Legends & Blackwall pozwala wybrać pierwszego gracza.",
        "The Mercenaries & Afterlife faction perk allows you to choose who takes the first turn.":
            "Przywilej frakcji Mercenaries & Afterlife pozwala wybrać, kto wykonuje pierwszy ruch.",
        "Opponent's hand": "Ręka przeciwnika",
        "Opponent's revealed cards": "Odkryte karty przeciwnika",
        "Your opponent has no cards in hand.": "Przeciwnik nie ma kart w ręce.",
        "Discard and draw": "Odrzuć i dobierz",
        "Hanako's exchange": "Wymiana Hanako",
        "Discard one card from your hand to draw one card.":
            "Odrzuć jedną kartę z ręki, aby dobrać kartę.",
        "Weather or Clear": "Pogoda lub czyszczenie",
        "Play weather": "Zagraj pogodę",
        "Clear weather": "Wyczyść pogodę",
        "Play any weather card from your deck, or remove all weather effects.":
            "Zagraj dowolną kartę pogodową ze swojej talii albo usuń wszystkie efekty pogodowe.",
        "Choose a row effect": "Wybierz efekt rzędu",
        "Choose a row for Adrenaline Booster": "Wybierz rząd dla Wzmacniacza adrenaliny",
        "Choose a row to protect from row effects": "Wybierz rząd do ochrony przed efektami rzędu",
        "Choose a unit to swap": "Wybierz jednostkę do zamiany",
        "Choose a weather card": "Wybierz kartę pogodową",
        "Choose one active row effect to clear": "Wybierz jeden aktywny efekt rzędu do usunięcia",
        "Choose 1 of the top 3 cards": "Wybierz 1 z 3 wierzchnich kart",
        "Choose one of the top three cards": "Wybierz jedną z trzech wierzchnich kart",
        "Choose one of your rows to ignore row effects until the end of the round.":
            "Wybierz jeden ze swoich rzędów, aby ignorował efekty rzędu do końca rundy.",
        "Choose up to two units to damage": "Wybierz do dwóch jednostek do obrażeń",
        "Choose which row this ability affects.": "Wybierz, którego rzędu dotyczy ta zdolność.",
        "Choose a Gang unit": "Wybierz jednostkę Gangu",
        "Choose a Korpo unit": "Wybierz jednostkę Korporacji",
        "Choose a Ranged unit with strength 4 or less":
            "Wybierz jednostkę dystansową o sile 4 lub mniej",
        "Choose a card to discard": "Wybierz kartę do odrzucenia",
        "Choose an enemy unit to recover": "Wybierz wrogą jednostkę do odzyskania",
        "Choose an opposing unit to return": "Wybierz wrogą jednostkę do przywrócenia",
        "Choose an ordinary unit to return": "Wybierz zwykłą jednostkę do przywrócenia",
        "Choose an ordinary unit to revive": "Wybierz zwykłą jednostkę do wskrzeszenia",
        "Choose an ordinary unit to strengthen": "Wybierz zwykłą jednostkę do wzmocnienia",
        "Take a unit from your graveyard": "Weź jednostkę ze stosu odrzuconych",

        // ---- Rows and card types -----------------------------------------
        "Close Combat": "Walka wręcz",
        "Ranged Combat": "Walka na dystans",
        "Siege Combat": "Walka oblężnicza",
        "Ranged": "Dystans",
        "Siege": "Oblężenie",
        "Streets": "Ulice",
        "Fire Zone": "Strefa ognia",
        "Net & Gear": "Sieć i sprzęt",
        "More rows": "Więcej rzędów",
        "close": "wręcz",
        "ranged": "dystans",
        "siege": "oblężenie",
        "street": "ulice",
        "fire": "ogień",
        "net": "sieć",
        "agile": "zwinna",
        "special": "specjalna",
        "weather": "pogoda",
        "leader": "lider",

        // ---- Ability / special card names --------------------------------
        "Clear Weather": "Czysta pogoda",
        "Biting Frost": "Mroźny wiatr",
        "Impenetrable Fog": "Nieprzenikniona mgła",
        "Torrential Rain": "Ulewny deszcz",
        "Skellige Storm": "Sztorm Skellige",
        "hero": "bohater",
        "Decoy": "Wabik",
        "Commander's Horn": "Róg dowódcy",
        "Mardroeme": "Mardroeme",
        "Berserker": "Berserker",
        "Scorch": "Pożoga",
        "Scorch - Close Combat": "Pożoga - walka wręcz",
        "Scorch - Ranged": "Pożoga - dystans",
        "Scorch - Siege": "Pożoga - oblężenie",
        "muster": "zwołanie",
        "spy": "szpieg",
        "medic": "medyk",
        "Morale": "Morale",
        "Tight Bond": "Ścisła więź",
        "Avenger": "Mściciel",
        "Eredin : Bringer of Death": "Eredin : Zwiastun Śmierci",
        "Take Control": "Przejmij kontrolę",
        "Take Control Token": "Żeton przejęcia kontroli",
        "Mind Trick": "Sztuczka umysłu",
        "Mind Trick Token": "Żeton sztuczki umysłu",
        "Synapse Burnout": "Wypalenie synaps",
        "Memory Relapse": "Nawrót pamięci",
        "Towerfall": "Upadek wieży",
        "Adrenaline Converter": "Konwerter adrenaliny",
        "Adrenaline Booster": "Wzmacniacz adrenaliny",
        "Cyberpsychosis": "Cyberpsychoza",
        "Peace Offering": "Oferta pokoju",
        "Rally Cry": "Okrzyk bojowy",
        "Superlaser": "Superlaser",
        "Sandstorm": "Burza piaskowa",
        "Asteroid Field": "Pole asteroid",
        "Ion Storm": "Burza jonowa",
        "Clear Skies": "Czyste niebo",
        "EMP interference": "Zakłócenia EMP",
        "Network failure": "Awaria sieci",

        // ---- Ability descriptions ----------------------------------------
        "Removes all Weather Cards (Biting Frost, Impenetrable Fog and Torrential Rain) effects.":
            "Usuwa efekty wszystkich kart pogodowych (Mroźny wiatr, Nieprzenikniona mgła i Ulewny deszcz).",
        "Sets the strength of all Close Combat cards to 1 for both players.":
            "Ustawia siłę wszystkich kart walki wręcz na 1 u obu graczy.",
        "Sets the strength of all Ranged Combat cards to 1 for both players.":
            "Ustawia siłę wszystkich kart walki na dystans na 1 u obu graczy.",
        "Sets the strength of all Siege Combat cards to 1 for both players.":
            "Ustawia siłę wszystkich kart walki oblężniczej na 1 u obu graczy.",
        "Reduces the Strength of all Range and Siege Units to 1.":
            "Zmniejsza siłę wszystkich jednostek dystansowych i oblężniczych do 1.",
        "Not affected by any Special Cards or abilities.":
            "Nie podlega działaniu żadnych kart specjalnych ani zdolności.",
        "Swap with a card on the battlefield to return it to your hand.":
            "Zamień się z kartą na polu bitwy, aby wróciła do twojej ręki.",
        "Doubles the strength of all unit cards in that row. Limited to 1 per row.":
            "Podwaja siłę wszystkich kart jednostek w tym rzędzie. Maksymalnie 1 na rząd.",
        "Triggers transformation of all Berserker cards on the same row.":
            "Wywołuje przemianę wszystkich kart Berserkera w tym samym rzędzie.",
        "Transforms into a bear when a Mardroeme card is on its row.":
            "Zmienia się w niedźwiedzia, gdy w jego rzędzie znajduje się karta Mardroeme.",
        "Discard after playing. Kills the strongest card(s) on the battlefield.":
            "Odrzucana po zagraniu. Niszczy najsilniejsze karty na polu bitwy.",
        "Destroy your enemy's strongest Close Combat unit(s) if the combined strength of all his or her Close Combat units is 10 or more.":
            "Niszczy najsilniejszą jednostkę (jednostki) walki wręcz przeciwnika, jeśli łączna siła wszystkich jego jednostek walki wręcz wynosi co najmniej 10.",
        "Destroy your enemy's strongest Ranged Combat unit(s) if the combined strength of all his or her Ranged Combat units is 10 or more.":
            "Niszczy najsilniejszą jednostkę (jednostki) walki na dystans przeciwnika, jeśli łączna siła wszystkich jego jednostek walki na dystans wynosi co najmniej 10.",
        "Destroys your enemy's strongest Siege Combat unit(s) if the combined strength of all his or her Siege Combat units is 10 or more.":
            "Niszczy najsilniejszą jednostkę (jednostki) walki oblężniczej przeciwnika, jeśli łączna siła wszystkich jego jednostek walki oblężniczej wynosi co najmniej 10.",
        "Can be placed in either the Close Combat or the Ranged Combat row. Cannot be moved once placed.":
            "Można umieścić w rzędzie walki wręcz albo walki na dystans. Po umieszczeniu nie można jej przenieść.",
        "Find any cards with the same name in your deck and play them instantly.":
            "Znajdź w talii wszystkie karty o tej samej nazwie i natychmiast je zagraj.",
        "Place on your opponent's battlefield (counts towards your opponent's total) and draw 2 cards from your deck.":
            "Umieść na polu bitwy przeciwnika (liczy się do jego sumy) i dobierz 2 karty ze swojej talii.",
        "Choose one card from your discard pile and play it instantly (no Heroes or Special Cards).":
            "Wybierz jedną kartę ze stosu odrzuconych i natychmiast ją zagraj (bez bohaterów i kart specjalnych).",
        "Adds +1 to all units in the row (excluding itself).":
            "Dodaje +1 do wszystkich jednostek w rzędzie (oprócz siebie).",
        "Place next to a card with the same name to double the strength of both cards.":
            "Umieść obok karty o tej samej nazwie, aby podwoić siłę obu kart.",
        "When this card is removed from the battlefield, it summons a powerful new Unit Card to take its place.":
            "Gdy ta karta zostanie usunięta z pola bitwy, przywołuje w jej miejsce potężną nową kartę jednostki.",
        "Pick an Impenetrable Fog card from your deck and play it instantly.":
            "Wybierz ze swojej talii kartę Nieprzeniknionej mgły i natychmiast ją zagraj.",
        "Clear any weather effects (resulting from Biting Frost, Torrential Rain or Impenetrable Fog cards) in play.":
            "Usuń wszystkie aktywne efekty pogodowe (od kart Mroźny wiatr, Ulewny deszcz i Nieprzenikniona mgła).",
        "Doubles the strength of all your Siege units (unless a Commander's Horn is also present on that row).":
            "Podwaja siłę wszystkich twoich jednostek oblężniczych (o ile w tym rzędzie nie ma też Roga dowódcy).",
        "Destroy your enemy's strongest Siege unit(s) if the combined strength of all his or her Siege units is 10 or more.":
            "Niszczy najsilniejszą jednostkę (jednostki) oblężniczą przeciwnika, jeśli łączna siła wszystkich jego jednostek oblężniczych wynosi co najmniej 10.",
        "Pick a Torrential Rain card from your deck and play it instantly.":
            "Wybierz ze swojej talii kartę Ulewnego deszczu i natychmiast ją zagraj.",
        "Look at 3 random cards from your opponent's hand.":
            "Zobacz 3 losowe karty z ręki przeciwnika.",
        "Both players' Leader Abilities are disabled for the match.":
            "Zdolności liderów obu graczy są wyłączone na czas meczu.",
        "Draw a card from your opponent's discard pile.":
            "Weź kartę ze stosu odrzuconych przeciwnika.",
        "Abilities that restore a unit to the battlefield restore a randomly-chosen unit. Affects both players.":
            "Zdolności przywracające jednostkę na pole bitwy przywracają losowo wybraną jednostkę. Dotyczy obu graczy.",
        "Double the strength of all your Close Combat units (unless a Commander's horn is also present on that row).":
            "Podwaja siłę wszystkich twoich jednostek walki wręcz (o ile w tym rzędzie nie ma też Roga dowódcy).",
        "Restore a card from your discard pile to your hand.":
            "Przywróć kartę ze stosu odrzuconych do ręki.",
        "Discard 2 card and draw 1 card of your choice from your deck.":
            "Odrzuć 2 karty i dobierz 1 wybraną kartę ze swojej talii.",
        "Pick any weather card from your deck and play it instantly.":
            "Wybierz dowolną kartę pogodową ze swojej talii i natychmiast ją zagraj.",
        "Doubles the strength of all spy cards (affects both players).":
            "Podwaja siłę wszystkich kart szpiegów (dotyczy obu graczy).",
        "Doubles the strength of all your Ranged Combat units (unless a Commander's Horn is also present on that row).":
            "Podwaja siłę wszystkich twoich jednostek walki na dystans (o ile w tym rzędzie nie ma też Roga dowódcy).",
        "Draw an extra card at the beginning of the battle.":
            "Dobierz dodatkową kartę na początku bitwy.",
        "Pick a Biting Frost card from your deck and play it instantly.":
            "Wybierz ze swojej talii kartę Mroźnego wiatru i natychmiast ją zagraj.",
        "Move agile units to whichever valid row maximizes their strength (don't move units already in optimal row).":
            "Przenieś zwinne jednostki do rzędu, który zmaksymalizuje ich siłę (nie ruszaj jednostek już w optymalnym rzędzie).",
        "Shuffle all cards from each player's graveyard back into their decks.":
            "Wtasuj wszystkie karty ze stosów odrzuconych obu graczy z powrotem do ich talii.",
        "Units only lose half their Strength in bad weather conditions.":
            "Jednostki tracą tylko połowę siły podczas złej pogody.",

        // ---- Cyberpunk / Night City / Star Wars ability descriptions -----
        "After the turn it enters, deals 1 damage to 2 random ordinary units at the end of each of your turns. Passing stops the effect.":
            "Po wejściu zadaje 1 obrażenie 2 losowym zwykłym jednostkom na końcu każdej twojej tury. Pasowanie zatrzymuje efekt.",
        "After the turn it enters, loses 2 strength at the end of each of your turns, to a minimum of 8. Passing stops the cost.":
            "Po turze, w której wchodzi, traci 2 siły na końcu każdej twojej tury, do minimum 8. Pasowanie zatrzymuje koszt.",
        "After you play a card, play one ordinary non-spy unit from your hand with -2 strength.":
            "Po zagraniu karty zagraj jedną zwykłą jednostkę (nie szpiega) z ręki z siłą -2.",
        "Clears all weather and reduces each ordinary Siege unit by 2.":
            "Usuwa całą pogodę i zmniejsza siłę każdej zwykłej jednostki oblężniczej o 2.",
        "Deal 2 damage to up to 2 ordinary units in one opposing row.":
            "Zadaj 2 obrażenia maksymalnie 2 zwykłym jednostkom w jednym wrogim rzędzie.",
        "Deals 2 damage to a random ordinary opposing Close Combat unit.":
            "Zadaje 2 obrażenia losowej zwykłej wrogiej jednostce walki wręcz.",
        "Deals 2 damage to the opponent's strongest ordinary Close Combat unit.":
            "Zadaje 2 obrażenia najsilniejszej zwykłej jednostce walki wręcz przeciwnika.",
        "Deals 3 damage to the strongest ordinary opposing Ranged unit.":
            "Zadaje 3 obrażenia najsilniejszej zwykłej wrogiej jednostce dystansowej.",
        "Destroys the strongest ordinary opposing Ranged unit if its row's strength is at least 10.":
            "Niszczy najsilniejszą zwykłą wrogą jednostkę dystansową, jeśli siła jej rzędu wynosi co najmniej 10.",
        "Destroys the strongest ordinary opposing Siege unit if the row's total strength is at least 10.":
            "Niszczy najsilniejszą zwykłą wrogą jednostkę oblężniczą, jeśli łączna siła rzędu wynosi co najmniej 10.",
        "Destroys the strongest ordinary unit(s) on the board if their combined strength is at least 10.":
            "Niszczy najsilniejszą zwykłą jednostkę (jednostki) na planszy, jeśli ich łączna siła wynosi co najmniej 10.",
        "Disables the opponent's leader ability for the rest of the game.":
            "Wyłącza zdolność lidera przeciwnika do końca gry.",
        "Discard 1 card, then draw 1 card.":
            "Odrzuć 1 kartę, następnie dobierz 1 kartę.",
        "Discard a card, draw one, then strengthen an ordinary unit by 2.":
            "Odrzuć kartę, dobierz jedną, następnie wzmocnij zwykłą jednostkę o 2.",
        "Discard one card; if it is a unit, this card gains 3 strength. If no card can be discarded, it loses 3 strength.":
            "Odrzuć jedną kartę; jeśli to jednostka, ta karta zyskuje 3 siły. Jeśli nie można odrzucić karty, traci 3 siły.",
        "Doubles ordinary units in Close Combat.":
            "Podwaja siłę zwykłych jednostek w walce wręcz.",
        "Doubles ordinary units in Net & Gear.":
            "Podwaja siłę zwykłych jednostek w rzędzie Sieć i sprzęt.",
        "Doubles ordinary units in the chosen row.":
            "Podwaja siłę zwykłych jednostek w wybranym rzędzie.",
        "Draws one card when played as a spy.":
            "Dobiera jedną kartę, gdy zagrana jako szpieg.",
        "Gains 2 strength for each other Arasaka unit on your side, up to 6.":
            "Zyskuje 2 siły za każdą inną jednostkę Arasaka po twojej stronie, maksymalnie 6.",
        "Gains 2 strength for each other Edgerunner card on your side, up to 6.":
            "Zyskuje 2 siły za każdą inną kartę Edgerunnera po twojej stronie, maksymalnie 6.",
        "Gains 2 strength while a Maine card is on your side.":
            "Zyskuje 2 siły, gdy po twojej stronie znajduje się karta Maine.",
        "Gains 2 strength while a Militech Combat Drone is on your side.":
            "Zyskuje 2 siły, gdy po twojej stronie znajduje się Bojowy dron Militech.",
        "Gains 4 strength if Panam Palmer or Saul Bright is on your side.":
            "Zyskuje 4 siły, jeśli po twojej stronie jest Panam Palmer lub Saul Bright.",
        "Gains 4 strength if your Close Combat row has at least 3 units.":
            "Zyskuje 4 siły, jeśli w twoim rzędzie walki wręcz są co najmniej 3 jednostki.",
        "Gains 4 strength while Rebecca is on your side.":
            "Zyskuje 4 siły, gdy po twojej stronie jest Rebecca.",
        "Gains 5 strength if at least 3 other Militech cards are on your side.":
            "Zyskuje 5 sił, jeśli po twojej stronie są co najmniej 3 inne karty Militech.",
        "Gains 7 strength while at least 2 other Mercenary or Afterlife cards are on your side.":
            "Zyskuje 7 sił, gdy po twojej stronie są co najmniej 2 inne karty Najemników lub Afterlife.",
        "Hero.": "Bohater.",
        "If the opponent's chosen row (Heroes included) totals at least 10, destroy its strongest ordinary units. Heroes are never destroyed.":
            "Jeśli wybrany rząd przeciwnika (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki. Bohaterowie nigdy nie są niszczeni.",
        "If the opponent's ordinary Close Combat units total at least 10 strength, destroys one strongest unit.":
            "Jeśli zwykłe jednostki walki wręcz przeciwnika mają łącznie co najmniej 10 siły, niszczy jedną najsilniejszą jednostkę.",
        "Loses 4 strength while there are at least 4 other units on your Streets side.":
            "Traci 4 siły, gdy po twojej stronie rzędu Ulice są co najmniej 4 inne jednostki.",
        "Move up to 2 ordinary units from Ranged to Siege; each gains 2 strength.":
            "Przenieś maksymalnie 2 zwykłe jednostki z dystansu do oblężenia; każda zyskuje 2 siły.",
        "Move up to 3 ordinary units from Close to Ranged; each gains 1 strength.":
            "Przenieś maksymalnie 3 zwykłe jednostki z walki wręcz na dystans; każda zyskuje 1 siłę.",
        "On entry, deals 3 damage to the strongest ordinary opposing Close Combat unit. If it survives, discard your weakest ordinary Close Combat unit at round end.":
            "Po wejściu zadaje 3 obrażenia najsilniejszej zwykłej wrogiej jednostce walki wręcz. Jeśli przetrwa, odrzuć twoją najsłabszą zwykłą jednostkę walki wręcz na koniec rundy.",
        "On entry, if the opponent's row (Heroes included) totals at least 10, destroy its strongest ordinary units. Heroes are never destroyed.":
            "Po wejściu, jeśli rząd przeciwnika (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki. Bohaterowie nigdy nie są niszczeni.",
        "On entry, one random ordinary unit in each player's Streets and Ranged rows loses 2 strength.":
            "Po wejściu jedna losowa zwykła jednostka w rzędach Ulice i Dystans każdego gracza traci 2 siły.",
        "Ordinary units in the Fire Zone of both sides have 1 power.":
            "Zwykłe jednostki w Strefie ognia po obu stronach mają 1 siły.",
        "Ordinary units in the Net & Gear row of both sides have 1 power.":
            "Zwykłe jednostki w rzędzie Sieć i sprzęt po obu stronach mają 1 siły.",
        "Play Clean Sky / Restart from your deck or discard pile.":
            "Zagraj Czyste niebo / Restart ze swojej talii lub stosu odrzuconych.",
        "Play System Overload from your deck.":
            "Zagraj Przeciążenie systemu ze swojej talii.",
        "Play a weather effect or Adrenaline Booster from your deck.":
            "Zagraj efekt pogodowy lub Wzmacniacz adrenaliny ze swojej talii.",
        "Play one ordinary Gang unit of strength 5 or less from your deck; its Muster ability triggers.":
            "Zagraj jedną zwykłą jednostkę Gangu o sile 5 lub mniej ze swojej talii; jej zdolność Zwołanie się uruchamia.",
        "Play one ordinary Korpo unit with strength 5 or less from your deck.":
            "Zagraj jedną zwykłą jednostkę Korporacji o sile 5 lub mniej ze swojej talii.",
        "Play one ordinary non-spy unit of strength 6 or less from your discard pile.":
            "Zagraj jedną zwykłą jednostkę (nie szpiega) o sile 6 lub mniej ze stosu odrzuconych.",
        "Play the named special card from your deck.":
            "Zagraj wskazaną kartę specjalną ze swojej talii.",
        "Plays one ordinary Ranged unit of strength 4 or less from your deck without triggering its entry effect.":
            "Zagrywa jedną zwykłą jednostkę dystansową o sile 4 lub mniej ze swojej talii bez uruchamiania jej efektu wejścia.",
        "Reduces one ordinary unit in each other row by 2; for each empty row, this card loses 2 strength.":
            "Zmniejsza siłę jednej zwykłej jednostki w każdym innym rzędzie o 2; za każdy pusty rząd ta karta traci 2 siły.",
        "Remove one row effect, then draw and discard one card.":
            "Usuń jeden efekt rzędu, następnie dobierz i odrzuć jedną kartę.",
        "Removes all active weather effects.":
            "Usuwa wszystkie aktywne efekty pogodowe.",
        "Return one opposing ordinary non-spy unit with strength 6 or less to its owner's hand.":
            "Przywróć jedną wrogą zwykłą jednostkę (nie szpiega) o sile 6 lub mniej do ręki jej właściciela.",
        "Return one ordinary unit from your discard pile to your hand.":
            "Przywróć jedną zwykłą jednostkę ze stosu odrzuconych do ręki.",
        "Reveal 3 random cards in the opponent's hand, then optionally discard a card to draw one.":
            "Odkryj 3 losowe karty w ręce przeciwnika, następnie opcjonalnie odrzuć kartę, aby dobrać jedną.",
        "Sets all ordinary Ranged Combat units to 1 strength.":
            "Ustawia siłę wszystkich zwykłych jednostek dystansowych na 1.",
        "Sets all ordinary Siege Combat units to 1 strength.":
            "Ustawia siłę wszystkich zwykłych jednostek oblężniczych na 1.",
        "Take 1 of the top 3 cards from your deck; put the others on the bottom.":
            "Weź 1 z 3 wierzchnich kart swojej talii; pozostałe odłóż na spód.",
        "Take one ordinary non-spy unit from the opponent's discard pile into your hand.":
            "Weź jedną zwykłą jednostkę (nie szpiega) ze stosu odrzuconych przeciwnika do ręki.",
        "When both characters are on your side, each has x2 power.":
            "Gdy obie postacie są po twojej stronie, każda ma x2 siły.",
        "When both characters are on your side, each has ×2 power.":
            "Gdy obie postacie są po twojej stronie, każda ma ×2 siły.",
        "x2 to ordinary units in the chosen row until the end of the round.":
            "x2 dla zwykłych jednostek w wybranym rzędzie do końca rundy.",
        "x2 to ordinary units in your row until the end of the round.":
            "x2 dla zwykłych jednostek w twoim rzędzie do końca rundy.",
        "×2 to ordinary units in the chosen row until the end of the round.":
            "×2 dla zwykłych jednostek w wybranym rzędzie do końca rundy.",

        // ---- Night City leader abilities ---------------------------------
        "Play the Synapse Burnout card from your deck.":
            "Zagraj kartę Wypalenie synaps ze swojej talii.",
        "×2 to your Fire Zone row until the end of the round.":
            "×2 dla twojego rzędu Strefa ognia do końca rundy.",
        "If the opponent's the Net & Gear row (Heroes included) totals at least 10, destroy its strongest ordinary units.":
            "Jeśli rząd przeciwnika Sieć i sprzęt (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki.",
        "Discard 2 cards, then take any 1 card from your deck and shuffle your deck.":
            "Odrzuć 2 karty, następnie weź dowolną 1 kartę ze swojej talii i przetasuj talię.",
        "Play the Memory Relapse card from your deck.":
            "Zagraj kartę Nawrót pamięci ze swojej talii.",
        "×2 to your Streets row until the end of the round.":
            "×2 dla twojego rzędu Ulice do końca rundy.",
        "If the opponent's the Fire Zone row (Heroes included) totals at least 10, destroy its strongest ordinary units.":
            "Jeśli rząd przeciwnika Strefa ognia (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki.",
        "Return 1 ordinary unit (not a Spy) from your graveyard to your hand.":
            "Przywróć 1 zwykłą jednostkę (nie szpiega) ze stosu odrzuconych do ręki.",
        "Play the Towerfall card from your deck.":
            "Zagraj kartę Upadek wieży ze swojej talii.",
        "×2 to your Net & Gear row until the end of the round.":
            "×2 dla twojego rzędu Sieć i sprzęt do końca rundy.",
        "If the opponent's the Streets row (Heroes included) totals at least 10, destroy its strongest ordinary units.":
            "Jeśli rząd przeciwnika Ulice (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki.",
        "Look at 3 random cards in your opponent's hand.":
            "Zobacz 3 losowe karty w ręce przeciwnika.",
        "Look at the top 3 cards of your deck, draw 1, and put the rest on the bottom.":
            "Zobacz 3 wierzchnie karty swojej talii, dobierz 1, a resztę odłóż na spód.",
        "Cancel your opponent's unused leader ability.":
            "Anuluj niewykorzystaną zdolność lidera przeciwnika.",
        "Swap an ordinary unit on your side (including a Spy) back to your hand. The replacement token has 0 power.":
            "Zamień zwykłą jednostkę po swojej stronie (w tym szpiega) z powrotem do ręki. Żeton zastępczy ma 0 siły.",
        "×2 to ordinary units in your row until the end of the round.":
            "×2 dla zwykłych jednostek w twoim rzędzie do końca rundy.",
        "Destroy the strongest ordinary units on the entire board.":
            "Zniszcz najsilniejsze zwykłe jednostki na całej planszy.",
        "Ordinary units in the Streets of both sides have 1 power.":
            "Zwykłe jednostki w rzędzie Ulice po obu stronach mają 1 siły.",
        "Same for the Fire Zone.": "To samo dla Strefy ognia.",
        "Same for the Net & Gear row.": "To samo dla rzędu Sieć i sprzęt.",
        "Remove row effects.": "Usuń efekty rzędu.",
        "Double the strength of non-Hero units in your Close Combat row until the end of the round.":
            "Podwój siłę jednostek innych niż bohaterowie w twoim rzędzie walki wręcz do końca rundy.",
        "Revive 1 random unit from your graveyard (no Heroes).":
            "Wskrześ 1 losową jednostkę ze stosu odrzuconych (bez bohaterów).",
        "If the opponent's siege row (Heroes included) totals at least 10, destroy its strongest ordinary units.":
            "Jeśli rząd oblężniczy przeciwnika (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki.",

        // ---- Star Wars leader abilities ----------------------------------
        "Play Asteroid Field from your deck.":
            "Zagraj Pole asteroid ze swojej talii.",
        "Double the strength of your Ranged row until the end of the round.":
            "Podwój siłę swojego rzędu dystansowego do końca rundy.",
        "If the opponent's Close Combat (Heroes included) totals at least 10, destroy its strongest ordinary units.":
            "Jeśli rząd walki wręcz przeciwnika (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki.",
        "Play Ion Storm from your deck.":
            "Zagraj Burzę jonową ze swojej talii.",
        "Double the strength of your Siege row until the end of the round.":
            "Podwój siłę swojego rzędu oblężniczego do końca rundy.",
        "If the opponent's Ranged (Heroes included) totals at least 10, destroy its strongest ordinary units.":
            "Jeśli rząd dystansowy przeciwnika (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki.",
        "Play Sandstorm from your deck.":
            "Zagraj Burzę piaskową ze swojej talii.",
        "If the opponent's Siege (Heroes included) totals at least 10, destroy its strongest ordinary units.":
            "Jeśli rząd oblężniczy przeciwnika (z bohaterami) ma co najmniej 10, zniszcz jego najsilniejsze zwykłe jednostki.",
        "Swap an ordinary unit on your side (including a Spy) back to your hand.":
            "Zamień zwykłą jednostkę po swojej stronie (w tym szpiega) z powrotem do ręki.",
        "Double the strength of ordinary units in your row until the end of the round.":
            "Podwój siłę zwykłych jednostek w swoim rzędzie do końca rundy.",
        "Ordinary units in Close Combat on both sides have 1 power.":
            "Zwykłe jednostki walki wręcz po obu stronach mają 1 siły.",
        "Ordinary units in Ranged on both sides have 1 power.":
            "Zwykłe jednostki dystansowe po obu stronach mają 1 siły.",
        "Ordinary units in Siege on both sides have 1 power.":
            "Zwykłe jednostki oblężnicze po obu stronach mają 1 siły.",
        "Remove weather effects.": "Usuń efekty pogodowe.",

        // ---- Faction names ------------------------------------------------
        "Northern Realms": "Królestwa Północy",
        "Nilfgaardian Empire": "Cesarstwo Nilfgaardu",
        "Monsters": "Potwory",
        "Skellige": "Skellige",
        "Brothel": "Burdel",
        "Crew": "Załoga",
        "Edgerunners": "Edgerunners",
        "Corporations": "Korporacje",
        "Night City Gangs": "Gangi Night City",
        "Legends & Blackwall": "Legends & Blackwall",
        "Arasaka": "Arasaka",
        "Militech": "Militech",
        "Mercenaries & Afterlife": "Mercenaries & Afterlife",
        "Nomads & Badlands": "Nomadzi i Badlands",
        "Rebels and Jedi": "Rebelianci i Jedi",
        "Empire and Sith": "Imperium i Sith",
        "Republic Clones": "Klonowe Wojska Republiki",
        "Bounty Hunters": "Łowcy nagród",
        "Droids and Machines": "Droidy i maszyny",

        // ---- Faction descriptions / perks --------------------------------
        "Draw a card at the start of a round won. Forge an army of humans with leader Foltest.":
            "Dobierz kartę na początku wygranej rundy. Zbuduj armię ludzi z liderem Foltestem.",
        "Draw on win": "Dobór po wygranej",
        "Win the round if the score is tied. The Emperor's legions do not fail.":
            "Wygrywaj rundę przy remisie. Legiony Imperatora nie zawodzą.",
        "Wins draws": "Wygrywa remisy",
        "One random Monster card remains after each round. Overwhelming numbers.":
            "Jedna losowa karta Potwora zostaje po każdej rundzie. Przytłaczająca liczebność.",
        "Card stays": "Karta zostaje",
        "Choose who goes first at the start of the game. Ambush tactics.":
            "Wybierz, kto zaczyna na początku gry. Taktyka zasadzek.",
        "Goes first": "Zaczyna pierwszy",
        "Two discard pile cards return to the battlefield at round start. Viking resilience.":
            "Dwie karty ze stosu odrzuconych wracają na pole bitwy na początku rundy. Wikingowska wytrwałość.",
        "Resurrect 2": "Wskrzesza 2",
        "After a lost round, draw a card. A standalone Witcher 1 deck using The Witcher 3 neutral, weather and special cards.":
            "Po przegranej rundzie dobierz kartę. Samodzielna talia Wiedźmina 1 korzystająca z neutralnych, pogodowych i specjalnych kart Wiedźmina 3.",
        "Draw on loss": "Dobór po przegranej",
        "Draw a card from your deck whenever you win a round.":
            "Dobierz kartę ze swojej talii po wygraniu rundy.",
        "Wins any round that ends in a draw.": "Wygrywa każdą rundę zakończoną remisem.",
        "Keeps a random Unit Card out after each round.":
            "Zatrzymuje losową kartę jednostki po każdej rundzie.",
        "Decides who takes first turn.": "Decyduje, kto wykonuje pierwszy ruch.",
        "2 random cards from the graveyard are placed on the battlefield at the start of the third round.":
            "Na początku trzeciej rundy 2 losowe karty ze stosu odrzuconych trafiają na pole bitwy.",
        "Control, espionage and discipline. Wins tied rounds.":
            "Kontrola, szpiegostwo i dyscyplina. Wygrywa remisowe rundy.",
        "Heavy firepower, armor and tactical pressure. Draws a card after a won round.":
            "Ciężka siła ognia, pancerz i presja taktyczna. Dobiera kartę po wygranej rundzie.",
        "Fast tempo and crew synergy. One random ordinary unit survives after round one.":
            "Szybkie tempo i synergia załogi. Jedna losowa zwykła jednostka przetrwa po pierwszej rundzie.",
        "Flexible crews and recovery. Choose who takes the first turn and redraw up to three cards.":
            "Elastyczne ekipy i regeneracja. Wybierz, kto zaczyna, i przerysuj do trzech kart.",
        "Crowds, brotherhood and chaos. Recover a random ordinary unit after a lost round.":
            "Tłumy, braterstwo i chaos. Odzyskaj losową zwykłą jednostkę po przegranej rundzie.",
        "Mobile units and row-to-row maneuvering. Draw an extra card at game start.":
            "Mobilne jednostki i manewrowanie między rzędami. Dobierz dodatkową kartę na starcie.",
        "Draw 1 card after winning a round.": "Dobierz 1 kartę po wygraniu rundy.",
        "Support: three Morale cards and two pairs.":
            "Wsparcie: trzy karty Morale i dwie pary.",
        "At the start of round 3, 2 random ordinary units (not Spies) return from your graveyard to the board.":
            "Na początku rundy 3 dwie losowe zwykłe jednostki (nie szpiedzy) wracają ze stosu odrzuconych na planszę.",
        "Round 3: revive 2 ordinary units (not Spies). Pairs double each other's power.":
            "Runda 3: wskrześ 2 zwykłe jednostki (nie szpiegów). Pary podwajają nawzajem swoją siłę.",
        "Character pairs: three duets that double each other's power.":
            "Pary postaci: trzy duety, które nawzajem podwajają swoją siłę.",
        "Win rounds that end in a draw.": "Wygrywa rundy zakończone remisem.",
        "Bond: two squads of 3 copies.": "Więź: dwa oddziały po 3 kopie.",
        "After round 1, a random ordinary unit (not a Spy) stays on the board.":
            "Po rundzie 1 losowa zwykła jednostka (nie szpieg) pozostaje na planszy.",
        "Brotherhood: two groups of 3 copies.": "Bractwo: dwie grupy po 3 kopie.",
        "You decide who starts round 1.": "Decydujesz, kto zaczyna rundę 1.",
        "Mix: one Brotherhood group and one Bond pair.":
            "Miks: jedna grupa Bractwa i jedna para Więzi.",
        "Draw 1 card after losing a round.": "Dobierz 1 kartę po przegraniu rundy.",
        "A Witcher 1 deck: uses The Witcher 3 neutral, weather and special cards.":
            "Talia Wiedźmina 1: korzysta z neutralnych, pogodowych i specjalnych kart Wiedźmina 3.",
        "Spark of Hope: your Morale cards give +2 instead of +1.":
            "Iskra nadziei: twoje karty Morale dają +2 zamiast +1.",
        "Morale support and pair synergy.": "Wsparcie Morale i synergia par.",
        "Iron Discipline: weather cannot reduce the strength of your ordinary units below 2.":
            "Żelazna dyscyplina: pogoda nie może obniżyć siły twoich zwykłych jednostek poniżej 2.",
        "Bonded troops and resilient board control.":
            "Zżyte oddziały i odporna kontrola planszy.",
        "Brotherhood: once per match, when you play a Brotherhood card, draw 1 card.":
            "Bractwo: raz na mecz, gdy zagrasz kartę Bractwa, dobierz 1 kartę.",
        "Muster swarms and clone synergy.": "Rojowe zwoływanie jednostek i synergia klonów.",
        "Contract: the first time you play a Spy in a match, draw an extra card.":
            "Kontrakt: pierwszy raz, gdy zagrasz szpiega w meczu, dobierz dodatkową kartę.",
        "Pair hunters and risky spy plays.": "Łowcy par i ryzykowne zagrania szpiegami.",
        "Repair Protocol: rounds 2 and 3 revive a random unit (3 strength or less).":
            "Protokół naprawy: rundy 2 i 3 wskrzeszają losową jednostkę (siła 3 lub mniej).",

        // ---- Leader titles (character names stay as-is) -------------------
        "Crach an Craite": "Crach an Craite",
        "Emhyr var Emreis - Emperor of Nilfgaard": "Emhyr var Emreis - Cesarz Nilfgaardu",
        "Emhyr var Emreis - His Imperial Majesty": "Emhyr var Emreis - Jego Cesarska Mość",
        "Emhyr var Emreis - Invader of the North": "Emhyr var Emreis - Najeźdźca Północy",
        "Emhyr var Emreis - The Relentless": "Emhyr var Emreis - Nieustępliwy",
        "Emhyr var Emreis - the White Flame": "Emhyr var Emreis - Biały Płomień",
        "Eredin - Bringer of Death": "Eredin - Zwiastun Śmierci",
        "Eredin - Commander of the Red Riders": "Eredin - Dowódca Czerwonych Jeźdźców",
        "Eredin - Destroyer of Worlds": "Eredin - Niszczyciel Światów",
        "Eredin - King of the Wild Hunt": "Eredin - Król Dzikiego Gonu",
        "Eredin Bréacc Glas - The Treacherous": "Eredin Bréacc Glas - Zdradziecki",
        "Foltest - King of Temeria": "Foltest - Król Temerii",
        "Foltest - Lord Commander of the North": "Foltest - Lord Dowódca Północy",
        "Foltest - Son of Medell": "Foltest - Syn Medella",
        "Foltest - The Siegemaster": "Foltest - Mistrz Oblężenia",
        "Foltest - The Steel-Forged": "Foltest - Hartowany Stalą",
        "Francesca Findabair - Daisy of the Valley": "Francesca Findabair - Stokrotka z Doliny",
        "Francesca Findabair - Hope of the Aen Seidhe": "Francesca Findabair - Nadzieja Aen Seidhe",
        "Francesca Findabair - Pureblood Elf": "Francesca Findabair - Elfka Czystej Krwi",
        "Francesca Findabair - Queen of Dol Blathanna": "Francesca Findabair - Królowa Dol Blathanna",
        "Francesca Findabair - the Beautiful": "Francesca Findabair - Piękna",
        "King Bran": "Król Bran",
        "Mr. Hands": "Pan Hands",
        "Mr. Blue Eyes": "Pan Niebieskie Oczy",
        "Garry the Prophet": "Garry Prorok",
        "Emperor Palpatine": "Imperator Palpatine",
        "Grand Moff Tarkin": "Wielki Moff Tarkin",
        "Admiral Piett": "Admirał Piett",
        "General Veers": "Generał Veers",
        "Commander Wolffe": "Dowódca Wolffe",
        "Commander Gree": "Dowódca Gree",
        "Commander Bly": "Dowódca Bly",
        "Commander Fox": "Dowódca Fox",

        // ---- Ability names (generic labels only) --------------------------
        "Aldecaldos bond": "Więź Aldecaldos",
        "Arasaka coordination": "Koordynacja Arasaka",
        "Armed for war": "Gotowi do wojny",
        "Barghest formation": "Formacja Barghest",
        "Blackwall disruption": "Zakłócenie Blackwall",
        "Blackwall reset": "Reset Blackwall",
        "Call for backup": "Wezwanie wsparcia",
        "Cancel Leader": "Anuluj lidera",
        "Clean Sky / Restart": "Czyste niebo / Restart",
        "Cleave": "Rozcięcie",
        "Cleave Row": "Rozcięcie rzędu",
        "Convoy supply": "Zaopatrzenie konwoju",
        "Crew synergy": "Synergia załogi",
        "Cyberpsychopath rampage": "Amok cyberpsychopaty",
        "Cyberware overload": "Przeciążenie cyberwszczepów",
        "Delamain's single draw": "Pojedynczy dobór Delamaina",
        "Drone support": "Wsparcie dronów",
        "General of Militech": "Generał Militech",
        "Heavy armor": "Ciężki pancerz",
        "Maine's crew": "Załoga Maine'a",
        "MaxTac strike": "Uderzenie MaxTac",
        "Mercenary assault": "Szturm najemników",
        "Operational Commander": "Dowódca operacyjny",
        "Overloaded system": "Przeciążony system",
        "Pair": "Para",
        "Peek Deck": "Podejrzyj talię",
        "Peek Hand": "Podejrzyj rękę",
        "Play Special Card": "Zagraj kartę specjalną",
        "Rebecca's backup": "Wsparcie Rebeki",
        "Revive Random": "Wskrześ losowo",
        "Revive to Hand": "Wskrześ do ręki",
        "Row Buff": "Wzmocnienie rzędu",
        "Street enforcer": "Egzekutor ulic",
        "Street fire": "Ogień uliczny",
        "System Overload": "Przeciążenie systemu",
        "Tactical Officer": "Oficer taktyczny",
        "Tutor": "Wyszukanie karty",
        "Unstable relic": "Niestabilny relikt",
        "V — Afterlife Legend": "V — Legenda Afterlife",
        "Falka (Season 2)": "Falka (Sezon 2)",
        "Lucy (Moon Netrunner)": "Lucy (Netrunnerka z Księżyca)",
        "Lucy (Netrunner from the Moon)": "Lucy (Netrunnerka z Księżyca)",

        // ---- Selective card-name localization (generic words only) -------
        "MaxTac Squadron": "Szwadron MaxTac",
        "MaxTac Heavy": "Ciężki MaxTac",
        "MaxTac Unit": "Jednostka MaxTac",
        "Corporate Guard": "Ochroniarz korporacji",
        "Corporate Netrunner": "Netrunner korporacji",
        "Corpo Security": "Ochrona korporacji",
        "Arasaka Intelligence Agent": "Agent wywiadu Arasaka",
        "Arasaka Technician": "Technik Arasaka",
        "Arasaka Sharpshooter": "Snajper Arasaka",
        "Field Operator": "Operator polowy",
        "Trauma Team Operatives": "Operatorzy Trauma Team",
        "Red Squadron": "Czerwony szwadron",
        "Rogue Squadron": "Szwadron Rogue",
        "501st Trooper": "Żołnierz 501.",
        "212th Trooper": "Żołnierz 212.",
        "Stormtrooper": "Szturmowiec",
        "Snowtrooper": "Śnieżny szturmowiec",
        "TIE Fighter": "Myśliwiec TIE",
        "AT-ST Walker": "Chodzik AT-ST",
        "Emperor's Royal Guard": "Gwardia królewska Imperatora",
        "Death Star": "Gwiazda Śmierci",
        "Viper Probe Droid": "Sonda Viper",
        "Biker Scout": "Zwiadowca na moto",
        "Pit Droid": "Droid z sadzawki",
        "Japantown Jonin": "Jonin z Japantown",
        "Heywood Ripperdoc": "Ripperdoc z Heywood",
        "Pacifica Netrunner": "Netrunner z Pacificy",
        "Mox Inciters": "Podżegacze Mox",
        "Valentino Guerrera": "Gerylas Valentino",
        "Animals Wrecker": "Rozbójnik Animals",
        "Jacked-In Voodoo Boy": "Podłączony chłopiec Voodoo",

        // ---- Poker mode ---------------------------------------------------
        "Poker Rules": "Zasady pokera",
        "Poker rules": "Zasady pokera",
        "Row combos": "Kombinacje rzędów",
        "4 OF A KIND": "KARET",
        "FULL HOUSE": "FULL",
        "ALL DIFFERENT": "WSZYSTKIE RÓŻNE",
        "5 IN A ROW": "STRIT",
        "3 OF A KIND": "TRÓJKA",
        "TWO PAIRS": "DWIE PARY",
        "ONE PAIR": "JEDNA PARA",
        "NO COMBO": "BRAK KOMBINACJI",
        "BLOCKED": "ZABLOKOWANY",
        "Four cards with the same power.": "Cztery karty o tej samej sile.",
        "Three cards with the same power plus a pair.":
            "Trzy karty o tej samej sile plus para.",
        "Five cards with different powers that are not a run.":
            "Pięć kart o różnych siłach, które nie tworzą strita.",
        "Five powers in a row, for example 2-3-4-5-6.":
            "Pięć kolejnych sił, na przykład 2-3-4-5-6.",
        "Three cards with the same power.": "Trzy karty o tej samej sile.",
        "Two different pairs, for example 6-6-3-3-9.":
            "Dwie różne pary, na przykład 6-6-3-3-9.",
        "Two cards with the same power.": "Dwie karty o tej samej sile.",
        "No matching powers and no run.": "Brak pasujących sił i brak strita.",
        "Poker is one showdown: each of your rows duels the row opposite it. You may place any unit in any of your three rows. The better combo wins the row; equal combos are decided by the row's power. Win 2 of 3 rows to win the match.":
            "Poker to jedno starcie: każdy z twoich rzędów walczy z rzędem naprzeciwko. Możesz umieścić dowolną jednostkę w dowolnym z trzech swoich rzędów. Lepsza kombinacja wygrywa rząd; przy równych kombinacjach decyduje siła rzędu. Wygraj 2 z 3 rzędów, aby wygrać mecz.",
        "Any unit may go into any of your three rows - its printed row does not restrict it. Spies keep their spy rule.":
            "Każda jednostka może trafić do dowolnego z trzech twoich rzędów - wydrukowany rząd jej nie ogranicza. Szpiedzy zachowują swoją zasadę.",
        "Top combo beats the one below it. Pairs and 3 or 4 of a kind count with any number of cards in the row; all-different, run and full house need exactly 5.":
            "Wyższa kombinacja bije niższą. Pary, trójka i kareta liczą się przy dowolnej liczbie kart w rzędzie; wszystkie różne, strit i full wymagają dokładnie 5 kart.",
        "A 6th card cancels the combo. An enemy spy in the row lowers it by one step.":
            "Szósta karta anuluje kombinację. Wrogi szpieg w rzędzie obniża ją o jeden stopień.",
        "Scorch burns one card from the best combo on the enemy side. Heroes are immune.":
            "Pożoga niszczy jedną kartę z najlepszej kombinacji przeciwnika. Bohaterowie są odporni.",
        "Cards with 0 power fill a slot but never count toward a combo.":
            "Karty o sile 0 zajmują miejsce, ale nigdy nie liczą się do kombinacji.",
        "Decks have no weather or special cards, and leaders have no abilities.":
            "Talie nie mają kart pogodowych ani specjalnych, a liderzy nie mają zdolności.",
        "Open this panel any time with the ? button in the corner.":
            "Otwórz ten panel w dowolnym momencie przyciskiem ? w rogu.",
        "An enemy spy in this row blocks the combo bonus.":
            "Wrogi szpieg w tym rzędzie blokuje bonus kombinacji.",
        "This row has more than 5 cards, so it earns no combo bonus.":
            "W tym rzędzie jest więcej niż 5 kart, więc nie daje bonusu kombinacji.",
        "An enemy spy in this row lowers the hand by one step.":
            "Wrogi szpieg w tym rzędzie obniża układ o jeden stopień.",
        "The bonus counts once this row has exactly 5 friendly cards.":
            "Bonus liczy się, gdy w tym rzędzie jest dokładnie 5 twoich kart.",
        // ---- Online lobby -------------------------------------------------
        "Play online with a friend": "Zagraj online ze znajomym",
        "Online 1 vs 1": "Online 1 na 1",
        "Challenge a friend over the internet": "Rzuć wyzwanie znajomemu przez internet",
        "Create a room": "Utwórz pokój",
        "Host a private match and invite a friend.": "Utwórz prywatny pokój i zaproś znajomego.",
        "Join a room": "Dołącz do pokoju",
        "Enter the code shared by your friend.": "Wpisz kod otrzymany od znajomego.",
        "Your room": "Twój pokój",
        "Your room details will appear here after you create or join a room.":
            "Szczegóły pokoju pojawią się tutaj po utworzeniu pokoju lub dołączeniu do niego.",
        "Reconnect to room": "Połącz ponownie z pokojem",
        "Create a private room or join a friend with a six-character code.":
            "Utwórz prywatny pokój lub dołącz do znajomego za pomocą kodu składającego się z sześciu znaków.",
        "Waiting for a player to join or reconnect…": "Oczekiwanie na dołączenie lub ponowne połączenie gracza…",
        "Connection lost. Reconnect to return to the same room.":
            "Połączenie zostało utracone. Połącz się ponownie, aby wrócić do tego samego pokoju.",
        "Opponent disconnected. The room remains open for them to rejoin.":
            "Przeciwnik rozłączył się. Pokój pozostaje otwarty, aby mógł ponownie dołączyć.",
        "The other player left. Your room is still open.":
            "Drugi gracz opuścił pokój. Twój pokój pozostaje otwarty.",
        "The host closed the room. You can join again with a new invite.":
            "Gospodarz zamknął pokój. Możesz dołączyć ponownie za pomocą nowego zaproszenia.",
        "Reconnecting to your room…": "Ponowne łączenie z pokojem…",
        "Could not reconnect. Check your connection and try again.":
            "Nie udało się połączyć ponownie. Sprawdź połączenie i spróbuj jeszcze raz.",
        "Could not restore the room connection. Close the room and join again.":
            "Nie udało się przywrócić połączenia z pokojem. Zamknij pokój i dołącz ponownie.",
        "This room no longer has a valid code. Join again with your friend's code.":
            "Ten pokój nie ma już prawidłowego kodu. Dołącz ponownie, używając kodu od znajomego.",
        "The opponent's move was not accepted. The board has been resynchronized; ask them to try again.":
            "Ruch przeciwnika nie został zaakceptowany. Plansza została ponownie zsynchronizowana. Poproś o ponowną próbę.",
        "The room handshake was not completed. Both players should refresh the game and reconnect.":
            "Nie udało się zakończyć uzgadniania pokoju. Obaj gracze powinni odświeżyć grę i połączyć się ponownie.",
        "Connection handshake timed out. Check your internet and try reconnecting.":
            "Przekroczono czas łączenia. Sprawdź internet i spróbuj ponownie.",
        "The two players are using different game versions. Reload the page on both devices, then reconnect.":
            "Obaj gracze używają różnych wersji gry. Odśwież stronę na obu urządzeniach i połącz się ponownie.",
        "There is no active online room.": "Brak aktywnego pokoju online.",
        "The selected deck is incomplete.": "Wybrana talia jest niekompletna.",
        "The connection is unavailable. Reconnect before saving your deck.":
            "Połączenie jest niedostępne. Połącz się ponownie przed zapisaniem talii.",
        "The other player left the room.": "Drugi gracz opuścił pokój.",
        "Play with a friend · Online 1 vs 1":
            "Zagraj ze znajomym · Online 1 na 1",
        "Online 1 vs 1": "Online 1 na 1",
        "Direct peer-to-peer match over WebRTC. No game server: cards go straight between the two browsers.":
            "Bezpośredni mecz peer-to-peer przez WebRTC. Bez serwera gry: karty idą prosto między przeglądarkami.",
        "Back to menu": "Powrót do menu",
        "Not connected": "Brak połączenia",
        "Create room": "Utwórz pokój",
        "Join room": "Dołącz do pokoju",
        "Room code": "Kod pokoju",
        "Connect": "Połącz",
        "Room": "Pokój",
        "Invite link": "Link zaproszenia",
        "Copy invite link": "Kopiuj link zaproszenia",
        "Waiting for the other player…": "Oczekiwanie na drugiego gracza…",
        "Both players connected": "Obaj gracze połączeni",
        "Connection closed": "Połączenie zamknięte",
        "Choose deck": "Wybierz talię",
        "Start match": "Rozpocznij mecz",
        "How it works": "Jak to działa",
        "Host": "Gospodarz",
        "Guest": "Gość",
        "Deck ready": "Talia gotowa",
        "Choosing deck": "Wybiera talię",
        "No players yet.": "Brak graczy.",
        "Invite link copied.": "Skopiowano link zaproszenia.",
        "Connected to the host.": "Połączono z gospodarzem.",
        "Connected. Choose your deck to get ready.":
            "Połączono. Wybierz talię, aby być gotowym.",
        "The connection was closed.": "Połączenie zostało zamknięte.",
        "The other player left the room.": "Drugi gracz opuścił pokój.",
        "Creating a room…": "Tworzenie pokoju…",
        "Room created. Share the code or invite link.":
            "Pokój utworzony. Udostępnij kod lub link zaproszenia.",
        "Connecting to the room…": "Łączenie z pokojem…",
        "Enter the 6-character room code from your friend.":
            "Wpisz 6-znakowy kod pokoju od znajomego.",
        "No room found with that code. Ask your friend to check it.":
            "Nie znaleziono pokoju o tym kodzie. Poproś znajomego o sprawdzenie.",
        "That room code is already in use. Try creating the room again.":
            "Ten kod pokoju jest już zajęty. Spróbuj utworzyć pokój ponownie.",
        "The PeerJS library did not load. Check your connection and reload.":
            "Nie udało się wczytać biblioteki PeerJS. Sprawdź połączenie i odśwież stronę.",
        "The Classic online engine is not loaded.":
            "Silnik trybu Classic online nie został wczytany.",
        "Beta: the lobby and deck handshake work now; live match synchronisation is the next milestone.":
            "Beta: lobby i wymiana talii już działają; synchronizacja meczu to kolejny etap.",
        "Both decks are ready. Live match synchronisation arrives in the next milestone.":
            "Obie talie są gotowe. Synchronizacja meczu pojawi się w kolejnym etapie.",
        "Match synchronisation is not available in this build yet.":
            "Synchronizacja meczu nie jest jeszcze dostępna w tej wersji."
    };

    // Whitespace-normalized lookup (source data sometimes contains tabs or
    // double spaces inside descriptions).
    var NORM = {};
    Object.keys(PL).forEach(function (key) {
        NORM[key.replace(/\s+/g, " ").trim()] = PL[key];
    });

    // Phrases used inside composed strings, longest first so a shorter phrase
    // never eats part of a longer one. A few very short labels still need to
    // work inside a concatenated ability description.
    var EXTRA_PHRASES = [["Hero.", "Bohater."], ["Spy.", "Szpieg."]];
    var PHRASES = EXTRA_PHRASES.concat(Object.keys(NORM)
        .filter(function (key) { return key.length >= 16; })
        .sort(function (a, b) { return b.length - a.length; })
        .map(function (key) { return [key, NORM[key]]; }));

    // Interpolated strings that cannot live in the static dictionary.
    var RULES = [
        [/^(\d+)\s*\/\s*(\d+)\s+redraws left$/i,
            function (m) { return m[1] + " / " + m[2] + " pozostałych przerysowań"; }],
        [/^Round (\d+)$/i, function (m) { return "Runda " + m[1]; }],
        [/^LEADER PICK · (\d+) of (\d+) · Your opponent receives the other leader$/i,
            function (m) { return "WYBÓR LIDERA · " + m[1] + " z " + m[2] + " · Przeciwnik dostaje drugiego lidera"; }],
        [/^CARD PICK · (\d+) of (\d+) · Choose one, opponent receives the other$/i,
            function (m) { return "WYBÓR KARTY · " + m[1] + " z " + m[2] + " · Wybierz jedną, przeciwnik dostaje drugą"; }],
        [/^Choose leader: (.+)$/i, function (m) { return "Wybierz lidera: " + m[1]; }],
        [/^Choose card: (.+)$/i, function (m) { return "Wybierz kartę: " + m[1]; }],
        [/^Power (\d+)$/i, function (m) { return "Siła " + m[1]; }],
        [/^Step (\d+) of (\d+) - Choose Your Leader \(Opponent gets the other\)$/i,
            function (m) { return "Krok " + m[1] + " z " + m[2] + " - Wybierz lidera (przeciwnik dostaje drugiego)"; }],
        [/^Pick (\d+) of (\d+) - Choose 1 card \(Opponent gets the other\)$/i,
            function (m) { return "Wybierz " + m[1] + " z " + m[2] + " - Wybierz 1 kartę (przeciwnik dostaje drugą)"; }],
        [/^Online draft - pick (\d+) of (\d+)$/i,
            function (m) { return "Draft online - wybierz " + m[1] + " z " + m[2]; }],
        [/^Online draft - pick (\d+)$/i,
            function (m) { return "Draft online - wybierz " + m[1]; }],
        [/^Your Deck: (\d+) cards \((\d+) power\) vs Opponent: (\d+) cards \((\d+) power\)$/i,
            function (m) {
                return "Twoja talia: " + m[1] + " kart (siła " + m[2] + ") vs Przeciwnik: " +
                    m[3] + " kart (siła " + m[4] + ")";
            }],
        [/^Redraw (.+)$/i, function (m) { return "Przerysuj " + m[1]; }],
        [/^(.+) \(spy -1\)$/i, function (m) { return m[1] + " (szpieg -1)"; }],
        [/^Your deck must have no more than (\d+) special cards\.?$/i,
            function (m) { return "Talia może mieć maksymalnie " + m[1] + " kart specjalnych."; }],
        [/^Deck contains (\d+)\/(\d+) available (.+) cards$/i,
            function (m) {
                return "Talia zawiera " + m[1] + "/" + m[2] + " dostępnych kart: " + m[3];
            }],
        [/^'(.+)' is cannot be used as a leader$/i,
            function (m) { return "'" + m[1] + "' nie może być użyty jako lider"; }],
        [/^Leader '(.+)' doesn't match deck faction '(.+)'\.$/i,
            function (m) {
                return "Lider '" + m[1] + "' nie pasuje do frakcji talii '" + m[2] + "'.";
            }],
        [/^ID (\d+) does not correspond to a card\.$/i,
            function (m) { return "ID " + m[1] + " nie odpowiada żadnej karcie."; }],
        [/^'(.+)' cannot be used in a deck of faction type '(.+)'$/i,
            function (m) {
                return "'" + m[1] + "' nie może być użyta w talii typu frakcji '" + m[2] + "'";
            }],
        [/^'(.+)' is not part of (.+)\.$/i,
            function (m) {
                var pool = {
                    "the Cyberpunk card pool": "puli kart Cyberpunk",
                    "the Star Wars card pool": "puli kart Gwiezdnych wojen",
                    "this deck's card pool": "puli kart tej talii"
                }[m[2]] || m[2];
                return "'" + m[1] + "' nie należy do " + pool + ".";
            }],
        [/^Continue importing deck\?$/i,
            function () { return "Kontynuować import talii?"; }]
    ];

    function translateString(raw) {
        if (lang !== "pl" || typeof raw !== "string" || !raw) return raw;
        var match = raw.match(/^(\s*)([\s\S]*?)(\s*)$/);
        if (!match) return raw;
        var lead = match[1];
        var core = match[2];
        var trail = match[3];
        if (!core || core.length > 4000) return raw;

        var out = PL[core];
        if (out === undefined) {
            for (var i = 0; i < RULES.length; i++) {
                var m = core.match(RULES[i][0]);
                if (m) { out = RULES[i][1](m); break; }
            }
        }
        if (out === undefined) {
            var norm = core.replace(/\s+/g, " ").trim();
            out = NORM[norm];
            if (out === undefined && norm.length >= 16) {
                var s = norm;
                var changed = false;
                for (var p = 0; p < PHRASES.length; p++) {
                    if (s.indexOf(PHRASES[p][0]) !== -1) {
                        s = s.split(PHRASES[p][0]).join(PHRASES[p][1]);
                        changed = true;
                    }
                }
                if (changed) out = s;
            }
        }
        if (out === undefined) return raw;
        return lead + out + trail;
    }

    // ---- DOM translation -------------------------------------------------
    var textSource = new WeakMap();   // Text node -> English source
    var textApplied = new WeakMap();  // Text node -> last value we wrote
    var attrSource = new WeakMap();   // Element -> { attr: English source }
    var attrApplied = new WeakMap();  // Element -> { attr: last value we wrote }
    var SKIP = "script, style, noscript, textarea, #seo-copy, #lang-toggle, [data-i18n-ignore]";
    var ATTRS = ["title", "aria-label", "placeholder", "data-title", "alt"];
    var applying = false;

    function shouldSkip(node) {
        var el = node.nodeType === 1 ? node : node.parentElement;
        return !!(el && el.closest && el.closest(SKIP));
    }

    function translateTextNode(node) {
        if (!node || node.nodeType !== 3 || shouldSkip(node)) return;
        var current = node.nodeValue;
        if (!current || !current.trim()) return;
        // Power counters and timers change constantly; skip pure numbers/symbols.
        if (!/[A-Za-z]/.test(current)) return;
        var source;
        var stored = textSource.get(node);
        if (stored !== undefined && current === textApplied.get(node)) {
            source = stored;
        } else {
            source = current;
            textSource.set(node, source);
        }
        var out = translateString(source);
        textApplied.set(node, out);
        if (out !== current) node.nodeValue = out;
    }

    function translateAttributes(el) {
        if (!el || el.nodeType !== 1) return;
        var sources = attrSource.get(el);
        var applied = attrApplied.get(el);
        if (!sources) { sources = {}; attrSource.set(el, sources); }
        if (!applied) { applied = {}; attrApplied.set(el, applied); }
        for (var i = 0; i < ATTRS.length; i++) {
            var attr = ATTRS[i];
            var current = el.getAttribute(attr);
            if (current === null || current === "") continue;
            var source;
            if (sources[attr] !== undefined && current === applied[attr]) source = sources[attr];
            else { source = current; sources[attr] = source; }
            var out = translateString(source);
            applied[attr] = out;
            if (out !== current) el.setAttribute(attr, out);
        }
    }

    function translateSubtree(root) {
        if (!root) return;
        if (root.nodeType === 3) { translateTextNode(root); return; }
        if (root.nodeType !== 1) return;
        if (shouldSkip(root)) return;
        translateAttributes(root);
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
        var node;
        while ((node = walker.nextNode())) translateTextNode(node);
        var elements = root.querySelectorAll("*");
        for (var i = 0; i < elements.length; i++) {
            if (!shouldSkip(elements[i])) translateAttributes(elements[i]);
        }
    }

    function applyAll() {
        if (!document.body) return;
        applying = true;
        try { translateSubtree(document.body); }
        finally { applying = false; }
    }

    var observer = null;
    function startObserver() {
        if (observer || typeof MutationObserver === "undefined") return;
        observer = new MutationObserver(function (mutations) {
            if (applying || lang !== "pl") return;
            applying = true;
            try {
                for (var i = 0; i < mutations.length; i++) {
                    var m = mutations[i];
                    if (m.type === "characterData") translateTextNode(m.target);
                    else if (m.type === "attributes") translateAttributes(m.target);
                    else {
                        for (var j = 0; j < m.addedNodes.length; j++) translateSubtree(m.addedNodes[j]);
                    }
                }
            } finally {
                applying = false;
            }
        });
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ATTRS
        });
    }

    function stopObserver() {
        if (observer) { observer.disconnect(); observer = null; }
    }

    // ---- Flag button -----------------------------------------------------
    function usFlagSVG() {
        var stripes = "";
        var h = 32 / 13;
        for (var i = 0; i < 13; i++) {
            stripes += '<rect x="0" y="' + (i * h).toFixed(3) + '" width="60" height="' +
                (h + 0.05).toFixed(3) + '" fill="' + (i % 2 === 0 ? "#b22234" : "#ffffff") + '"/>';
        }
        var stars = "";
        for (var r = 0; r < 5; r++) {
            for (var c = 0; c < 6; c++) {
                stars += '<circle cx="' + (2.2 + c * 3.9 + (r % 2 ? 1.95 : 0)).toFixed(2) +
                    '" cy="' + (2.1 + r * 3.0).toFixed(2) + '" r="0.72" fill="#ffffff"/>';
            }
        }
        return '<svg viewBox="0 0 60 32" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" focusable="false">' +
            stripes + '<rect width="24" height="17.23" fill="#3c3b6e"/>' + stars + "</svg>";
    }

    function plFlagSVG() {
        return '<svg viewBox="0 0 60 32" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" focusable="false">' +
            '<rect width="60" height="16" fill="#ffffff"/>' +
            '<rect y="16" width="60" height="16" fill="#dc143c"/></svg>';
    }

    function updateToggle() {
        var btn = document.getElementById("lang-toggle");
        if (!btn) return;
        btn.dataset.lang = lang;
        btn.setAttribute("aria-label", lang === "pl" ? "Przełącz na angielski" : "Switch to Polish");
        btn.setAttribute("title", lang === "pl" ? "Przełącz na angielski" : "Switch to Polish");
        var flag = btn.querySelector(".lang-flag");
        if (flag) flag.innerHTML = lang === "pl" ? plFlagSVG() : usFlagSVG();
    }

    function createToggle() {
        if (document.getElementById("lang-toggle")) { updateToggle(); return; }
        var btn = document.createElement("button");
        btn.id = "lang-toggle";
        btn.className = "lang-toggle";
        btn.type = "button";
        btn.innerHTML = '<span class="lang-flag" aria-hidden="true"></span>';
        btn.addEventListener("click", function () {
            setLang(lang === "pl" ? "en" : "pl");
        });
        document.body.appendChild(btn);
        updateToggle();
    }

    function setLang(next) {
        lang = next === "pl" ? "pl" : "en";
        try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) { /* ignore */ }
        // Keep the choice in the address bar too: file:// pages can get a fresh
        // storage area after a reload, while the query string always survives.
        try {
            var url = new URL(location.href);
            if (lang === "pl") url.searchParams.set("lang", "pl");
            else url.searchParams.delete("lang");
            history.replaceState(null, "", url.href);
        } catch (e) { /* ignore */ }
        document.documentElement.lang = lang === "pl" ? "pl" : "en";
        updateToggle();
        if (lang === "pl") {
            applyAll();
            startObserver();
        } else {
            stopObserver();
            applyAll();
        }
    }

    function translateMessage(message) {
        if (lang !== "pl" || typeof message !== "string") return message;
        return message.split("\n").map(translateString).join("\n");
    }

    // Translate programmatic messages such as alert() warnings. Warnings are
    // assembled line by line, so translate each line separately.
    try {
        var nativeAlert = window.alert;
        window.alert = function (message) {
            return nativeAlert.call(window, translateMessage(message));
        };
        var nativeConfirm = window.confirm;
        window.confirm = function (message) {
            return nativeConfirm.call(window, translateMessage(message));
        };
    } catch (e) { /* ignore */ }

    document.documentElement.lang = lang === "pl" ? "pl" : "en";

    function boot() {
        createToggle();
        if (lang === "pl") {
            applyAll();
            startObserver();
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot, { once: true });
    } else {
        boot();
    }

    window.I18n = {
        get lang() { return lang; },
        setLang: setLang,
        toggle: function () { setLang(lang === "pl" ? "en" : "pl"); },
        t: translateString,
        refresh: applyAll
    };
})();
