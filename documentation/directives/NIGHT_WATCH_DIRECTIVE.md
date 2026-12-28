<!-- The owner's directive of 2026-12-28, word for word. To be worked out after P0: see NW and V32 in ../ROADMAP.md -->
FRONTLINE – NIGHT WATCH DIREKTIVE

Creative Expansion & Systems Design Directive

Horde Architecture · Perk Identity · Narrative & Radio · Round Dramaturgy · Universal Flashlight System

Projekt: FRONTLINE
Spielmodus: NIGHT WATCH – Cooperative Zombie Survival
Engine: Babylon.js / TypeScript / Havok Physics / Colyseus
Projektgrundlage: Bestehende FRONTLINE-Architektur und Dokumentation
Arbeitsauftrag: Konzeptionelle Erweiterung und Integration in die bestehende Design- und Entwicklungsdokumentation
Priorität: Designqualität, technische Machbarkeit, Eigenständigkeit und langfristige Erweiterbarkeit

⸻

0. DEIN AUFTRAG

Du erhältst den Auftrag, den bestehenden Zombie-Modus NIGHT WATCH substanziell weiterzuentwickeln.

Die bestehende Dokumentation enthält bereits eine umfangreiche Grundlage. Sie soll ausdrücklich nicht verworfen oder durch eine völlig neue Vision ersetzt werden.

Deine Aufgabe ist es, aus dieser Grundlage einen außergewöhnlichen, eigenständigen und langfristig motivierenden Spielmodus zu entwickeln.

Wir wollen keinen gewöhnlichen Zombie-Wellenmodus, bei dem Spieler lediglich immer größere Gegnerzahlen abschießen und mit jeder Runde höhere Lebenspunkte überwinden.

Wir wollen eine Welt, die sich lebendig anfühlt. Eine Welt mit Charakter, Geschichte, makabrem Humor, ungewöhnlichen Gegenständen, unheimlichen Ereignissen, glaubwürdigen Figuren und einem zunehmenden Gefühl, dass in Port Meridian etwas ganz und gar nicht stimmt.

Der Spieler soll sich an einzelne Partien erinnern.

An einen Funkspruch, der mitten im Satz abbricht. An einen Boss, der aus einem unerwarteten Bereich auftaucht. An ein absurdes Getränk, das seinen Charakter für kurze Zeit verändert. An eine verlorene Waffe mit einer Geschichte. An eine Horde, die sich plötzlich aus mehreren Richtungen nähert.

NIGHT WATCH soll eine eigene Identität besitzen, die innerhalb von FRONTLINE unverwechselbar ist.

Du bist dabei nicht nur technischer Dokumentar, sondern auch Creative Director, Game Designer, Systems Designer und Narrative Designer.

Du erhältst ausdrücklich kreativen Freiraum. Die in diesem Auftrag genannten Namen, Gegenstände, Dialoge und Mechaniken sind Ideen und Richtungen, keine unveränderlichen Vorgaben.

Wenn du eine bessere, originellere oder lore-technisch passendere Lösung findest, verwende sie.

Entscheidend ist die Qualität des Ergebnisses, nicht die wortgetreue Umsetzung meiner Beispiele.

⸻

1. ZUERST DAS BESTEHENDE PROJEKT VERSTEHEN

Bevor du Änderungen vornimmst, analysiere die aktuelle Dokumentation und die relevante Implementierung.

Mindestens zu prüfen:

* documentation/ZOMBIES_MODE_BIBLE.md
* documentation/ROADMAP.md
* documentation/MAP_BIBLE.md
* documentation/EXTRACTION_MODE_BIBLE.md
* documentation/CHARACTER_ANIMATION_PIPELINE.md
* documentation/TEST_STRATEGY.md
* documentation/KNOWN_ISSUES.md
* Relevante Performance-, Rendering-, Audio-, Input-, Waffen- und Charakterdokumentationen.

Untersuche zusätzlich die tatsächliche technische Architektur, insbesondere:

* packages/game-core
* apps/game-client
* apps/game-server
* Aktuelle KI- und Navigationssysteme
* Animations- und Charakterpipeline
* Audioarchitektur
* Ausrüstungs- und Waffenhandling
* Inventar- und Ressourcenverwaltung
* Licht-, Schatten- und Rendering-Systeme
* Multiplayer-Synchronisation
* Mobile- und PWA-Unterstützung

Wichtig: Unterscheide konsequent zwischen:

1. Bereits konzipiert.
2. Bereits teilweise implementiert.
3. Technisch implementiert und getestet.
4. Im tatsächlichen Spiel verifiziert.
5. Neu vorgeschlagen.

Erfinde keine bestehenden Funktionen, Tests, Modelle oder Inhalte.

Wenn eine Idee technisch nicht in die bestehende Architektur passt, entwickle eine passende Alternative und dokumentiere die notwendigen Abhängigkeiten.

Bewahre die bestehende Projektphilosophie und die Prioritäten der FRONTLINE-Roadmap.

Dieser Auftrag ist zunächst eine Design- und Dokumentationserweiterung. Beginne nicht eigenmächtig mit umfangreichen Gameplay-Implementierungen oder Änderungen außerhalb des vereinbarten Umfangs.

⸻

2. KREATIVE LEITLINIE – DER CHARAKTER VON NIGHT WATCH

NIGHT WATCH darf sich tonal deutlich von den regulären FRONTLINE-Modi unterscheiden.

Die normalen FPS-Modi bleiben seriös, modern und wettbewerbsorientiert.

NIGHT WATCH darf dagegen:

* Makaber sein.
* Abgedreht sein.
* Absurde Situationen enthalten.
* Schwarzen Humor besitzen.
* Sarkastische Dialoge verwenden.
* Trockene, gelegentlich bissige Kommentare enthalten.
* Übertriebene, aber bewusst eingesetzte Animationen besitzen.
* Ungewöhnliche und teilweise groteske Gegenstände verwenden.
* Mit Horror, Spannung und unerwarteter Komik spielen.

Aber:

NIGHT WATCH darf niemals zu einer reinen Comedy werden.

Die Welt muss trotz ihrer absurden Elemente glaubwürdig bleiben.

Der Humor soll aus der Situation, den Figuren, den Gegenständen und den Ereignissen entstehen – nicht aus permanenten Witzen.

Beispiel für die gewünschte Tonalität:

Ein Einsatzleiter meldet vollkommen trocken, dass die südliche Zugangstür nicht mehr existiert, weil ein ehemaliger Hafenarbeiter sie offenbar für eine besonders persönliche Angelegenheit hält.

Oder ein Spieler trinkt einen offensichtlich fragwürdigen Energy-Drink, dessen Verpackung eine Warnung enthält, die niemand ernst nehmen sollte.

Der Humor darf gerne subtil, unangenehm, überraschend und gelegentlich geschmacklos sein, solange er zum Setting passt.

Vermeide:

* Übertriebene Cartoon-Optik.
* Dauerhafte Slapstick-Animationen.
* Ständige One-Liner.
* Alberne Maskottchen.
* Beliebige Internet-Memes.
* Unpassende moderne Jugendsprache.
* Humor, der die Spannung zerstört.

Zielgefühl: Ein düsterer, atmosphärischer Survival-Shooter mit einer eigenständigen, leicht durchgeknallten Persönlichkeit.

Entwickle eine konsistente visuelle und sprachliche Identität für diesen Modus.

⸻

3. HORDE ARCHITECTURE – GROSSE ZOMBIEHORDEN OHNE PERFORMANCE-KOLLAPS

3.1 Das Problem

Die bestehende Zombies-Bibel sieht momentan maximal 24 gleichzeitig dargestellte Infizierte auf Mobilgeräten und 32 auf Computern vor.

Diese Grenzen sind als erste technische Qualitätsstufe nachvollziehbar.

Als langfristige Designgrenze sind sie jedoch unzureichend.

Spätestens ab höheren Runden muss das Spiel glaubwürdig größere Horden darstellen und simulieren können.

Eine Welle mit mehreren Dutzend oder perspektivisch deutlich mehr Gegnern darf nicht daran scheitern, dass jeder Zombie als vollständig individualisiertes 3D-Modell mit eigener Animation, Navigation, Kollision und KI behandelt wird.

Wir brauchen eine intelligente Architektur, die große Gegnerzahlen ermöglicht, ohne schwächere Geräte zu überfordern.

3.2 Entwickle ein mehrstufiges Simulationssystem

Untersuche und entwirf eine Kombination aus:

* Level of Detail.
* GPU Instancing.
* Crowd Simulation.
* Vertex-Shader-Animation.
* Animation Baking.
* Vereinfachter Navigation.
* Gruppierter KI.
* Server-seitiger Horde-Verwaltung.
* Dynamischer Entity-Aktivierung.
* Abstrakter Simulation außerhalb der unmittelbaren Sichtweite.

Die bisherigen Ansätze der Zombies-Bibel sollen berücksichtigt und sinnvoll weiterentwickelt werden.

Entwickle mindestens vier Simulationsstufen:

Tier 1 – Full Combat Entity

Nahbereich:

* Vollständige Modelle.
* Individuelle Animationen.
* Präzise Trefferzonen.
* Vollständige Angriffslogik.
* Individuelle Reaktionen auf Treffer.
* Relevante Physik und Kollisionen.
* Vollständige Audio- und Bewegungsreaktionen.

Tier 2 – Reduced Entity

Mittlere Distanz:

* Vereinfachte Modelle.
* Reduzierte Animationskomplexität.
* Weniger häufige Updates.
* Vereinfachte Kollisionen.
* Reduzierte KI-Berechnungen.
* Weiterhin korrekte serverseitige Zustände.

Tier 3 – Crowd Entity

Entferntere sichtbare Horden:

* Instanziertes Rendering.
* Wenige Materialvarianten.
* Gebackene Bewegungsanimationen.
* Gruppierte Navigation.
* Vereinfachte Kollisionsberechnung.
* Keine teuren individuellen Physiksimulationen.

Tier 4 – Abstract Horde Simulation

Außerhalb der Sichtweite beziehungsweise in entfernten Bereichen:

* Keine vollständigen 3D-Modelle.
* Gruppierte Gegnerdaten.
* Abstrakte Bewegung zwischen Navigationszellen.
* Gruppenbasierte Zustände.
* Richtung, Größe, Geschwindigkeit und Zusammensetzung.
* Dynamische Erzeugung individueller Zombies bei Annäherung.

Der Spieler soll eine große Horde wahrnehmen können, ohne dass jeder Gegner jederzeit vollständig simuliert werden muss.

3.3 Horde Director

Entwickle zusätzlich einen zentralen Horde Director.

Er soll nicht einfach Gegnerzahlen erhöhen, sondern das Verhalten der gesamten Horde koordinieren.

Mögliche Aufgaben:

* Dynamische Spawnrichtungen.
* Flankenangriffe.
* Gruppierte Angriffe.
* Angriffe auf Barrikaden.
* Druck auf mehrere Zugänge.
* Gezieltes Öffnen alternativer Wege.
* Wechsel zwischen Ruhe- und Eskalationsphasen.
* Gegnergruppen mit unterschiedlichen Zusammensetzungen.
* Reaktion auf Spielerpositionen, Geräusche, Licht und Aktionen.
* Steuerung der Boss- und Spezialgegnerintegration.

Eine Horde soll sich wie ein zusammenhängendes System anfühlen, nicht wie eine Ansammlung voneinander unabhängiger Bots.

3.4 Performance und Fairness

Die Simulation muss auf unterschiedlichen Geräteklassen funktionieren.

Untersuche insbesondere:

* Schwache iPhones.
* Leistungsfähigere iPhones.
* Normale Office-PCs mit integrierter Grafik.
* Mittelklasse-PCs.
* Leistungsfähige Gaming-PCs.

Serverautorität und lokale Darstellung müssen sauber getrennt sein.

Ein schwaches Gerät darf nicht darüber entscheiden, wie viele Gegner ein leistungsfähiger PC grundsätzlich simulieren oder darstellen kann.

Die tatsächliche serverseitige Simulation, lokale Darstellung und abstrakte Horde müssen getrennt budgetiert werden.

Definiere konkrete, messbare Budgets für:

* CPU-Zeit.
* GPU-Zeit.
* Speicher.
* Draw Calls.
* Animationskosten.
* Netzwerkverkehr.
* Server-Tick.
* Physik.
* Audio.

Die bisher genannten Performance-Zielwerte aus der Zombies-Bibel dürfen nicht ungeprüft übernommen werden.

Prüfe, ob sie realistisch sind, und definiere einen aussagekräftigen Benchmark.

Entwickle ein Prototyp-Testkonzept, mit dem mindestens 100 simulierte Zombies untersucht werden können, auch wenn nur ein Teil davon vollständig individualisiert wird.

Ziel: Die sichtbare und erlebbare Horde darf nicht auf 24 beziehungsweise 32 Gegner beschränkt bleiben, wenn eine abgestufte Simulation technisch deutlich mehr ermöglicht.

Versprich keine Performance, die nicht gemessen wurde.

⸻

4. PERK IDENTITY BIBLE – JEDER PERK BRAUCHT EINE EIGENE PERSÖNLICHKEIT

4.1 Das Problem

Die vorhandenen Perks besitzen bereits unterschiedliche spielmechanische Funktionen.

Ihre Namen und Beschreibungen sind jedoch teilweise noch zu funktional.

Ein Perk sollte nicht nur ein Zahlenbonus sein.

Er braucht eine eigene Identität.

Der Spieler soll einen bestimmten Perk nicht nur wegen seiner Werte kaufen, sondern weil das Produkt, die Animation, der Klang und die Wirkung etwas Besonderes ausstrahlen.

4.2 Kreativer Freiraum

Entwickle die vorhandenen Perks vollständig weiter.

Du darfst:

* Namen ändern.
* Produkte neu erfinden.
* Verpackungen gestalten.
* Stationen umgestalten.
* Wirkungen anpassen.
* Animationen erfinden.
* Audioeffekte ergänzen.
* Visuelle Effekte entwickeln.
* Zusätzliche Perks vorschlagen.
* Unpassende bestehende Perks ersetzen.

Alle Änderungen müssen zur Welt von Port Meridian und zur Geschichte der Nachtwache passen.

Verwende keine fremden geschützten Markennamen oder offensichtlichen Kopien bekannter Zombie-Spiel-Perks.

Die Inspiration soll aus der Kreativität und Eigenständigkeit unserer eigenen Welt entstehen.

4.3 Was jeder Perk enthalten muss

Für jeden Perk ist ein vollständiges Designprofil zu erstellen:

1. Eigenständiger Name.
2. Produkt beziehungsweise Gegenstand.
3. Visuelles Design.
4. Verpackung und Beschriftung.
5. Lore-Hintergrund.
6. Mechanische Wirkung.
7. Balance und Grenzen.
8. Kaufstation.
9. Kauf- und Benutzanimation.
10. Körperliche Reaktion des Charakters.
11. Visueller Effekt.
12. Audioeffekt.
13. Symbol und Farbidentität.
14. HUD-Darstellung.
15. Multiplayer-Sichtbarkeit.
16. Verhalten bei Tod, Wiederbelebung und Verlust.
17. Technische Implementierungshinweise.

4.4 Animationen und Charakterreaktionen

Die Animationen dürfen eigenständig, ungewöhnlich und gelegentlich übertrieben sein.

Beispiel:

Ein experimenteller Energie-Drink wird getrunken.

Der Charakter:

* setzt die Flasche an,
* trinkt,
* beginnt leicht zu zittern,
* bekommt sichtbar pulsierende Adern,
* seine Hände reagieren kurz unkontrolliert,
* die Waffe flammt für einen Moment auf,
* anschließend stabilisiert sich der Körper.

Der eigentliche Effekt soll danach dauerhaft oder entsprechend seiner vorgesehenen Wirkungsdauer aktiv sein.

Andere Perks dürfen ganz andere Inszenierungen verwenden.

Beispiele:

* Eine Injektion, die der Spieler sich mit einer schnellen Bewegung verabreicht.
* Ein fragwürdiges Getränk, nach dem der Charakter kurz würgt.
* Ein Präparat, das die Sicht vorübergehend verändert.
* Ein Werkzeug-Perk, bei dem der Spieler einen Schutzhelm aufsetzt.
* Ein Mittel, das ein starkes Nachbild oder einen kurzen Doppeleffekt erzeugt.

Diese Beispiele sind keine festen Vorgaben.

Finde bessere Ideen, wenn sie zur Welt passen.

4.5 Das Perk-System darf nicht monoton werden

Nicht jeder Perk muss ein Getränk sein.

Nutze unterschiedliche Produkt- und Gegenstandstypen:

* Getränke.
* Koffeinprodukte.
* Medizinische Präparate.
* Experimentelle Injektoren.
* Süßigkeiten.
* Werkzeuge.
* Militärische Ausrüstung.
* Fragwürdige Laborprodukte.
* Improvisierte Überlebensmittel.

Die vorhandenen unterschiedlichen Perk-Stationen aus der Zombies-Bibel sollen sinnvoll genutzt werden.

Jede Station darf ihre eigene kleine Persönlichkeit haben.

4.6 Besondere Fähigkeiten

Prüfe außerdem, ob einzelne Perks mehr als reine passive Stat-Verbesserungen sein sollten.

Es dürfen Fähigkeiten entstehen, die das Spielgefühl tatsächlich verändern.

Beispiele:

* Entzündete Munition, die Gegner und benachbarte Infizierte in Brand setzt.
* Ein kurzzeitiger Nachtsichtmodus mit charakteristischem Sichtfilter.
* Ein Effekt, der Gegner durch akustische Impulse sichtbar macht.
* Eine Fähigkeit, die Gegner anzieht oder gegeneinander ausspielt.
* Ein Effekt, der die Waffenführung temporär verändert.

Achte auf Balance, Lesbarkeit und Performance.

Insbesondere dürfen zusätzliche visuelle Effekte nicht zu einer unkontrollierbaren Überlastung auf schwachen Geräten führen und müssen dennoch zwingend (nicht nur für den Spieler selbst gut aussehen sondern auch auf Aufnahmen oder von den anderen Spielern gesehen) visuell total spektakulär aussehen. Was ich mir zum Beispiel darunter vorstelle, nur ein Beispiel: wenn Munition brennt und leuchtet strahlt die Kugel in echt auch für ein Bruchteil einer Sekunde entlang der Flugbahn. Das sollte auch im Spiel so aussehen, oder anderes Beispiel: Feuer wirft Schatten und Licht, flackert usw.

⸻

5. NARRATIVE & RADIO BIBLE – DIE GESCHICHTE MUSS IM SPIEL ERLEBT WERDEN

5.1 Die bestehende Lore bewahren und ausbauen

Die Grundgeschichte bleibt das Fundament:

Die Druckwelle aus Schacht 6 von Halden Deep hat Menschen an den wasserverbundenen Orten von Port Meridian verändert.

Die Verstorbenen stehen wieder auf und behalten teilweise ihre früheren Gewohnheiten.

Sie werden als The Tide bezeichnet.

Die Spieler sind Mitglieder einer Nachtwache, die in die Sperrzone geschickt wird.

Diese Geschichte soll deutlich stärker ausgearbeitet werden.

Entwickle:

* Die Organisation hinter der Nachtwache.
* Die Hafenbehörde.
* Die zuständigen Abteilungen.
* Die Vorgeschichte von Halden Deep.
* Den tatsächlichen Ablauf des Vorfalls.
* Die Informationspolitik der Behörde.
* Die Geschichte früherer Nachtwachen.
* Die Entwicklung der Sperrzone.
* Langfristige Geheimnisse.
* Wiederkehrende Figuren.
* Konflikte innerhalb der Organisation.

Du darfst Namen, Organisationsstrukturen und Ereignisse neu gestalten, wenn es die Geschichte verbessert.

Vermeide aber unnötig komplizierte Lore, die sich nur durch lange Texte erschließen lässt.

Entwickle eine Lore, eine Hintergrundgeschichte die so stark geschrieben ist wie Inception, Herr der Ringe, Shutter Island und so gut in einem Spiel erzählbar ist wie es in Fortnite mit der Story lief die aller paar seasons enthüllt wurde immer mehr. Man soll nicht von Anfang an alles wissen können, ein wenig Rätsel raten, vermuten. Vielleicht sollten wir uns sogar ein Season System überlegen, eins für Zombies, eins für extraction, eins für Battle Royale, eins für die normalen Modi, so das man getrennt voneinander Geschichten passend zu den jeweiligen Modi erzählen kann, neue Inhalte bringen kann, usw. Man aber nicht immer für eine neue Season für alle Modi gleichzeitig etwas rausbringen muss.

5.2 Radio-System als zentrales Narrative-Feature

Das Walkie-Talkie muss ein echtes, wiederkehrendes Element des Spielmodus werden.

Es soll nicht nur eine UI-Anzeige sein.

Die Leitstelle kann über Funk:

* Neue Wellen ankündigen.
* Vor ungewöhnlicher Aktivität warnen.
* Bossauftritte vorbereiten.
* Extraktionen ankündigen.
* Stromausfälle melden.
* Hinweise zu Aufgaben geben.
* Verlorene Signalverbindungen erklären.
* Auf Spieleraktionen reagieren.
* Neue Informationen über die Welt vermitteln.
* Auf versteckte Ereignisse aufmerksam machen.

Entwickle mehrere unterschiedliche Funkrollen sowie hunderte mögliche Funksprüche.

Mögliche Rollen:

* Dispatch.
* Field Control.
* Research.
* Technische Einsatzleitung.
* Unbekannte Frequenz.
* Frühere Mitglieder der Nachtwache.

Diese Rollen sind Beispiele. Erfinde passende Figuren und Namen.

5.3 Funkdialoge müssen Charakter besitzen

Die Dialoge sollen nicht wie sterile Missionsanweisungen klingen.

Sie dürfen:

* Trocken sein.
* Sarkastisch sein.
* Nervös werden.
* Sich vielleicht widersprechen.
* Unter Stress die Kontrolle verlieren.
* Oder auch unter Stress ungewöhnlich ruhig sein.
* Gelegentlich schwarze Humoransätze enthalten.
* Ungewöhnliche Ereignisse kommentieren.

Aber sie müssen zur Situation passen.

Ein Bossauftritt darf beispielsweise durch eine Funkstörung vorbereitet werden.

Ein Spieler kann eine Bemerkung machen, die die Situation auflockert, bevor die Gefahr tatsächlich eintritt.

Entwickle mindestens:

* 40 Beispiele für normale Funkdialoge.
* 20 dynamische Ereignisdialoge.
* Bossankündigungen.
* 5 Funkstörungen oder Verbindungsabbrüche.
* 5 Dialoge für Extraktionen.
* 5 humorvolle, aber glaubwürdige Dialogwechsel.
* 5 Hinweise auf versteckte Lore.

Vermeide repetitive Dialoge.

Plane ein System für Kontext, Häufigkeit, Priorität und Unterbrechbarkeit von Funksprüchen.

5.4 Die Watch Archives

Entwickle ein fortlaufendes Lore- und Fundstücksystem.

Mögliche Fundstücke:

* Alte Einsatzberichte.
* Funkmitschnitte.
* Persönliche Notizen.
* Fotos.
* Überwachungskamerabilder.
* Karten.
* Verlorene Schlüssel.
* Persönliche Gegenstände.
* Waffen früherer Einsatzgruppen.
* Aufzeichnungen von Hafenarbeitern.
* Dokumente aus Halden Deep.

Diese Fundstücke sollen echte Hinweise liefern.

Sie sollen Fragen aufwerfen und Zusammenhänge herstellen.

Nicht jedes Fundstück muss eine große Enthüllung enthalten.

Kleine menschliche Geschichten sind ebenfalls wichtig.

5.5 Verlorene Waffen erzählen Geschichten

Die Waffen in den Karten können aus früheren Einsätzen stammen.

Entwickle ein System, mit dem bestimmte Waffen eine eigene Herkunft besitzen können.

Beispiel:

Eine KV-7 wird in einem verlassenen Wachraum gefunden. Eine handschriftliche Kennzeichnung verweist auf ein früheres Team.

Später entdeckt der Spieler einen Funkspruch dieses Teams.

Dadurch bekommt ein gewöhnlicher Waffenfund eine narrative Bedeutung.

Dieses System darf nicht zu einem zufälligen Sammelobjekt-Grind werden.

⸻

6. ROUND & TENSION BIBLE – DIE SPANNUNG MUSS ESKALIEREN

6.1 Die aktuelle Rundenstruktur prüfen

Die bisherige Struktur umfasst:

* Normale Wellen.
* Elite-Wellen alle fünf Runden.
* Besondere schnelle oder kriechende Gegner alle sieben Runden.
* Bossauftritte in Runde 12, 24, 36 und so weiter.
* Extraktion ab Runde 10 und anschließend alle fünf Runden.

Diese Grundlage ist nicht grundsätzlich falsch.

Sie muss jedoch deutlich abwechslungsreicher und dramaturgisch stärker werden.

6.2 Drei Ebenen der Eskalation

Entwickle eine Kombination aus:

A. Normale Welleneskalation

* Anzahl.
* Zusammensetzung.
* Geschwindigkeit.
* Gegnerverhalten.
* Angriffsdruck.
* Ressourcenbedarf.

B. Dynamische Ereignisse

* Stromausfälle.
* Funkstörungen.
* Generatorprobleme.
* Überflutungen.
* Barrikadenbrüche.
* Ungewöhnliche Geräusche.
* Unerwartete Gegnerbewegungen.
* Neue Zugänge.
* Besondere Umgebungsgefahren.

C. Narrative Großereignisse

* Bossauftritte.
* Neue Informationen.
* Questfortschritte.
* Unbekannte Gegnertypen.
* Veränderungen der Karte.
* Neue Funkfrequenzen.
* Ungewöhnliche Ereignisse rund um Halden Deep.

Nicht jede Runde muss ein Großereignis enthalten.

Ruhephasen sind notwendig, damit Spannung überhaupt entstehen kann.

6.3 Eine dynamische Dramaturgie

Entwickle eine erste vollständige Dramaturgie für mindestens die ersten 15 Runden.

Sie soll nicht nur eine Tabelle mit Gegnerzahlen sein.

Für jede relevante Runde sind zu definieren:

* Ziel des Spielerlebnisses.
* Erwarteter Schwierigkeitsgrad.
* Gegnerzusammensetzung.
* Besonderes Ereignis.
* Funkdialog oder Atmosphäre.
* Mögliche Belohnung.
* Ressourcenwirkung.
* Übergang zur nächsten Runde.

Die Spieler sollen neue Dinge lernen und ihre Strategie anpassen müssen.

6.4 Extraktion als echte Entscheidung

Die Extraktion ab Runde 10 bleibt grundsätzlich eine wichtige Option.

Sie soll aber nicht wie ein gewöhnlicher Menüknopf wirken.

Entwickle unterschiedliche Evakuierungsarten pro Karte.

Beispiele:

* Helikopter.
* Zug.
* Rettungsboot.
* Versorgungsschiff.
* Industrieaufzug.
* Andere lore-gerechte Transportmöglichkeiten.

Eine Evakuierung muss:

* angekündigt werden,
* einen nachvollziehbaren Ablauf besitzen,
* einen gefährlichen Weg oder Verteidigungsabschnitt beinhalten,
* durch die Horde beeinflusst werden,
* eine echte Risiko-Belohnungsentscheidung darstellen.

Der Spieler soll entscheiden müssen, ob er seine bisherige Leistung sichert oder eine weitere Runde riskiert.

Untersuche auch, ob bestimmte Extraktionen nur durch Kartenquests oder besondere Bedingungen verfügbar sein sollten.

6.5 Schwierigkeit nicht nur über Lebenspunkte

Die Gegnergesundheit darf nicht zum alleinigen Schwierigkeitsregler werden.

Die Herausforderung soll primär durch Verhalten, Zusammensetzung, Ressourcenknappheit, Raumkontrolle und Ereignisse steigen.

Prüfe die bestehenden Gesundheitsformeln kritisch und schlage bei Bedarf eine bessere Skalierung vor.

⸻

7. UNIVERSAL FLASHLIGHT SYSTEM – DIE TASCHENLAMPE ALS ECHTES AUSRÜSTUNGSSYSTEM

Dieser Bereich ist besonders wichtig und muss als eigenständiges, spielübergreifendes System ausgearbeitet werden.

Die Taschenlampe darf kein einfacher, statischer Lichtkegel sein.

Sie soll sich wie ein echter Gegenstand anfühlen, den der Charakter hält, bedient und benutzt.

Das System muss grundsätzlich in FRONTLINE verfügbar und ausrüstbar sein.

7.1 Grundprinzip

Die Taschenlampe gehört zur allgemeinen Ausrüstung des Charakters.

Sie muss in allen relevanten Spielmodi verfügbar sein.

Auf dunklen Karten soll sie standardmäßig beziehungsweise als regulärer Bestandteil der Ausrüstung sinnvoll integriert sein.

Dabei unterscheiden wir zwischen zwei Situationen:

Normale FRONTLINE-Modi:

* Die Taschenlampe kann ausgerüstet und verwendet werden.
* Auf dunklen Karten kann sie an der Waffe montiert oder anderweitig integriert sein.
* Es gibt keine Batterie- oder Ressourcenverwaltung.
* Die Spieler sollen keine zusätzliche Loot-Mechanik benötigen.
* Die Taschenlampe muss jederzeit zuverlässig funktionieren.

Survival- und Loot-Modi:

* NIGHT WATCH.
* Battle Royale.
* Extraction.

Hier soll die Taschenlampe eine Batterie besitzen.

Der Spieler muss die Batterie aufladen, wechseln oder durch gefundene beziehungsweise gekaufte Energiequellen ersetzen können.

Entwickle dafür ein stimmiges, einfach verständliches System.

7.2 Realistische Bewegung und Handhabung

Die Taschenlampe darf nicht starr auf die Blickrichtung geklebt sein.

Wenn der Charakter sie in der Hand hält, muss sie sich wie ein realer Gegenstand bewegen.

Berücksichtige:

* Handgelenkbewegung.
* Trägheit.
* Beschleunigung und Abbremsen.
* Bewegung beim Gehen.
* Sprintbewegung.
* Waffenwechsel.
* Nachladen.
* Klettern.
* Springen.
* Ducken.
* Hinlegen.
* Interaktionen.
* Trefferreaktionen.
* Tod und Respawn.

Die Lichtquelle muss an der tatsächlichen Taschenlampenposition beziehungsweise an ihrer optischen Achse ausgerichtet sein.

Sie darf nicht unabhängig von der Animation schweben.

Die Bewegungen sollen glaubwürdig, aber kontrollierbar sein.

7.3 Unterschiedliche Montagearten

Untersuche mehrere Varianten:

Handheld:

Der Charakter hält die Taschenlampe in einer Hand.

Das ist besonders für Situationen geeignet, in denen eine Waffe nicht aktiv geführt wird oder eine besondere Ausrüstungssituation besteht.

Weapon-mounted:

Die Taschenlampe ist an der Waffe befestigt.

Sie folgt der Waffenbewegung und der Waffenrichtung.

Integrated equipment:

Bestimmte Waffen oder Ausrüstungssets können eine integrierte Lichtlösung besitzen.

Prüfe, welche Variante in welchen Situationen sinnvoll ist.

Die Taschenlampe darf nicht dazu führen, dass jede Waffe zwangsläufig eine unrealistische Lichtquelle besitzt.

7.4 Interaktion

Die Taschenlampe muss sich aktiv ein- und ausschalten lassen.

Entwickle eine passende Steuerung für:

* PC.
* Controller.
* Touch-Geräte.

Die Bedienung muss mit dem vorhandenen Input-System vereinbar sein.

Sie darf nicht mit wichtigen Kampfaktionen kollidieren.

7.5 Defekte und Störungen

Die Taschenlampe darf gelegentlich flackern, schwächer werden oder kurzzeitig ausfallen.

Wichtig: Das soll kein willkürlicher, dauerhafter Frustmechanismus sein.

Entwickle ein glaubwürdiges System mit klaren Ursachen.

Mögliche Zustände:

* Niedriger Batteriestand.
* Kontaktproblem.
* Überhitzung.
* Beschädigung.
* Feuchtigkeit.
* Erschütterung.

Besonders wichtig ist eine eigene Reparatur- beziehungsweise Schlaganimation:

Die Taschenlampe flackert oder geht aus.

Der Charakter reagiert darauf, schlägt mit der Hand gegen das Gehäuse oder klopft darauf.

Die Lampe springt wieder an.

Diese Animation soll situationsabhängig und glaubwürdig wirken.

Sie darf nicht ständig zufällig ausgelöst werden.

Bei einem tatsächlichen Defekt kann die Funktion vorübergehend eingeschränkt bleiben.

7.6 Batterie- und Energiesystem

In NIGHT WATCH, Battle Royale und Extraction benötigt die Taschenlampe eine Batterie.

Entwickle ein System für:

* Batteriekapazität.
* Verbrauch.
* Unterschiedliche Lichtstärken.
* Batteriewechsel.
* Aufladen.
* Ersatzbatterien.
* Fundorte.
* Inventarverwaltung.
* HUD-Anzeige.
* Energiesparverhalten.

Untersuche, ob Batterien als eigene Inventargegenstände sinnvoll sind oder ob ein vereinfachtes Energiesystem besser zur jeweiligen Spielmechanik passt.

Es muss fair und verständlich bleiben.

Ein Spieler darf nicht durch einen unnötig komplizierten Batteriewechsel im entscheidenden Gefecht praktisch wehrlos werden.

In den normalen Modi ohne Loot- und Ressourcenverwaltung wird die Taschenlampe dagegen nicht durch eine leere Batterie deaktiviert.

7.7 Licht als Gameplay-System

Das Licht soll echte Auswirkungen auf die Umgebung und das Spielerlebnis besitzen.

Prüfe:

* Sichtbarkeit in dunklen Räumen.
* Lichtreflexionen auf Metall und Wasser.
* Schatten.
* Nebel und Staub.
* Lichtkegel und Reichweite.
* Blendung.
* Sichtbarkeit durch Fenster und Türen.
* Lichtquellen anderer Spieler.
* Auswirkungen auf Gegnerverhalten.
* Geräusche beim Bedienen der Taschenlampe.

Insbesondere in NIGHT WATCH soll Licht eine strategische Ressource sein.

Die bestehenden Gegnerideen aus der Zombies-Bibel müssen berücksichtigt werden.

Der Lamplighter reagiert beispielsweise auf Licht. Dunkelheit und Beleuchtung müssen deshalb auch spielmechanisch relevant sein.

Prüfe, welche Gegner auf Licht reagieren, welche es meiden, welche dadurch angelockt werden und welche Lichtquellen gezielt zerstören können.

Das muss konsistent und verständlich sein.

7.8 Technische Anforderungen

Die Taschenlampe muss performant umgesetzt werden.

Untersuche:

* Dynamische Schatten.
* Begrenzte Lichtreichweiten.
* Lichtquellen-Culling.
* Qualitätsprofile.
* Vereinfachte Beleuchtung auf schwachen Geräten.
* Begrenzung gleichzeitiger Lichtquellen.
* Multiplayer-Synchronisation.
* Unterschiedliche lokale und entfernte Darstellung.
* Lichtberechnung für mobile Geräte.

Nicht jeder Spieler muss mit einer vollständig dynamischen, schattenwerfenden Lichtquelle dargestellt werden.

Entwickle sinnvolle Qualitätsstufen.

Das System muss mit Babylon.js und der bestehenden Rendering-Architektur kompatibel sein.

7.9 Einheitliche Integration

Die Taschenlampe soll nicht als isoliertes NIGHT-WATCH-Feature entstehen.

Sie gehört zur allgemeinen Ausrüstung von FRONTLINE.

Sie muss in den relevanten Modi und auf geeigneten Karten konsistent funktionieren.

Die unterschiedlichen Modi erhalten lediglich ihre eigenen Ressourcenregeln.

Dokumentiere die Schnittstellen und Abhängigkeiten zwischen:

* Charakter.
* Waffen.
* Ausrüstung.
* Inventar.
* Licht.
* Audio.
* Gegner-KI.
* HUD.
* Multiplayer.
* Ressourcenverwaltung.

⸻

8. KARTENINTEGRATION

Alle neuen Systeme müssen mit den bestehenden zehn NIGHT-WATCH-Karten zusammengedacht werden.

Insbesondere:

* Blackwater.
* Dead Freight.
* Deepwater.
* High Stakes.
* Sunfall.
* Cold Storage.
* Last Train.
* Final Cut.
* Paper Wings.
* Skyhook.

Jede Karte benötigt eine eigene Identität.

Die vorhandenen besonderen Kartenmechaniken sollen nicht durch generische Systeme ersetzt werden.

Entwickle pro Karte:

* Spezifische Funkereignisse.
* Besondere Licht- und Dunkelheitssituationen.
* Passende Perk-Stationen.
* Eigene narrative Fundstücke.
* Besondere Horde-Eintrittspunkte.
* Besondere Ereignisse.
* Eine passende Extraktionsinszenierung.
* Individuelle Boss- und Questverknüpfungen.

Nicht jede Karte muss jedes Feature gleich stark verwenden.

Manche Karten dürfen besonders auf Licht, andere auf Geräusche, Wasser, Strom, Höhe oder Raumkontrolle setzen.

Die Karten sollen sich auch spielmechanisch voneinander unterscheiden.

⸻

9. DESIGNQUALITÄT UND KONSISTENZ

Alle neuen Systeme müssen zusammenpassen.

Vermeide einzelne coole Ideen, die sich gegenseitig widersprechen.

Achte besonders auf:

* Gameplay-Balance.
* Lore-Konsistenz.
* Technische Umsetzbarkeit.
* Performance.
* Mobile Bedienbarkeit.
* Multiplayer-Synchronisation.
* Audio- und Animationsaufwand.
* Wiederholbarkeit.
* Langzeitmotivation.

Jede Fähigkeit braucht einen klaren Zweck.

Jedes Ereignis braucht eine nachvollziehbare Funktion.

Jede Animation muss spielerisch oder charakterlich etwas beitragen.

Jeder neue Gegenstand braucht einen Platz in der Welt.

Nicht jede Idee muss umgesetzt werden.

Wenn ein Feature mehr Aufwand als Nutzen verursacht, schlage eine bessere Alternative vor.

⸻

10. LIEFERUMFANG – WAS DU ERSTELLEN SOLLST

Erstelle eine zusammenhängende Design-Erweiterung mit mindestens diesen Dokumenten:

A. NIGHT_WATCH_HORDE_ARCHITECTURE.md

Enthält:

* Simulationsstufen.
* Crowd-System.
* Horde Director.
* Navigation.
* Spawn- und Aktivierungslogik.
* Serverautorität.
* Performancebudgets.
* Benchmarkplan.
* Schwache und starke Geräteprofile.
* Technische Risiken.
* Prototyp- und Teststrategie.

B. NIGHT_WATCH_PERK_IDENTITY.md

Enthält:

* Vollständige Perk-Überarbeitung.
* Namen und Produkte.
* Lore.
* Verpackungsdesign.
* Stationen.
* Animationen.
* Audio.
* Visuelle Effekte.
* Gameplay-Wirkungen.
* Balance.
* HUD.
* Multiplayer-Darstellung.

C. NIGHT_WATCH_NARRATIVE_RADIO.md

Enthält:

* Ausgebaute Weltgeschichte.
* Nachtwache und Hafenbehörde.
* Figuren.
* Funkrollen.
* Dialogsystem.
* Beispiel-Dialoge.
* Funkstörungen.
* Lore-Fundstücke.
* Watch Archives.
* Verlorene Waffen und frühere Teams.
* Langfristige Storyentwicklung.

D. NIGHT_WATCH_ROUND_DRAMATURGY.md

Enthält:

* Überarbeitete Wellenstruktur.
* Dynamische Ereignisse.
* Eskalationssystem.
* Erste 15 Runden.
* Bossdramaturgie.
* Extraktion.
* Belohnungen.
* Schwierigkeitskurve.
* Kartenabhängige Besonderheiten.

E. FRONTLINE_FLASHLIGHT_SYSTEM.md

Enthält:

* Spielübergreifendes Taschenlampensystem.
* Handheld und Weapon-mounted.
* Animationen.
* Lichtverhalten.
* Defekte.
* Batterie.
* Ressourcenregeln nach Spielmodus.
* HUD.
* Audio.
* Multiplayer.
* Performance.
* Geräteprofile.
* Schnittstellen zu bestehenden Systemen.

F. Aktualisierung der bestehenden Zombies-Bibel

Die bestehende ZOMBIES_MODE_BIBLE.md soll anschließend auf die neuen Dokumente verweisen.

Sie soll eine klare Übersicht über das Gesamtsystem enthalten.

Vermeide unnötige Doppelungen.

Die bestehenden Inhalte dürfen nicht stillschweigend verschwinden.

Dokumentiere Änderungen, ersetzte Konzepte und offene Entscheidungen.

⸻

11. ARBEITSWEISE UND QUALITÄTSSICHERUNG

Arbeite effizient und sorgfältig.

* Prüfe zunächst die bestehenden Dokumente.
* Erstelle eine kurze Bestandsaufnahme.
* Identifiziere Widersprüche und fehlende Entscheidungen.
* Entwickle die neuen Konzepte.
* Prüfe ihre technische Machbarkeit.
* Verknüpfe Abhängigkeiten.
* Aktualisiere die Dokumentation.
* Prüfe alle internen Links.
* Prüfe die Konsistenz zwischen Roadmap und Dokumentation.

Vermeide unnötige Änderungen an bestehenden Implementierungen.

Führe keine umfangreichen Testsuiten aus, wenn lediglich Dokumentation geändert wurde.

Nutze gezielte Validierungen.

Wenn du neue technische Anforderungen definierst, unterscheide zwischen:

* Bereits vorhanden.
* Benötigte Erweiterung.
* Neue Implementierung.
* Noch zu validieren.

Keine Feature-Fertigstellung behaupten, wenn lediglich ein Konzept dokumentiert wurde.

⸻

12. ROADMAP UND P0-SCHUTZ

Die bestehende FRONTLINE-Roadmap bleibt maßgeblich.

P0 ist noch nicht abgeschlossen.

Die Arbeiten an NIGHT WATCH dürfen nicht dazu führen, dass die grundlegende Qualität des Hauptspiels vernachlässigt wird.

Insbesondere müssen die aktuellen Prioritäten K8 bis K16 und die zugehörigen Abhängigkeiten berücksichtigt werden.

Die neuen Konzepte sollen so vorbereitet werden, dass sie später sauber implementiert werden können.

Ergänze die Roadmap nur dort, wo tatsächliche neue Arbeitspakete oder Abhängigkeiten entstehen.

V20 und V21 bleiben die vorgesehenen Entwicklungsphasen für den Zombie-Modus, sofern die Analyse keinen sachlich begründeten Änderungsbedarf ergibt.

Das universelle Taschenlampensystem muss als spielübergreifendes Feature separat in der Roadmap berücksichtigt werden.

Es darf nicht ausschließlich unter NIGHT WATCH verschwinden.

⸻

13. ABSCHLIESSENDE SELBSTPRÜFUNG

Bevor du deine Arbeit abschließt, beantworte folgende Fragen:

1. Kann NIGHT WATCH durch seine Identität von gewöhnlichen Zombie-Wellenmodi unterschieden werden?
2. Besitzt jeder Perk eine eigene Persönlichkeit?
3. Sind die Animationen und Effekte technisch realistisch umsetzbar?
4. Kann eine große Horde dargestellt und simuliert werden, ohne jedes Modell vollständig zu berechnen?
5. Ist die Server- und Client-Verantwortung sauber getrennt?
6. Entwickelt sich die Spannung über mehrere Runden?
7. Ist Extraktion eine echte Entscheidung?
8. Wird die Lore im Gameplay erlebbar?
9. Besitzt das Funkgerät eine erkennbare Persönlichkeit?
10. Hat die Taschenlampe eine sinnvolle Funktion in allen relevanten Modi?
11. Sind Batterieverbrauch und Ressourcenverwaltung sinnvoll auf die Modi verteilt?
12. Ist das Lichtsystem performant auf schwachen Geräten?
13. Sind die neuen Systeme mit den bestehenden FRONTLINE-Mechaniken kompatibel?
14. Sind offene Fragen und technische Risiken ehrlich dokumentiert?

Wenn du bei einem Punkt nur eine theoretische Antwort geben kannst, kennzeichne ihn als noch nicht verifiziert.

⸻

ABSCHLUSS – DIE EIGENTLICHE VISION

Wir wollen nicht einfach einen weiteren Zombie-Modus bauen.

Wir wollen einen Modus, bei dem man nachts um drei Uhr noch eine Runde spielen möchte, weil man unbedingt wissen will, was hinter dem nächsten verschlossenen Bereich steckt.

Einen Modus, in dem eine kaputte Taschenlampe im falschen Moment gefährlicher sein kann als ein einzelner Zombie.

Einen Modus, in dem eine alte Waffe eine Geschichte erzählt.

Einen Modus, in dem ein scheinbar harmloses Getränk eine völlig absurde, aber spielmechanisch sinnvolle Wirkung entfaltet.

Einen Modus, in dem ein trockener Funkspruch die Situation auflockert und Sekunden später die Hölle losbricht.

Einen Modus, in dem die Horde nicht einfach größer wird, sondern intelligenter, unberechenbarer und bedrohlicher wirkt.

Technisch intelligent. Spielerisch abwechslungsreich. Atmosphärisch dicht. Kreativ mutig. Eigenständig.

Lass deiner Kreativität freien Lauf, solange du die Identität von FRONTLINE, die Welt von Port Meridian und die technischen Realitäten des Projekts respektierst.

Wenn dir eine bessere Idee einfällt als die hier beschriebenen Beispiele, nimm sie.

Wir wollen keine Kopie eines bekannten Zombie-Modus.

Wir wollen NIGHT WATCH.

