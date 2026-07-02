# ZEP AI-Native QA Engineer – Fallstudie

## Übersicht

Dieses Repository enthält meine Lösung für die ZEP-Fallstudie zur Stelle als AI-Native QA Engineer.

Das getestete Produkt ist ein **Reisekostenagent**: Ein Benutzer lädt einen Beleg hoch, OCR liest ihn ein, ein LLM extrahiert strukturierte Felder (Betrag, Datum, Händler, MwSt., Kategorie), der Agent schlägt eine DATEV-konforme Buchung vor, und der Benutzer kann bestätigen, korrigieren oder ablehnen. Bei Bestätigung wird eine DATEV-Exportzeile erzeugt.

Die Lösung demonstriert QA-Denken über deterministische UI-Abläufe, KI-Ausgabebewertung, Risikopriorisierung und Dokumentation — keine lauffähige Anwendung.

---

## Repository-Struktur

```
zep-ai-qa-case-study/
├── README.md                          # Diese Datei
├── docs/
│   ├── TestStrategy.md                # Risikoanalyse, Testpyramide, Priorisierung
│   └── AI_Evaluation_Strategy.md      # Bewertungsansatz für nicht-deterministische KI
├── playwright/
│   ├── happy-path.spec.ts             # Vollständiger Ablauf: Upload → Bestätigen → Export
│   ├── correction.spec.ts             # Benutzer korrigiert Konto vor der Bestätigung
│   ├── rejection.spec.ts              # Benutzer lehnt Vorschlag ab, kein Export erstellt
│   └── invalid-upload.spec.ts         # Nicht unterstützte Datei löst Fehlermeldung aus
└── ai-evaluation/
    └── pseudo-code.md                 # Auswertungsschleife für OCR/LLM-Ausgabequalität
```

---

## Annahmen

- Die Anwendung stellt `data-testid`-Attribute wie in der Spezifikation angegeben bereit; alle Selektoren sind stabil und nicht an CSS-Klassen oder Textinhalte gebunden.
- Die Basis-URL lautet `http://localhost:3000`. Für andere Umgebungen ist `playwright.config.ts` entsprechend anzupassen.
- Der Datei-Upload erfolgt über ein Standard-`<input type="file">`-Element, das mit `[data-testid="upload-receipt"]` verknüpft ist.
- Nach einem erfolgreichen Upload verarbeitet der Agent den Beleg automatisch und befüllt `[data-testid="booking-suggestion"]` ohne zusätzliche Benutzeraktion.
- Das Element `[data-testid="export-row"]` erscheint in einer Liste oder Tabelle auf derselben Seite, sobald eine Buchung bestätigt wurde; eine Navigation zu einer separaten Route ist nicht erforderlich.
- Eine Ablehnung löscht den aktuellen Vorschlag und erstellt keine Exportzeile.
- Beim Test für ungültige Uploads führt eine nicht unterstützte oder beschädigte Datei dazu, dass die Anwendung `[data-testid="error-banner"]` mit einer Nachricht anzeigt, die das Wort „ungültig" oder „invalid" enthält (Groß-/Kleinschreibung ignoriert).
- Es ist keine Authentifizierungsschicht im Scope; die Tests setzen eine bereits authentifizierte Sitzung oder einen öffentlichen Endpunkt voraus.
- Test-Fixtures (gültiger PDF-Beleg, beschädigte Datei) befinden sich unter `playwright/fixtures/`. Die Platzhalterpfade in den Tests müssen vor dem Ausführen durch echte Assets ersetzt werden.

---

## So liest man die Lösung

| Datei | Worauf zu achten ist |
|---|---|
| `docs/TestStrategy.md` | Risikoranking, Begründung der Testpyramide, was bei Zeitdruck wegfällt |
| `docs/AI_Evaluation_Strategy.md` | Wie man nicht-deterministische Ausgaben ingenieurmäßig bewertet |
| `playwright/*.spec.ts` | Testdesign: Benennung, Selektordisziplin, Assertionsabsicht, Absicherungs-Assertions |
| `ai-evaluation/pseudo-code.md` | End-to-End-Auswertungsschleife einschließlich Regressions-Gate |

Beginnen Sie mit `TestStrategy.md`, um das Risikomodell zu verstehen, und lesen Sie dann die Playwright-Specs als Designartefakte, die direkt auf die Top-Risiken abbilden.

---

## Hinweis zur Ausführbarkeit

Die Playwright-Tests sind **Designartefakte**. Sie dokumentieren Absicht, Selektorverträge und Assertionsstrategie. Sie sind ohne die echte Anwendung, Fixture-Assets und eine konfigurierte `playwright.config.ts` nicht zur Ausführung vorgesehen. Es werden keine Build- oder Installationsanweisungen angegeben, da diese zur Bewertung des QA-Denkens nicht erforderlich sind.

---

## Hinweis zur KI-Nutzung

Claude Code wurde verwendet, um initiale Playwright-Test-Gerüste zu generieren und die Dokumentationsstruktur zu verbessern. Abschließende Risikoanalyse, Priorisierung, Assertions und der KI-Evaluierungsansatz wurden manuell überprüft und auf Basis von QA-Erfahrung angepasst.
