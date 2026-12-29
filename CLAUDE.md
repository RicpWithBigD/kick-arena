# Kick Arena

3D-Fußballspiel im Browser: 1v1, 2v2, Freistoß-Duell, Training, solo gegen Bots, online oder in K.-o.-Turnieren. Three.js + Node.js, kein Build-Schritt.
Aktueller Stand, offene Punkte und Fahrplan: `docs/STATUS.md` (nach jeder Phase aktualisieren).

## Zusammenarbeit
- Der Besitzer ist kein Programmierer: Deutsch, verständlich, Entscheidungen kurz begründen. Selbstständig arbeiten, nicht nach jedem Schritt fragen.
- Nachfragen nur bei persönlicher Präferenz, systemweiten Eingriffen, Kosten oder nicht umkehrbaren externen Aktionen.
- Nach jeder Phase Bericht: Was geändert, was funktioniert, welche Tests, was offen, Fortschritt in Prozent.
- Qualität vor Tempo. Three.js bleibt; Engine-Wechsel nur mit nachgewiesenem Vorteil.

## Git
- `develop` ist der Produktiv-Branch: Railway veröffentlicht jeden Stand, der auf GitHub dorthin gelangt. Neues auf eigenem Branch (`feature/…`) entwickeln, Zusammenführen und Hochladen nur mit Zustimmung des Besitzers. `main` nie verändern (Push-Adresse ist absichtlich ungültig gesetzt).
- Git ist systemweit installiert, dieselbe Version liegt portabel unter `.tools/git/cmd/git.exe` (nicht eingecheckt).
- Autor ist die GitHub-noreply-Adresse, damit keine private Mail veröffentlicht wird.

## Befehle
- `npm install`, `npm start` (http://localhost:8080, Port über `PORT`), `npm test` (ca. 15 s)
- `npm run balance -- 30`: misst Fairness, Tore, Pässe und Trefferquoten. Nach jeder Änderung an Physik, Bots oder Torwart ausführen.
- `npm run physics -- 12`: misst Ballphysik, Torquote nach Entfernung, Passquote und Rechenzeit.
- `npm run netcheck`: misst Ruckler und Zweikämpfe über künstlich schlechte Leitungen (ca. 25 s). Nach jeder Änderung am Netzcode ausführen.
- `npm run matchsim`: simuliert die Gegnersuche (Wartezeit, Fairness, ca. 2 s). Nach jeder Änderung an `RULES` ausführen.
- `npm run cupsim -- 100`: spielt 100 Turniere mit Ausfällen und Serverneustarts durch und prüft die Regeln (ca. 14 s). Nach jeder Änderung an `shared/cup.js` oder `server/cups.js` ausführen.
- `npm run socialsim -- 60000 <Startzahl>`: spielt Freunde, Einladungen, Gruppen und Chat mit Abstürzen zufällig durch und prüft die Regeln (ca. 15 s). Nach jeder Änderung an `server/friends.js`, `server/social.js`, `server/chat.js`, `server/messages.js` oder `server/queue.js` ausführen.
- `npm run seasonsim -- 150 <Startzahl>`: spielt Saisons mit verschiedenen Spielertypen durch (Tempo des Passes, Farmen unter Freunden). Zeigt auch die Münzen je Woche. Nach jeder Änderung an `shared/season.js` oder `shared/shop.js` ausführen.
- `npm run careersim -- 40 <Startzahl>`: rechnet Karrieren über 30 Saisons durch (Ligen, Belohnungen, Speichern nach jedem Spieltag) und misst echte Ligaspiele von Bots (ca. 20 s). Nach jeder Änderung an `shared/career.js` oder `LEVELS` ausführen.
- `node tools/drillbots.js 20 [Übung]`: künstliche Spieler (schwach, mittel, stark) spielen die Trainingsübungen, zeigt Punkte und Medaillen (ca. 30 s). Nach jeder Änderung an `shared/training.js`, `shared/drill.js`, Ballphysik oder Torwart ausführen.
- `npm run angriff`: greift einen eigenen, frisch gestarteten Server über HTTP und WebSocket an (ca. 20 s). Nach jeder Änderung an `server/app.js`, `server/guard.js` oder an Rechten und Grenzen ausführen. Nur für den eigenen Rechner, nie gegen den öffentlichen Server umbauen.
- `node tools/loadtest.js 4 20`: Last mit 4 Matches, 20 s. Betrieb und Veröffentlichung: `docs/DEPLOYMENT.md`.
- `http://localhost:8080/?debug` stellt `window.KA` für Tests in der Konsole bereit.

## Aufbau
- `shared/`: Spiellogik, identisch auf Server, im Browser und in Tests. Kein DOM, kein Three.js, kein `Math.random` (nur `m.rng`).
  - `match.js` Ablauf und Snapshots · `player.js` Bewegung · `kick.js` Schuss, Pass, Ballkontrolle, Tackling · `ball.js` Physik · `keeper.js` Torwart · `bot.js` KI · `referee.js` Fouls/Karten/Standards · `duel.js` Freistoß-Duell · `party.js` Jubel und Enttäuschung nach Toren und Abpfiff · `kits.js` Trikots und Kontrast · `roster.js` Spielerkader: Aussehen, Frisuren, Schuhe, Zubehör · `venues.js` Stadionliste · `stats.js` Spielerwerte, Statistik, Stufen, XP · `progress.js` Rangpunkte, Ränge, Erfolge, Titel · `cup.js` Turnierbaum: Setzliste, Auslosung, Weiterkommen, Belohnung (reine Rechnung) · `season.js` Saison: Kalender, Pass, Aufgaben, Sammlung (reine Rechnung) · `shop.js` Shop: Katalog, Preise, Münzen, Kaufregeln (reine Rechnung) · `training.js` Übungen, Medaillen, Aufzeichnung, Belohnung (reine Rechnung) · `drill.js` Ablauf und Wertung einer Übung im Match · `career.js` Karriere: Ligen, Spielplan, Tabelle, Auf- und Abstieg, Saisonziele (reine Rechnung) · `chat.js` Grenzen und Säuberung von Nachrichten · `names.js` Säuberung von Namen, reservierte Namen · `fair.js` Listen für Meldungen und Maßnahmen, Prüfung der Eingaben im Match
- `server/`: `app.js` HTTP/WebSocket/Takt · `rooms.js` Lobby, Matches, Wiedereinstieg, Wertung · `queue.js` Warteschlange, Annahme, Sperren · `matchmaker.js` wer zu wem passt (reine Rechnung) · `profiles.js` Spielerprofile als Dateien (`DATA_DIR`), Journal, Tagessicherung · `cups.js` Turniere: Anmeldung, Aufruf, Ergebnis, Speicherung · `seasons.js` Wechsel von Tag, Woche und Saison, Archiv · `shop.js` Kaufanfragen, Ausrüstung speichern · `training.js` Startnummern, Nachspielen der Aufzeichnung, Buchung · `career.js` neue Saison und Anpfiff der Ligaspiele · `friends.js` Freundschaften, Anfragen, Blockierungen · `ledger.js` gemeinsame Speicherung (Protokoll, Stand, Sicherung) für Freunde und Chat · `messages.js` Nachrichten, Sichtbarkeit, Aufbewahrung · `chat.js` Rechte, Zustellung, Meldungen · `social.js` Online-Status, Einladungen, Gruppen · `guard.js` Meldungen, Auffälligkeiten, Maßnahmen, Moderation · `cases.js` deren Ablage und Fristen · `board.js` Rangliste im Speicher · `static.js` Dateien (nur freigegebene Ordner)
- `client/`: `main.js` Ablauf und Menüs · `views.js` HTML der Menüs aus Daten · `ladder.js` Ränge, Rangliste, Erfolge, Gewinn nach dem Match · `search.js` Gegnersuche und Gegenüberstellung · `cup.js`/`cup.css` Turnieransichten · `season.js`/`season.css` Ansichten der Saison · `pass.js` deren Ablauf · `wares.js`/`shop.css` Ansichten von Shop und Inventar · `shop.js` deren Ablauf · `training.js`/`training.css` Ansichten des Trainings · `drills.js` dessen Ablauf · `career.js`/`career.css` Ansichten der Karriere · `league.js` deren Ablauf · `practice.js` Trainingsplatz und Geräte · `crests.js` Profilbilder, Embleme, Trikotbilder · `social.js`/`social.css` Ansichten für Freunde, Gruppe und Einladungen · `friends.js` deren Ablauf · `talk.js`/`chat.css` Ansichten des Chats · `chat.js` dessen Ablauf · `report.js`/`fair.css` Ansichten für Melden und Hinweise der Moderation · `fair.js` deren Ablauf · `mod/` eigene Seite `/moderation` · `stage.js` Figuren, Pokal und Kameras der Menüs · `icons.js` Logo und Symbole · `menu.css` Gestaltung der Menüs · `game.js` Vorausberechnung und Glättung · `world.js` Renderer, Licht · `camera.js` Spielkamera (reine Rechnung) · `stadium.js` Rasen, Tore, Banden, Himmel · `arena.js` Tribünen, Licht, Personal, Fahnen · `crowd.js` Zuschauer · `venues.js` Licht, Himmel und Klang je Stadion · `figure.js` Spielermodell, Materialien, Detailstufen · `moves.js` wählt und mischt die Bewegungen · `director.js` Regie: Szenenkameras und Reaktionen · `replay.js` Aufzeichnung und Zeitlupe · `assets/` fertige Modelle, erzeugt mit `art/build.ps1` (Herkunft: `assets/LIZENZEN.md`) · `input.js` Tastatur, Maus, Controller · `touch.js` Stick und Knöpfe fürs Handy · `audio.js` · `net.js`
- `art/`: Blender-Pipeline für Spieler, Bewegungen, Stadion und Zuschauer (Quellen, Skripte, Anleitung in `art/README.md`). Wird nicht ausgeliefert.

## Regeln, die leicht kaputtgehen
- `stepPlayer()` darf nur von Spieler und Eingabe abhängen, sonst weicht die Vorausberechnung im Browser vom Server ab (Test vorhanden).
- Ergebnisse dürfen nie von der Reihenfolge der Spieler abhängen. Früher gewann das zuerst berechnete Team 78 von 80 Matches.
- Flugbahnen nur mit `flyBall()`/`solveShot()`/`solveRoll()` (`shared/ball.js`) vorhersagen, nie mit eigenen Formeln. Drall steht in `wx/wy/wz`; wer den Ball neu setzt, nutzt `stopBall()`, `placeBall()` oder `rollSpin()`.
- Bots müssen spiegelgleich entscheiden: beim Vergleichen von Möglichkeiten nichts überschreiben, was in die Bewertung eingeht, und Links/Rechts mit der Angriffsrichtung spiegeln (Spiegelprobe in `test/physics.test.js`).
- Körperkontakt (`separate()`) erst für alle Paare berechnen, dann anwenden; sonst zählt wieder die Reihenfolge.
- Aktionen (`sh`, `p`, `t`, `k`) sind hochzählende Zähler, keine An/Aus-Werte.
- Im Duell schießen beide auf das rechte Tor: `attackDir(m, p)` statt Teamfarbe verwenden.
- Fehlende Eingaben überbrückt der Server und rechnet sie in `catchUp()` (`shared/match.js`) nach. Neue Bewegungswerte gehören deshalb in `SELF` (`shared/player.js`).
- Karten entscheidet allein `judge()` (`shared/referee.js`) aus der Szene, ohne Zufall. Neue Gründe hinten an `REASONS` anhängen (Netzwerkformat).
- Zielhilfe am Handy und Schuss teilen sich `shotSpread()` (`shared/kick.js`) und das Ziel `tx/ty/tz`: Pfeil und Flugrichtung dürfen nie getrennt berechnet werden.
- Netzwerkeingaben immer durch `cleanInput()` schicken.
- Spielkamera nur über `VIEWS` und `chase()` in `client/camera.js` ändern, danach `test/camera.test.js`. Eigene Figur hat Vorrang vor dem Ball; ist er nicht im Bild, zeigt `#ballDir` zu ihm.
- Spielstand steht nur in `#score`, Ausdauer nur im Ring unter der Figur. Nichts davon doppelt anzeigen (auch nicht auf der Videowand).
- Schuss, Pass und Kopfball steigen beim Ballkontakt in den Clip ein (`at` in `PLAYER`, `client/moves.js`) und klingen unabhängig von der Aktionsdauer aus. Jeder neue Spielzustand braucht dort einen Eintrag. `runUp()` im Duell ist reine Darstellung, die Spiellogik kennt sie nicht.
- Szenen: Wo Figuren nach einem Tor stehen, rechnet allein der Server (`shared/party.js`), der Anstoß stellt danach alles neu auf. Kameras, Schnitte, Zeitlupe und Gesten macht nur die Regie (`client/director.js`); sie liest den Zustand und ändert nie das Spiel. Liefert sie `cam: null`, gilt die Spielkamera, deshalb nie eine Szenenkamera außerhalb der Regie setzen.
- Überspringen läuft über den Zähler `sk`; die Pause verkürzt sich erst, wenn alle Menschen zugestimmt haben (`allSkip()`, `shared/match.js`). Dauer der Torszene: `LONG`/`SHORT`, Einlauf: `OPENING`.
- Wiederholungen spielen aufgezeichnete Anzeigezustände ab (`client/replay.js`, 6 s), nie eine zweite Simulation. Anzeigezustände deshalb nach der Ausgabe nicht mehr verändern.
- Neue Torarten hinten an `GOALS` anhängen (Netzwerkformat, höchstens 10).
- Neue Ereignisse: `m.emit(...)` in `shared/`, Anzeige in `onEvent()` und Klang in `audio.js`.
- Stil: halbrealistisch, nah an TV-Fußball (Entscheidung des Besitzers). Keine echten Vereins- oder Markenzeichen.
- Figuren und Bewegungen nur über `art/pipeline/` ändern, nie die GLB-Dateien selbst. Alle Spieler teilen sich Skelett, Kleidung und Clips und bestehen aus Bausteinen (`shared/roster.js`, Anleitung „Kader erweitern“ in `art/README.md`).
- Listen in `shared/roster.js`, `FACES`, `BUILDS`, `STYLES` und `MODELS` nur hinten erweitern (Netzwerkformat und gespeicherte Auswahl). `PLAYERS[i]` gehört zu `FACES[i]`.
- Aussehen ist reine Darstellung und darf nie in die Spiellogik. Fremde Angaben immer durch `cleanLook()`; online besetzt der Server (`dressRoster()`), der Browser nur im Solo-Modus.
- Aussehen und Trikot wechseln über `Figure.dress()`/`wear()`, nie durch eine neue Figur. Verschobene Netze (`shape()`) sind gemeinsam, also nie freigeben oder verändern.
- GLB-Export nur über `bl.precise()` (`art/pipeline/bl.py`): Blender rundet sonst Drehungen auf 8 Bit, stehende Figuren zittern (Test „atmet ruhig“ in `test/graphics.test.js`).
- Statur skaliert nur die Breite (`WIDE`, `client/figure.js`); `mover.size` muss mitgehen, sonst rutschen die Füße.
- Clips bewegen die Figur nie von der Stelle. Ort und Drehung setzt allein `Figure.update()` aus der Spielphysik.
- Stadion und Zuschauer nur über `art/pipeline/stadium.py` und `crowd.py` ändern. Tormaße, Plätze und Materialnamen prüft `test/arena.test.js`.
- Zuschauer nie als einzelne Objekte: alle laufen über `buildCrowd()` (`client/crowd.js`), Haltungen stecken in einer Datentextur. `update(cam)` muss die Kamera bekommen, die gezeichnet wird, sonst fehlen Reihen. Sie dürfen nicht in `fuse()` geraten.
- Rasen und Ball nur über `tools/build_textures.py` ändern.
- Schatten rechnen mit der einfachsten Detailstufe (`detail(2)` in `updateMatrices`, `client/world.js`), danach stellt `render()` die Fassung nach `f.full` wieder her. Fassung nie an anderer Stelle umschalten.
- Neue Hilfsobjekte in der Szene in `reflect()` ausblenden, sonst landen sie in den Spiegelungen. Lichtkegel und Schein stehen dafür in `hide` (`client/arena.js`).
- Laufbewegung: Tempo und Schritt hängen über `pace()` (`client/moves.js`) zusammen, nie getrennt ändern (Füße rutschen sonst, `test/graphics.test.js`).
- Rauschen im Rasen-Shader nur über `vn()` (Nachschlagetextur); im Shader gerechnet kostete es am Handy 40 % mehr.
- Nach jeder Änderung an Modellen oder Texturen `ASSET_V` (`client/figure.js`) erhöhen, sonst mischen Browser bis zu einer Stunde alte Modelle mit neuem Code.
- Knochengewichte der Figuren müssen 1 ergeben (Test vorhanden); im Überlappungsbereich von Trikot und Hose gleiche Gewichte, sonst sticht die Hose durch.
- Trikots und Stadion eines Matches legt der Server fest (`start`-Nachricht), der Browser wählt nur im Solo-Modus selbst. Neue Trikots müssen `test/kits.test.js` bestehen.
- Reihenfolge in `shared/venues.js` und `client/venues.js` muss gleich sein.
- `AudioContext` und berechnete Klänge brauchen dieselbe Abtastrate (`RATE`), sonst bleibt der Ton stumm.
- Modusnamen an `#touch` sind CSS-Klassen: nichts wie `team` verwenden, das gestaltet schon die Lobby.
- Handy-Sonderwege hängen an `phone`/`isPhone()` (`client/touch.js`), `World.auto`/`TIERS` (`client/world.js`) und den CSS-Klassen `body.phone`/`body.touch`. Desktop-Anordnung und -Grafik dabei nicht verändern.
- Neue Anzeigen im Spiel auch für `body.touch` anordnen (quer, hochkant, Safe Area) und auf Überlagerung mit Stick und Knöpfen prüfen.
- Wann die Handy-Bedienung ausweicht, entscheidet allein `staged()` (`client/touch.js`) aus dem Spielzustand, nie ein Timer. Neue Spielphasen dort und in `test/stage.test.js` eintragen.
- Umkleide am Handy: `#stage` ist die freie Fläche, die Kamera richtet sich danach (`cam.stage` in `client/world.js`). Auswahl nie darüberlegen.
- Publikum nur aus Aufnahmen (`client/assets/crowd/`), nie berechnen und nie durch den Live-Hall schicken. Nach Änderungen an den Dateien `CROWD_V` erhöhen (Browser-Cache), Urhebernennung in den Einstellungen und auf `/audiotest` behalten (Lizenzpflicht).
- Dauerschleifen aus MP3 brauchen Überhang und `loopStart`/`loopEnd` (`LOOPS`, `client/audio.js`), sonst knackt es je nach Browser.
- Am Handy kein `ConvolverNode` im laufenden Ton: Hall kommt aus `echo()` (vorberechnet). Lautstärken nicht pro Bild steuern, sondern über `set()` in `crowd()`.
- Ton erst nach Nutzeraktion: neue Startwege über `unlock()`, nie einen eigenen `AudioContext` anlegen.
- Statistik zählt nur `shared/match.js`/`kick.js` in `m.tally`, gewertet wird allein in `settle()` (`server/rooms.js`). Der Browser meldet nie Ergebnisse. Solo-Werte bleiben getrennt auf dem Gerät.
- `TALLY` und `GROUPS` (`shared/stats.js`) nur hinten erweitern (Netzwerk- und Dateiformat). Gespeicherte Profile immer durch `cleanStats()`. Der Profilschlüssel ist geheim: nie an andere senden oder protokollieren.
- Matches bucht nur `book()` (`server/profiles.js`): erst Journal, dann Profile. `applyResult()` erkennt jede Matchkennung wieder, deshalb nie XP oder Punkte an anderer Stelle ändern (`test/progress.test.js`, `test/ranked.test.js`).
- Gegnersuche: `matchmaker.js` bleibt ohne Uhr, Netz und Zufall und darf nie von der Reihenfolge abhängen. Einen Spieler hält immer nur eines: `ticket` (sucht) oder ein Raum mit `ranked`. Wechsel nur über `add()`, `cancel()`, `fail()`, `commit()`, `dissolve()` (`server/queue.js`), dort nie auf etwas warten (`await`), sonst sind doppelte Zuteilungen möglich.
- Ranglistenspiele entstehen nur in `commit()`, nie mit Bots und nie über `join`. Punkte rechnet allein `worth()` (`server/rooms.js`), für Ankündigung und Buchung. Neue Gründe für ein Ende der Suche brauchen einen Text in `offText()` (`client/search.js`).
- Turniere: Den Baum ändern nur `advance()` und `decide()` (`shared/cup.js`), `decide()` genau einmal je Match. Ergebnisse kommen nur aus `result()`, `forfeit()`, `deserted()` und dem Ablauf der Aufruffrist (`server/cups.js`), nie aus einer Nachricht des Browsers. Turniermatches laufen in normalen Räumen mit `r.cup`; diese Räume werden nie wiederverwendet.
- Turniere speichert allein `store()` unter `DATA_DIR/.turniere/`, eine Datei je Turnier, beim Laden immer durch `cleanCup()`. Profilkennungen (`pid`) nie an Browser senden: Teams haben dort nur Nummern.
- Teams stehen ab der Auslosung fest. Fehlt jemand, spielt ein Bot unter seinem Namen, nie ein anderer Mensch. Turniere geben nie Rangpunkte; die Zusatz-XP bucht einmalig `applyCup()` über `profiles.book()`.
- Turnieransicht: am Bildschirm `treeView()`, am Handy und unter 900 Punkten Breite `roundsView()` (eine Runde je Seite). Neue Zustände in beiden und in `test/menu.test.js` eintragen.
- Freunde: Beziehungen ändern nur die Regeln in `server/friends.js`, jede Änderung ist genau eine Zeile (`put()`), auch wenn sie zwei Spieler betrifft. Neue Zeilenarten in `apply()` müssen doppelt ausgeführt dasselbe ergeben.
- Den Online-Status meldet nie der Browser: `status()` (`server/social.js`) liest ihn aus Verbindung, Raum und Suchauftrag. Vom Browser kommen nur „übt“ und „Hintergrund“ (`at`). Neue Zustände dort, in `statusLine()` (`client/social.js`) und als Farbe `s-…` in `client/social.css` eintragen.
- Nach außen geht nur die öffentliche Spieler-ID (`profiles.tag()`), nie `pid`, Schlüssel oder Adresse. Status und Statistik nur an Freunde.
- Angemeldet wird ein Spieler nur über `enroll()` (`server/social.js`) und `register()` (`server/profiles.js`), sobald er einen Namen hat, nicht erst mit dem ersten Match. Eine Spieler-ID zeigt der Browser erst, wenn der Server sie gespeichert hat (`reg`), sonst findet sie später niemand. `since` heißt weiterhin „erstes Ergebnis“, `reg` „angemeldet“. IDs liest nur `Profiles.parse()`; doppelte verhindern `tag()` und `pin()` (`test/identity.test.js`).
- Gruppen suchen nur über `search()` (`server/social.js`), das beide in eine Lobby setzt und dann `queue.enter()` benutzt. Ändert sich eine Gruppe, muss `stop()` die Suche beenden. Verschickt wird nur in `tick()`.
- Chat: Mitgliedschaft nie vom Browser glauben, `sync()` (`server/chat.js`) liest sie aus Gruppen und privaten Lobbys. Was jemand sehen darf, entscheidet allein `sees()` (`server/messages.js`). Text immer durch `cleanText()`, Bestätigung `sent` erst nach `saved()`. Kennung je Nachricht verhindert Doppelte beim Nachsenden.
- Aufbewahrung nur über `KEEP` (`server/messages.js`) ändern und in `docs/DEPLOYMENT.md` nachtragen. Gründe in `WHYS` und Sätze in `QUICK` (`shared/chat.js`) nur hinten erweitern.
- Chat im Match: nur schmale Zeile (`.slim`) und kurzer Hinweis, nie ein großes Fenster außerhalb der Pause. Klassennamen in `chat.css` vorher gegen `menu.css` prüfen (`.mini` gehört dort kleinen Knöpfen). Am Handy füllt das Fenster `visualViewport`, damit die Tastatur nichts verdeckt.
- Fair Play: Bestraft wird nie automatisch, weder wegen einer Meldung noch wegen einer Auffälligkeit. Maßnahmen entstehen nur in `record()` (`server/guard.js`) durch einen Menschen, als genau eine Zeile mit Protokolleintrag (`act` in `server/cases.js`).
- Moderatorenrechte kommen nur aus `MODERATORS` und `MODERATOR_CODE` des Servers. Nie einen Weg im Spiel bauen, der sie vergibt, und beides nie senden oder protokollieren. Niemand entscheidet über Meldungen gegen sich selbst.
- Ob jemand etwas darf, fragt der Server mit `guard.stop(pid, 'chat' | 'play' | 'all')`. Neue Online-Funktionen brauchen diese Abfrage.
- `inspect()` (`shared/fair.js`) prüft die ganze empfangene Liste, bevor überzählige Eingaben wegfallen; sonst gibt es nach Aussetzern Fehlalarme (Test „Kein Fehlalarm“). Neue Anzeichen nur, wenn ein unverändertes Spiel sie nie erzeugt.
- Namen immer durch `cleanName()` (`shared/names.js`). Zusammenhang einer Meldung (Match, Chatverlauf) stellt der Server fest, nie der Browser.
- Saison: Es gibt nur eine XP-Sorte. Fortschritt ändern nur `advance()`, `roll()` und `take()` (`shared/season.js`), aufgerufen allein von `server/profiles.js`. Die Zeit gibt immer der Server vor (`clock`), in `shared/season.js` nie eine Uhr lesen. Stufe, Statistik und Rang fasst der Wechsel nie an.
- `EPOCH`, `WEEKS`, `STEP_XP` und die Reihenfolge in `PASS` nicht mehr ändern, sobald eine Saison läuft (gespeicherte Stufen zeigen darauf). Neue Saisons hinten an `PASS` anhängen, bevor sie beginnen; sonst verschiebt sich, welche Tabelle gerade gilt. Kennungen von Aufgaben nie wiederverwenden.
- Was jemand tragen darf, entscheiden `allowed()`, `fitLook()` und `fitKit()` am Server. Neue Belohnungen: hinten an die Liste in `shared/roster.js` oder `shared/kits.js`, Eintrag in `PASS`, Bild in `client/crests.js`; nie mit Wirkung auf das Spiel.
- Shop: Münzen ändern nur `pay()`, `award()` und `buy()` (`shared/shop.js`), aufgerufen allein von `server/profiles.js`. Guthaben ist immer Einnahmen minus Ausgaben, nie einzeln setzen. Der Browser sendet nur Gegenstand und angezeigten Preis, der Server vergleicht.
- Es gibt nur ein Inventar: `own` im Profil, für Käufe, Saison und Erfolge. Einträge in `SHOP` nie entfernen; ein Platz gehört entweder in den Shop oder in `PASS`, nie in beide (Test vorhanden). Münzen nie verkaufen, verschenken oder tauschen lassen, Gegenstände nie mit Wirkung auf das Spiel.
- Highlights und Tagesauswahl (`spots()`, `client/wares.js`) sind nur Anzeige aus der Serverzeit: Alles bleibt immer kaufbar, nie Rabatte oder künstliche Verknappung daraus machen. Überschriften nennen nur, wann die Auswahl wechselt.
- Training ist ein normales Match mit `m.drill`: dieselbe Physik, Steuerung und derselbe Torwart. Nie Ball, Schuss oder Torwart nur für eine Übung ändern (einzige Stellschraube: `ease` des Torwarts, wie im Duell). Normale Matches dürfen von `m.drill` nichts merken (Test vorhanden).
- Punkte zählt nur `shared/drill.js`. Der Browser spielt mit den gerundeten Eingaben aus `createTape().put()`, der Server spielt die Aufzeichnung mit demselben Startwert nach (`server/training.js`). Alles, was in einer Übung den Zufall braucht, nimmt `m.rng`; Anzeigecode darf `game.match` nie verändern, sonst weichen die Punkte ab.
- Nach einer Veröffentlichung mit geänderter Physik passen alte offene Seiten nicht mehr zum Server: Ihr Durchlauf bekommt dann andere Punkte oder zählt nur auf dem Gerät. Das ist gewollt.
- Belohnung nur über `applyTraining()` (`shared/progress.js`), je Übung und Medaille genau einmal (`REWARD`). Nie etwas für Wiederholungen geben, nie Rang, Saison-XP oder Matchstatistik anfassen. Kennungen der Übungen nie ändern oder wiederverwenden; Medaillengrenzen später nur senken.
- Neue Ergebnisse eines Versuchs hinten an `HIT` (`shared/drill.js`) anhängen, Text in `HITS` (`client/training.js`). Neue Übung: Eintrag in `DRILLS`, Bild `client/assets/menu/t-<Kennung>.webp`, Prüfung mit `tools/drillbots.js`.
- Ansicht ruhender Bälle: `v.set` (Duell oder Standard im Training) bestimmt Kamera, Handy-Knöpfe und Zielkreuz, `v.duel` nur das Online-Duell.
- Trainingsplatz: `training.glb` lädt erst beim Öffnen des Trainings (`loadPractice()`). Geräte zeigt nur `Props` aus `v.drill`; sie haben keine eigene Physik. Der Platz steht nicht in `VENUES`.
- Ausrüstung speichert `keep()` (`server/shop.js`) mit Zeitstempel `eq`; `dress()` (`server/rooms.js`) nimmt die neuere Fassung. Wer keinen Zeitstempel schickt (alte Seite noch offen), behält seine eigene Auswahl.
- Shop-Modelle stecken in `gear.glb` und laden erst bei Bedarf (`needsGear()`, `client/figure.js`); bis dahin zeigt `STAND_IN` eine ähnliche Frisur. Neues dort, nicht in `players.glb` oder `heads.glb`, damit der Start nicht langsamer wird.
- Im Aussehen (`look`, zwölf Werte, `PART`; die letzten drei sind Gesicht, Hals, Arme und Beine) gehören Jubel, Profilbild, Rahmen und Emblem zur Person, nicht zur Figur: beim Wechsel der Figur behalten. Profilbild und Emblem in Listen nur über `portrait()` und `crest()` (`client/views.js`).
- Karriere: Den Stand ändern nur `begin()` und `playDay()` (`shared/career.js`), aufgerufen allein über `server/profiles.js` (`career()`, `record()`). Ergebnisse kommen nur aus Räumen mit `r.car`, nie aus einer Nachricht. Match und Spieltag gehören immer in dieselbe Buchung. `seed` nie senden (`careerView()`).
- `CLUBS`, die Rechnung in `pairs()` und die Reihenfolge der Zufallszahlen in `begin()` nicht ändern: Gespeicherte Saisons zeigen darauf. Vereine nur hinten erweitern, `DAYS`, `TEAMS` und Kennungen in `GOALS` nie ändern. Neue Felder durch `cleanCareer()`.
- `LEVELS` (`shared/bot.js`): 0 bis 2 sind die wählbaren Stufen, 3 und 4 Zwischenstufen nur für die Karriere (`levelFor()`).
- XP und Rangpunkte bleiben getrennt. Ob ein Match Punkte bringt, entscheidet allein `rate()` (`server/rooms.js`); neue Gründe brauchen einen Text in `WHY`.
- Kennungen in `ACHIEVEMENTS` und `TITLES` nie ändern oder wiederverwenden (gespeichert). Belohnungen nur kosmetisch; Schuhe mit Stufe prüft der Server über `fitLook()`.
- Fortschrittsbalken heißen `.gauge` (`.bar` ist die Kopfzeile).
- Menü-HTML mit fremden Namen nur in `client/views.js`, `client/ladder.js`, `client/search.js`, `client/cup.js`, `client/social.js`, `client/season.js`, `client/wares.js`, `client/training.js`, `client/career.js`, `client/talk.js`, `client/report.js` und `client/mod/views.js` bauen und jeden Wert durch `esc()` schicken (`test/menu.test.js`). Knöpfe heißen `data-a="name:wert"` und brauchen einen Eintrag in `act` (`client/main.js`, `friends.js`, `chat.js`, `pass.js`, `shop.js`, `drills.js`, `league.js`).
- Höhe der Knöpfe im Hauptmenü je Bildschirmhöhe steht nur in `client/cup.css`, nicht zusätzlich in `menu.css`.
- Neue Menüseite: `<main>` mit `.hole` (freie Fläche für die Figur) und Eintrag in `SHOTS` (`client/stage.js`). Menükameras nur dort, nie in der Regie. Die Kapitänsbinde formt `cuff()` nach dem Ärmel, weil er locker und nicht mittig um den Arm hängt.
- Teamfarben auf dunklem Grund nur über `tint()` (`client/main.js`), sonst sind dunkle Trikots unsichtbar.
- Neue Dateien in `client/` und `shared/` als `modulepreload` in `client/index.html` eintragen (Test vorhanden).
- Neue ausgelieferte Ordner in `server/static.js` freigeben.
