# Sicherheit und Fair Play

Stand 29.12.2026 (Prüfung „Performance, Security & Anti-Cheat 1.0“). Grundsatz: Der Server rechnet das Spiel, der Browser schickt nur Tasten und Wünsche. Bestraft wird nie automatisch, jede Maßnahme trifft ein Mensch mit Begründung.

## Was geschützt wird und wovor
| Angriff | Schutz | Datei | Wie geprüft |
| --- | --- | --- | --- |
| Eigene Position, Tempo, Ball oder Spielstand vorgeben | Der Browser kann das nicht senden; Eingaben laufen durch `cleanInput()` | `shared/match.js` | Test, Angriff über Verbindung |
| Volle Schusskraft ohne Aufladen | `inspect()` begrenzt die Kraft auf die vergangene Zeit | `shared/fair.js` | Test, Angriff über Verbindung |
| Mehr Eingaben als Zeit vergangen ist, Bild aus der Zukunft | Guthaben je Takt, gezeigte Zeit läuft nur vorwärts | `shared/fair.js` | Test |
| Match selbst als gewonnen melden, Ergebnis doppelt buchen | Es gibt keine solche Nachricht; `settle()` und `book()` erkennen jede Matchkennung wieder | `server/rooms.js`, `profiles.js` | Test, Angriff über Verbindung |
| Verbindung im Ranglistenspiel immer wieder trennen | Abwesenheit zählt zusammen, danach gilt das Match als aufgegeben | `server/rooms.js` (`over()`) | Test über Verbindung |
| Punkte oder XP zuschieben | keine Punkte am selben Anschluss, Tagesgrenzen, XP-Abschlag auch bei wechselnden Zweitprofilen | `server/rooms.js` | Test über Verbindung |
| Fremde Sitzung oder fremdes Profil übernehmen | geheimer Schlüssel, Codes begrenzt und kurzlebig | `server/rooms.js`, `profiles.js` | Test, Angriff über Verbindung |
| Lobby- und Gerätecodes durchprobieren | Grenze je Verbindung und je Anschluss | `rooms.js` (`lost()`), `social.js` (`LIMIT`) | Angriff über Verbindung |
| Chat: Flut, fremde Absender, Skripte, Fremde, Blockierte | Rechte und Grenzen am Server, Text bleibt Text | `server/chat.js`, `shared/chat.js` | Test, Angriff über Verbindung |
| Saisonfortschritt, Aufgaben oder Belohnungen erfinden | Der Browser kann nur „abholen“ und „Archiv zeigen“ senden; erreicht ist, was der Server gebucht hat | `shared/season.js`, `server/profiles.js` | Test, Angriff über Verbindung |
| Belohnung doppelt abholen, auch gleichzeitig | jede Stufe steht je Saison einmal im Profil, Abholungen laufen nacheinander | `server/profiles.js` (`redeem()`) | Test, Angriff über Verbindung |
| Uhr verstellen | Tag, Woche und Saison kommen nur aus der Serveruhr und laufen nur vorwärts | `shared/season.js` (`roll()`) | Test, Angriff über Verbindung |
| Nicht Freigespieltes tragen | `fitLook()` und `fitKit()` am Server | `shared/season.js` | Test über Verbindung |
| Preis, Guthaben oder Besitz vorgeben | Der Browser sendet nur Gegenstand und angezeigten Preis; stimmt der Preis nicht mit der Liste des Servers überein, passiert nichts | `shared/shop.js` (`buy()`) | Test, Angriff über Verbindung |
| Doppelt oder gleichzeitig kaufen, ins Minus kaufen | Käufe eines Profils laufen nacheinander, Abzug und Gegenstand stehen in einem Schreibvorgang; Guthaben ist immer Einnahmen minus Ausgaben | `server/profiles.js` | Test, Angriff über Verbindung |
| Münzen erspielen ohne zu spielen | Buchung nur mit dem Match, 150 je Tag, 20 gegen Bots, Abschlag beim selben Gegner, nichts bei Aufgabe | `shared/shop.js` (`matchPay()`) | Test, Simulation |
| Trainingspunkte erfinden | Der Browser sendet keine Punkte, nur was gedrückt wurde. Der Server spielt es mit eigenem Startwert nach und zählt selbst | `server/training.js` | Test, Angriff über Verbindung |
| Durchlauf doppelt einreichen oder in Sekunden berechnen | Startnummer gilt einmal, nur für diese Verbindung und nie schneller als die Uhr | `server/training.js` | Test, Angriff über Verbindung |
| Training als Quelle für XP und Münzen | Belohnung je Übung und Medaille genau einmal, zusammen höchstens 1800 XP und 630 Münzen; keine Saison-XP, keine Rangpunkte | `shared/training.js` (`REWARD`) | Test mit 500 Wiederholungen |
| Ein Programm die Übung spielen lassen | nicht verhinderbar: Eingaben eines Programms sehen aus wie die eines Menschen. Folge begrenzt, da es keine Trainingsrangliste und nur einmalige Belohnungen gibt | – | bekannt |
| Ligaergebnis, Platz oder Aufstieg melden | Der Browser kann nur „neue Saison“ und „Anpfiff“ schicken. Gegner, Spieltag, Stärke und Ergebnis stellt der Server fest | `server/career.js` | Test, Angriff über Verbindung |
| Spieltag doppelt buchen oder auf zwei Geräten spielen | Buchung nur zum offenen Spieltag der laufenden Saison, zusammen mit dem Match und dessen Kennung; ein Ligaspiel je Profil | `shared/career.js` (`playDay()`) | Test, Angriff über Verbindung |
| Niederlage durch Verlassen vermeiden | Wer geht oder länger als 45 s weg ist, verliert mindestens 0:3 | `server/rooms.js` (`settle()`) | Test, Angriff über Verbindung |
| Künftige Ergebnisse ausrechnen | Der Startwert der Saison bleibt auf dem Server | `shared/career.js` (`careerView()`) | Test, Angriff über Verbindung |
| Karriere als Quelle für XP und Münzen | Ziele je Liga und Modus einmal voll, danach ein Viertel; Matches wie Botspiele mit 60 % XP und Tagesgrenze für Münzen | `shared/career.js` (`prize()`) | Test, Simulation |
| Aufgaben unter Freunden erspielen | höchstens 3 Matches am Tag gegen denselben Gegner zählen, geschenkte Siege nur bei Führung | `shared/season.js` (`eventsOf()`) | Test, Simulation |
| Irreführende Namen („Admin“, unsichtbare Zeichen) | `cleanName()`, `reserved()` | `shared/names.js` | Test, Angriff über Verbindung |
| Meldungen missbrauchen | Grenzen je Tag, keine Folge ohne Mensch, missbräuchliche Meldungen werden vermerkt | `server/guard.js` | Test, Angriff über Verbindung |
| Moderation ohne Berechtigung | eingetragene Spieler-ID **und** Zugangscode, beides nur in den Servereinstellungen; Fehlversuche begrenzt | `server/guard.js` | Test, Angriff über Verbindung |
| Verbindungsflut, auch über viele IPv6-Adressen | Grenze je Anschluss (IPv6 je /64-Netz), je Minute und je Nachrichtenzahl | `server/app.js` | Test, Angriff über Verbindung |
| Viele Downloads öffnen und nie abholen | Gepackte Dateien liegen einmal im Speicher und werden geteilt, alles andere geht stückweise von der Platte; stille Leitungen enden nach 60 s | `server/static.js` | Test, Angriff über Verbindung (400 Downloads: vorher bis 3.132 MB, jetzt höchstens 75 MB) |
| Datenguthaben beim Anbieter verbrauchen | je Anschluss 600 MB in 10 Minuten und 5 GB am Tag (`TRAFFIC`), danach „429“; spielen geht weiter | `server/app.js` | Test, Angriff über Verbindung |
| Server mit Botspielen auslasten | höchstens 12 laufende freie Matches je Anschluss (`PER_NET`), verlassene enden zuerst; über 80 % Auslastung (`HEAVY`) beginnt kein weiteres freies Match | `server/rooms.js` (`crowded()`) | Test, Angriff über Verbindung (vorher 240, jetzt 12) |
| XP vervielfachen mit mehreren Fenstern desselben Profils | gleichzeitige freie Matches zählen einmal | `server/rooms.js` (`twice()`) | Test über Verbindung (zehn Fenster: vorher 620 XP, jetzt 58) |
| XP und Münzen durch Herumstehen gegen Bots | Wer im ganzen Match weniger als drei Sekunden steuert, bekommt nichts (`TOOK_PART`) | `server/rooms.js`, `shared/fair.js` (`on`) | Test über Verbindung |
| Nachrichten nie abholen, damit sie sich am Server stauen | Leitung wird bei 1 MB Rückstand getrennt | `server/app.js` (`STUCK`) | Test über Verbindung |
| Protokoll mit unsinnigen Nachrichten fluten | höchstens 20 Einträge je Minute, der Rest wird gezählt | `server/app.js` (`slip()`) | Test über Verbindung |
| Speicher füllen | feste Obergrenzen und Fristen für jede Datei (`KEEP`) | `server/cases.js`, `messages.js` | Test |

„Test“ heißt automatischer Test, „Angriff über Verbindung“ heißt: `npm run angriff` hat es an einem eigenen, frisch gestarteten Server auf diesem Rechner versucht. Am öffentlichen Server gab es nur einzelne Anfragen mit eigenen Testprofilen (gefälschtes Ergebnis, Moderation ohne Zugang, Name „Admin“, interne Dateien, eine kurze Nachrichtenflut im Chat), keine Verbindungsfluten und keine Codeversuche.

## Auffälligkeiten
Der Server merkt sich nur, was ein unverändertes Spiel nie tut. Ein Hinweis entsteht erst bei zwei unabhängigen Anzeichen oder einem sehr deutlichen. Schlechte Leitungen (bis 100 Bilder Aussetzer, 9 bis 144 Bilder je Sekunde) lösen im Test keinen Hinweis aus. Hinweise landen bei der Moderation und haben sonst keine Wirkung.

## Bleibende Risiken
- Die neuen Grenzen gelten je Anschluss. Wer über viele Anschlüsse verfügt, kann den Server weiterhin auslasten oder Guthaben verbrauchen. Eine Ausgabengrenze beim Anbieter bleibt der letzte Schutz.
- Teilen sich sehr viele Spieler einen Anschluss (Schule, manche Mobilfunknetze), können sie an 12 freie Matches, 24 Verbindungen oder 600 MB in 10 Minuten stoßen.
- Ein kleines Programm, das sich im Botspiel bewegt, bekommt weiterhin die geringen XP für Botspiele. Ligaspiele zählen auch ohne eigene Bewegung, sonst bliebe die Saison stehen.
- Neue Anmeldungen sind auf 600 je Stunde für alle zusammen begrenzt. Ein Angreifer mit vielen Anschlüssen könnte sie zeitweise blockieren, vorhandene Spieler merken nichts.
- Der Gastgeber einer privaten Lobby kann niemanden hinauswerfen, nur eine neue Lobby öffnen.
- Alle Sicherungen liegen auf demselben Datenträger wie die Profile. Geht das Volume verloren, sind beide weg.
- Ein Programm, das erlaubte Tasten sehr gut drückt (Zielhilfe, Bot), ist von einem guten Spieler nicht sicher zu unterscheiden.
- Grätschen werden bis 250 ms zurückgerechnet. Wer seine Leitung künstlich verzögert, behält davon einen kleinen Vorteil.
- Es gibt keine Konten: Ein Gesperrter kann mit neuem Profil und anderem Anschluss wiederkommen. Am selben Anschluss bekommt die Moderation einen Hinweis; er liegt nur im Arbeitsspeicher und ist nach einem Neustart weg.
- Absprachen zwischen Fremden an verschiedenen Anschlüssen sind begrenzt, nicht ausgeschlossen.
- Wer den geheimen Profilschlüssel weitergibt, gibt das Profil weiter. Er lässt sich nicht austauschen.
- Gegen eine große verteilte Überlastung von außen hilft nur der Anbieter, nicht dieser Server.
- Nachrichten und Meldungen liegen lesbar auf dem Server. Einen Wortfilter gibt es nicht.
- Moderatoren sind vertrauenswürdig: Jede Handlung steht im Protokoll, aber wer Zugriff auf den Server hat, kann die Dateien ändern.
