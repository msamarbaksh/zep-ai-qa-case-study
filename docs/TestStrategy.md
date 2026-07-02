# Teststrategie — Reisekostenagent

## Produktverständnis

Der Reisekostenagent ist ein KI-gestütztes Buchhaltungswerkzeug. Ein Benutzer lädt ein Belegbild oder eine PDF-Datei hoch. Die Pipeline verläuft in zwei klar getrennten Phasen:

**Phase 1 — KI-Extraktion (nicht-deterministisch)**
1. OCR liest den Rohtext aus der hochgeladenen Datei.
2. Ein LLM analysiert die OCR-Ausgabe und extrahiert: Betrag, Datum, Händler, MwSt.-Satz, Ausgabenkategorie.
3. Der Agent ordnet die Kategorie einem DATEV-Kontokennzeichen zu und erzeugt einen Buchungsvorschlag.

**Phase 2 — Benutzerentscheidung und Export (deterministisch)**
4. Der Benutzer prüft den Vorschlag.
5. Der Benutzer kann den Vorschlag unverändert bestätigen, einzelne Felder korrigieren oder ihn ablehnen.
6. Bei Bestätigung wird eine DATEV-Exportzeile geschrieben.

Die Grenze zwischen Phase 1 und Phase 2 ist der Buchungsvorschlag. Alles ab dem Vorschlag kann deterministisch getestet werden, indem ein bekannter Vorschlagszustand injiziert wird.

---

## Top-3-Risiken

### Risiko 1 — Falsches DATEV-Konto

**Was schiefgehen kann:** Das LLM oder ein nachgelagerter Mapping-Schritt weist einer Ausgabenkategorie das falsche DATEV-Konto zu. Eine Mahlzeit wird unter Reisekosten statt unter Bewirtungskosten gebucht, oder eine OCR-Ziffernverwechslung wandelt `4606` in `4666` um (ein nicht existierendes Konto).

**Warum es wichtig ist:** Falsche Kontokennzeichen erzeugen nicht-konforme DATEV-Exporte. Buchhaltungsteams und Prüfer können dies ohne eine zeilenweise Überprüfung kaum erkennen. Der Fehler pflanzt sich unbemerkt in die Buchhaltung fort.

**Erkennungsansatz:** Jedes vorgeschlagene Konto gegen die bekannte Gültigkeitsliste (`4606, 4654, 4660, 4670, 4673`) prüfen. Jedes Konto außerhalb dieser Menge ist ein sofortiger Fehler. Für Konten innerhalb der Menge mit Ground-Truth-Labels auf einem Golden-Dataset vergleichen.

---

### Risiko 2 — OCR-/LLM-Extraktionsfehler

**Was schiefgehen kann:** OCR verliest Ziffern (z. B. `0 → 6`, `1 → 7`), schneidet Felder ab oder scheitert an minderwertigen Scans. Das LLM kann Werte halluzinieren, Datumsformate verwechseln oder die MwSt. ignorieren, wenn sie an einer unüblichen Position gedruckt ist.

**Warum es wichtig ist:** Ein falscher Betrag oder ein falsches Datum im Buchungsvorschlag wird direkt in den DATEV-Export übernommen, wenn der Benutzer ohne genaue Prüfung bestätigt. Systematische Fehler bei einer Belegart (z. B. eine bestimmte Druckschrift) betreffen jeden Beleg dieses Händlers.

**Erkennungsansatz:** Ein Golden-Dataset mit Belegen und bekannten Ground-Truth-Werten aufbauen. Extraktion ausführen und mit feldspezifischen Toleranzregeln vergleichen (siehe KI-Evaluierungsstrategie). Feldgenaue Treffsicherheit über die Zeit verfolgen und Deployments an Mindestschwellenwerte koppeln.

---

### Risiko 3 — Fehlerhafter DATEV-Export

**Was schiefgehen kann:** Selbst wenn der Agent korrekt extrahiert und der Benutzer bestätigt, kann der Serialisierungsschritt, der die Exportzeile schreibt, fehlerhafte Ausgaben erzeugen — falsche Spaltenreihenfolge, fehlendes MwSt.-Feld, numerisches Format inkompatibel mit dem DATEV-Import.

**Warum es wichtig ist:** Die Exportdatei ist das primäre Ergebnis des Produkts. Ein strukturell ungültiger Export bedeutet, dass die Datei überhaupt nicht in DATEV importiert werden kann — eine kritische Regression, unabhängig davon, wie korrekt die vorgelagerte KI war.

**Erkennungsansatz:** Nach der Bestätigung prüfen, ob die Exportzeile alle Pflichtfelder mit korrekten Werten enthält. Wenn ein Schema oder Fixture für das DATEV-Exportformat verfügbar ist, die Zeile direkt dagegen validieren.

---

## Testpyramide

```
         ┌─────────────────────┐     ┌──────────────────────────────┐
         │   E2E (Playwright)  │     │                              │
         │   ~4 Tests          │     │   KI-Qualitäts-Gate          │
         ├─────────────────────┤     │   (offline, parallel)        │
         │  Integration        │     │                              │
         │                     │     │  · Golden-Dataset-Auswertung │
         ├─────────────────────┤     │  · Plausibilitätsprüfungen   │
         │  Unit               │     │  · Genauigkeitsschwellenwerte│
         │  (die meisten Tests)│     │  · Regressions-Gate bei      │
         └─────────────────────┘     │    Modell-/Prompt-Änderungen │
                                     └──────────────────────────────┘
              deterministisch              nicht-deterministisch
```

**Begründung:**

- Unit-Tests decken deterministische Geschäftslogik ab: Kontomapping, Feldvalidierung, MwSt.-Berechnung und DATEV-Zeilenserialisierung. Diese Tests sind schnell, stabil und günstig zu warten.
- Integrationstests validieren die Schnittstellen zwischen Komponenten, z. B. OCR-Service-Antworten, Buchungsvorschlags-APIs, Export-Endpunkte und API-Verträge.
- E2E-Tests validieren die geschäftskritischsten Benutzerreisen im echten Browser. Auf vier Szenarien begrenzt, um unnötige Wartung und instabiles Verhalten zu vermeiden.
- Die KI-Auswertung steht **neben** der Pyramide, nicht darunter. Sie ist ein eigenständiges Qualitäts-Gate für nicht-deterministische Komponenten (OCR, LLM) und läuft offline gegen ein kuratiertes Golden-Dataset. Sie steuert Modell- und Prompt-Deployments unabhängig von der Standard-CI-Pipeline.

---

## Deterministische vs. nicht-deterministische Teile

| Bereich | Typ | Testansatz |
|---|---|---|
| Datei-Upload | Deterministisch | Playwright, Input-File-API |
| Dateivalidierung (Format/Größe) | Deterministisch | Playwright + Unit-Tests für Validator |
| UI-Navigation und Zustand | Deterministisch | Playwright |
| Feldbearbeitung (bestätigen/korrigieren/ablehnen) | Deterministisch | Playwright |
| DATEV-Exportzeile erstellen | Deterministisch | Playwright + Integration/Unit |
| OCR-Textextraktion | Nicht-deterministisch | Golden-Dataset-Auswertung |
| LLM-Feldextraktion | Nicht-deterministisch | Golden-Dataset-Auswertung |
| DATEV-Buchungsvorschlag | Nicht-deterministisch | Golden-Dataset + Plausibilitätsprüfungen |

**Grundprinzip:** In E2E-Tests wird die nicht-deterministische KI-Ausgabe als ein im UI sichtbares Ergebnis behandelt. Tests prüfen, dass ein Vorschlag *angezeigt wird* und eine *erwartete Struktur hat*, aber keine exakten KI-generierten Werte. Exakte Wertprüfungen gehören in die KI-Auswertungsschleife gegen kontrollierte Eingaben.

---

## Priorisierung — Ein Tag verfügbar

Wenn nur ein Tag zur Verfügung steht, maximiert folgende Reihenfolge die Risikoabdeckung:

1. **Happy-Path-E2E** — beweist, dass der Kernablauf von Anfang bis Ende funktioniert. Ohne dies ist alles andere bedeutungslos.
2. **DATEV-Exportinhalt-Assertion** — testet direkt Risiko 3 (Exportkorrektheit), den wirkungsstärksten stillen Fehler.
3. **Ungültiger Upload / Fehlerbehandlung** — schützt die Datenintegrität am Eintrittspunkt.
4. **Kontovalidierungs-Unit-Test** — günstigster Test mit der höchsten Erkennungsrate für Risiko 1.
5. **Korrekturablauf-E2E** — deckt den Fall ab, bei dem die KI falsch liegt, der Benutzer es aber korrigiert; der Export muss die Korrektur widerspiegeln.
6. **Ablehnungsablauf-E2E** — geringeres Risiko, aber wichtig für Datenhygiene.
7. **KI-Auswertung Golden-Dataset (erster Durchlauf)** — auf den nächsten Tag verschoben, wenn Zeit verbleibt; mit einem kleinen Satz von 10–20 Belegen beginnen.

Explorative Tests mit Grenzfall-Belegen (verblasste Tinte, Fremdsprachen, ungewöhnliche MwSt.-Layouts) sind wertvoll, liegen aber explizit außerhalb des Scope von Tag eins.
