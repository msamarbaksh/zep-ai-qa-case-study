# KI-Evaluierungsstrategie — Reisekostenagent

---

## 1. Evaluierungsphilosophie

### Warum deterministische Assertions bei OCR und LLM versagen

Klassisches Softwaretesten basiert auf der Annahme, dass eine gegebene Eingabe immer dieselbe Ausgabe produziert. Für einen DATEV-Export-Serialisierer gilt das. Für einen OCR-Stack oder ein LLM gilt es nicht.

OCR-Ausgaben variieren je nach Bildauflösung, Beleuchtung, Schriftart und Kompressionsartefakten. Dasselbe Belegbild kann bei einem erneuten Durchlauf leicht unterschiedlichen Rohtext erzeugen. LLMs fügen eine weitere Varianzschicht hinzu: selbst bei `temperature=0` ist die Ausgabe nicht absolut deterministisch über Infrastrukturversionen hinweg, und Prompt-Formulierungen verschieben das Verhalten systematisch, ohne Fehler zu werfen.

Das Problem ist nicht nur Varianz — es ist die **fehlende Fehlerpropagierung**. Ein LLM, das `4606` als `4666` ausgibt, wirft keine Exception. Es gibt keinen Stack-Trace. Der Fehler landet still im Buchungsvorschlag und von dort im DATEV-Export.

### Deterministisches Testen vs. probabilistische KI-Evaluierung

| Dimension | Deterministisches Testen | Probabilistische KI-Evaluierung |
|---|---|---|
| Eingabe → Ausgabe | 1:1, reproduzierbar | 1:Verteilung, variabel |
| Fehlersignal | Exception, falscher Rückgabewert | Abweichung von Ground Truth |
| Assertion | exakter Vergleich | Schwellenwert + Toleranz |
| Testeinheit | Funktion, Endpoint | Modell × Prompt × Datenverteilung |
| Qualitätsmaß | Bestanden/Nicht bestanden | Precision, Recall, Accuracy, F1 |
| Regressionssignal | CI-Fehler | Metrischer Abfall unter Schwellenwert |
| Regressionsursache | Code-Änderung | Modell-, Prompt-, Daten- oder Formatänderung |

**Kritischer Punkt:** Probabilistische Evaluierung ersetzt deterministisches Testen nicht. Die Serialisierung, das Mapping, die UI-Flows und der Export werden weiterhin mit klassischen Tests abgedeckt. Die probabilistische Schicht gilt ausschließlich für OCR und LLM-Extraktion. Diese Grenze ist in der Architektur zu ziehen und einzuhalten.

---

## 2. Golden Dataset

### Aufbau

Ein Golden-Dataset ist kein Testdatensatz im klassischen Sinne. Es ist ein **kuratiertes Referenzkorpus**, das die Variationsbreite der Produktion abbildet — nicht den Idealfall.

**Mindeststartgröße:** 100 Belege (nicht 50 — unter 100 ist die statistische Aussagekraft für Feldgenauigkeiten über 95 % zu gering). Wachstumsziel: 500+ innerhalb von sechs Monaten.

**Zusammensetzung nach Belegtyp:**
- Hotelrechnungen (Konto 4660) — verschiedene Hotelketten, Länder, Währungen
- Taxibelege (Konto 4670) — handgeschrieben, gedruckt, App-generiert
- Bahntickets (Konto 4673) — DB, Auslands-Bahn, Spartickets vs. Flextickets
- Bewirtungsbelege (Konto 4654) — Restaurant, Catering, mit/ohne Trinkgeld
- Verpflegungspauschalen (Konto 4606) — Tagespauschale, Auslandsreise

**Abdeckung kritischer Grenzfälle:**
- Verblasste oder beschädigte Belege (Thermopapier nach 6 Monaten)
- Handgeschriebene Beträge
- Fremdsprachige Belege (EN, FR, IT, PL) mit deutschen MwSt.-Regeln
- Unübliche MwSt.-Positionen (Fußzeile, separate Seite, tabellarisch)
- Belege mit mehreren MwSt.-Sätzen auf einem Dokument
- Beträge mit Komma- vs. Punkt-Dezimaltrenner
- Datumsformate: `24.06.2026`, `24/06/2026`, `Jun 24, 2026`, `2026-06-24`
- Sehr niedrige Beträge (< 1 €) und sehr hohe Beträge (> 5.000 €)
- Belege ohne explizite MwSt.-Angabe (Kleinunternehmerregelung)
- Doppelbelege (gleicher Händler, gleicher Betrag, unterschiedliches Datum)

### Versionierung

Das Dataset wird gemeinsam mit dem Modell und dem Prompt versioniert — als atomares Tripel:

```
evaluation-run/
  dataset-version: v1.4
  model-version:   gpt-4o-2024-11-20
  prompt-hash:     a3f9c12
  results:         results-2026-06-24.json
```

Eine Evaluation ohne dieses Tripel ist nicht reproduzierbar und damit wertlos als Regressionsbasis.

### Pflege der Ground Truth

Labels werden von mindestens einem Menschen mit Buchhaltungskenntnissen gesetzt, nicht vom Entwicklungsteam. Neue Fehlerfälle aus der Produktion werden innerhalb eines Sprints aufgenommen — aber **erst nach manueller Verifikation**. Unkuratierte Produktionskorrekturen direkt ins Dataset zu übernehmen ist ein klassischer Fehler: Benutzer machen selbst Fehler, und falsche Labels vergiften die Evaluierungsbasis.

**Schwachstelle in der ursprünglichen Planung:** Ein statisches Dataset ohne zeitliche Dimension übersieht Formatdrift. Händler aktualisieren ihre Beleglayouts. Steuersätze ändern sich. Das Dataset benötigt einen expliziten **Refresh-Zyklus** (quartalsweise) und einen temporalen Split, der sicherstellt, dass neuere Belege nicht ausschließlich im Training-, sondern auch im Evaluierungsset landen.

---

## 3. Feldgenaue Evaluierung

### Betrag (`amount`)

| Strategie | Regel |
|---|---|
| Toleranzabgleich | Abweichung ≤ €0,02 akzeptiert (Rundungsdifferenz) |
| Semantische Validierung | Betrag muss positiv, numerisch und in EUR sein |
| Business-Regel | Betrag > €0 und < €10.000 (konfigurierbar nach Kategorie); Hotelbelege > €500 werden zur Überprüfung markiert |
| Exakter Abgleich | Nicht sinnvoll — Normalisierungsunterschiede sind akzeptabel |

**Besondere Fallstricke:** OCR liest `€ 1.234,56` als `1.234.56` oder `123456`. Die Normalisierungslogik muss Komma- und Punkt-Trennzeichen vor dem Vergleich vereinheitlichen. Dieser Normalisierungsschritt ist deterministisch und muss separat unit-getestet sein.

### Datum (`date`)

| Strategie | Regel |
|---|---|
| Normalisierung | Alle Formate auf ISO 8601 (`YYYY-MM-DD`) konvertieren vor Vergleich |
| Exakter Abgleich | Nach Normalisierung exakt |
| Plausibilitätsregel | Nicht in der Zukunft; nicht älter als 3 Jahre |
| Semantische Validierung | Muss ein gültiges Kalenderdatum sein (kein `30.02.2026`) |

**Schwachstelle:** Datumsfelder auf Belegen sind häufig mehrdeutig. `04/06/2026` ist in Deutschland der 4. Juni, in den USA der 6. April. Das LLM muss explizit zur deutschen Datumskonvention instruiert werden, und die Evaluation muss Grenzfälle mit DD-MM-Ambiguität gesondert tracken.

### Händlername (`merchant`)

| Strategie | Regel |
|---|---|
| Exakter Abgleich | Nicht empfohlen — zu fragil |
| Normalisierter Abgleich | Kleinschreibung, Satzzeichen entfernt, Leerzeichen normalisiert |
| Semantische Validierung | Händlername darf nicht leer sein; darf nicht der Firmenname des Benutzers sein |
| Toleranz | Levenshtein-Distanz ≤ 2 als akzeptabel für kurze Namen |

**Kritischer Hinweis:** Feldgenauigkeit für `merchant` ist die am wenigsten aussagekräftige Metrik. Wichtiger ist die **Klassifikationsgenauigkeit**: Wird aus „Hotel Metropol GmbH" korrekt Konto 4660 abgeleitet? `merchant` ist ein Zwischenfeld, kein Zielfeld. Testen Sie die Ableitung, nicht die Zeichenkette.

### MwSt.-Satz (`vat_rate`)

| Strategie | Regel |
|---|---|
| Exakter Abgleich | Pflicht — 7 % vs. 19 % ist kein Toleranzbereich |
| Business-Regel | Für Deutschland nur 0 %, 7 %, 19 % zulässig |
| Kombinations-Validierung | Kategorie × MwSt.-Satz muss plausibel sein (Bewirtung → 19 %, nicht 7 %) |
| Sonderfall | Belege ohne MwSt.-Ausweis (Kleinunternehmer) → `0 %` mit Flag |

### Kategorie (`category`)

Kategorie ist ein internes Zwischenfeld. Es wird nicht in den DATEV-Export übernommen, aber es steuert das Kontomapping. Eine falsche Kategorie produziert garantiert ein falsches Konto.

| Strategie | Regel |
|---|---|
| Exakter Abgleich | Gegen definierte Kategorie-Enum |
| Semantic Validation | Kategorie muss einer der definierten Werte sein |
| Downstream-Validierung | Kategorie → DATEV-Konto muss der Mapping-Tabelle entsprechen |

**Empfehlung:** Evaluieren Sie `category` und `datev_account` gemeinsam als Einheit. Eine korrekte Kategorie mit falschem Konto (oder umgekehrt) ist ein Systemfehler, kein Feldproblem.

### DATEV-Konto (`datev_account`)

| Strategie | Regel |
|---|---|
| Exakter Abgleich | Pflicht — 4606 ≠ 4660 |
| Gültigkeitsprüfung | Muss in der definierten Kontoliste enthalten sein |
| Business-Regel | Kategorie-Konto-Kombination muss der Mapping-Tabelle entsprechen |
| Regressions-Gate | ≥ 95 % exakte Trefferquote; 100 % Plausibilitätsbestehensrate |

Dies ist das kritischste Feld. Ein Fehler hier ist ein stiller Buchhaltungsfehler mit Compliance-Risiko.

---

## 4. Plausibilitätsvalidierung

Plausibilitätsprüfungen sind **modellunabhängige Business-Regeln**, die unmögliche Kombinationen erkennen. Sie laufen, bevor Ground-Truth-Vergleiche stattfinden, und blockieren eine Ausgabe unabhängig vom Konfidenzwert.

| Unmögliche Kombination | Erkennungsregel | Schweregrad |
|---|---|---|
| Händler „Hotel ..." → Konto 4670 (Taxi) | Händler-Keyword-Matching × Kontoprüfung | Kritisch |
| Händler „Taxi ..." → Konto 4660 (Unterkunft) | Händler-Keyword-Matching × Kontoprüfung | Kritisch |
| Bewirtungsbeleg → MwSt. 7 % | Kategorie × MwSt.-Kombination | Hoch |
| Unbekanntes DATEV-Konto | Nicht in `VALID_DATEV_ACCOUNTS` | Kritisch |
| Beleg ohne Betrag | `amount` ist null oder 0 | Kritisch |
| Zukünftiges Datum | `date` > heute | Hoch |
| Negativer Betrag | `amount` < 0 | Hoch |
| Betrag > €9.999 ohne manuelle Freigabe | Außerhalb Standardbereich | Mittel |
| OCR-Konto `4666` | Nicht in Gültigkeitsliste | Kritisch (Ziffernverwechslung 0→6) |

**Schwachstelle im klassischen Ansatz:** Plausibilitätsregeln werden oft als einfache Einzelfeldprüfungen implementiert. Das übersieht **Kombinations-Anomalien**. Ein Hotelbelegbetrag von €12,50 ist technisch plausibel, aber für eine Unterkunft unrealistisch niedrig. Ein vollständiger Plausibilitätsprüfer kombiniert Felder: `category × amount range`, `merchant_keyword × account`, `vat_rate × category`. Diese Cross-Field-Validierungen sind wertvoller als Einzelfeldprüfungen.

---

## 5. Konfidenz-Schwellenwert-Strategie

### Stufenmodell

| Konfidenz | Verhalten |
|---|---|
| > 95 % | Automatische Übernahme des Vorschlags |
| 70 %–95 % | Feld zur Benutzerprüfung markiert |
| < 70 % | Feld als hohes Risiko hervorgehoben, Bestätigung erzwungen |

### Kritische Einschränkung — Konfidenz allein reicht nicht

Dies ist die wichtigste Einschränkung der gesamten Strategie: **LLM-Konfidenzwerte sind nicht kalibriert.**

Ein Modell kann `datev_account: "4666"` mit 97 % Konfidenz ausgeben. Dieses Konto existiert nicht. Die Plausibilitätsprüfung aus Abschnitt 4 erkennt den Fehler — die Konfidenz hätte ihn durchgelassen.

Konfidenz misst, wie sicher das Modell von seiner Ausgabe ist — nicht, ob die Ausgabe korrekt ist. Bei schlecht kalibrierten Modellen korrelieren hohe Konfidenzwerte schwach mit tatsächlicher Korrektheit. Vor der Einführung von Konfidenz-Schwellenwerten muss die **Kalibrierungsgüte** des Modells gemessen werden:

```
Erwartete Kalibrierung: Precision bei Konfidenz 90–95 % ≈ 92 %
Tatsächlich gemessen:   Precision bei Konfidenz 90–95 % = 71 %  → schlecht kalibriert
```

**Empfehlung:** Konfidenz-Schwellenwerte nie isoliert einsetzen. Immer mit Plausibilitätsvalidierung kombinieren. Die Konfidenz ist ein ergänzendes Signal, kein Entscheidungsmerkmal. Wenn das Modell keine feldgenauen Konfidenzwerte liefert, sind Plausibilitätsprüfungen der einzige verlässliche Filter.

---

## 6. Fehlermuster

| Fehlermuster | Beschreibung | Erkennungsstrategie |
|---|---|---|
| **OCR-Ziffernverwechslung** | `0 → 6` ergibt `4666` statt `4606` | Plausibilitätsprüfung gegen Kontoliste |
| **Halluzination** | LLM erfindet Felder, die nicht auf dem Beleg stehen | Kein Ground-Truth-Match; Plausibilitätsprüfung schlägt an |
| **Prompt-Drift** | Kleines Prompt-Update verändert Ausgabeformat subtil | Diff der Ausgabestrukturen über Evaluierungsläufe |
| **Modell-Drift** | Neues Modell-Release verändert Verhalten ohne sichtbaren Anlass | Regression-Gate auf Golden-Dataset |
| **Unerwartetes Formatting** | LLM gibt `"12,50 €"` statt `12.50` zurück | Normalisierungstest; Formatvarianzen im Dataset |
| **Abgeschnittene OCR** | Lange Belegtexte werden vom OCR-Kontext abgeschnitten | Vollständigkeitsprüfung aller Pflichtfelder |
| **Falsche Sprachdetektierung** | Englischer Beleg → englisches Datum `Jun 24` statt `24.06.` | Datumsformat-Normalisierungstest |
| **Falsche Händlerklassifikation** | „REWE" wird als Bewirtung statt Verpflegungspauschale klassifiziert | Händler-Kategorie-Matrix im Golden-Dataset |
| **Falscher MwSt.-Satz** | 19 % auf Bahnticket statt 7 % | Kategorie × MwSt.-Kombinations-Validierung |
| **Falsches Kontomapping** | Kategorie korrekt, aber Konto falsch — Mapping-Tabellenfehler | Kategorie-Konto-Konsistenzprüfung |

**Blind Spot:** Prompt-Drift und Modell-Drift sehen im Einzelfall identisch aus. Ohne das Tripel (Dataset-Version, Modell-Version, Prompt-Hash) aus Abschnitt 2 ist die Ursache nicht isolierbar. Das ist kein akademisches Problem — es bestimmt, ob das Fix-Team den Prompt oder das Modell anpassen muss.

---

## 7. Regressionsstrategie

### Auslöser

Eine vollständige Evaluierung wird automatisch ausgelöst bei:
- OCR-Modell-Upgrade
- Prompt-Änderung (auch minimale Formulierungsänderungen)
- LLM-Modell-Versionswechsel
- Änderung der Kategorie-Konto-Mapping-Tabelle
- Dataset-Erweiterung (neue Belege können bestehende Metriken verschieben)

### Gemessene Metriken

| Metrik | Definition |
|---|---|
| **Precision** | Anteil der korrekt vorgeschlagenen Felder an allen vorgeschlagenen Feldern |
| **Recall** | Anteil der korrekt erkannten Felder an allen tatsächlich vorhandenen Feldern |
| **Feldgenaue Accuracy** | Pro Feld: Anteil exakter oder toleranzkonformer Treffer |
| **Business Accuracy** | Anteil der Belege, bei denen `datev_account` + `amount` + `date` alle korrekt sind — dies ist das einzige Maß, das zählt |
| **False Positives** | Felder, die extrahiert wurden, obwohl sie nicht auf dem Beleg stehen |
| **False Negatives** | Felder, die auf dem Beleg stehen, aber nicht extrahiert wurden |
| **Plausibilitätsbestehensrate** | Anteil der Ausgaben ohne Plausibilitätsverletzung |

**Hinweis zur Business Accuracy:** Dies ist die wichtigste Metrik, wird aber am seltensten explizit definiert. Einzelfeldgenaue Accuracy verbirgt, dass ein Beleg mit korrektem Betrag aber falschem Konto im DATEV-Export falsch gebucht wird. Business Accuracy misst das Ergebnis, nicht die Einzelfelder.

### Deployment-Gates

| Metrik | Schwellenwert |
|---|---|
| `datev_account` Accuracy | ≥ 95 % |
| `amount` Accuracy (±€0,02) | ≥ 97 % |
| `date` Accuracy | ≥ 95 % |
| `vat_rate` Accuracy | ≥ 96 % |
| Plausibilitätsbestehensrate | 100 % |
| Business Accuracy | ≥ 90 % |
| Critical Failure Rate | 0 % |

Das Deployment wird blockiert, wenn eine einzelne Gate-Metrik unterschritten wird. Verbesserungen in einem Feld kompensieren keine Regression in einem anderen.

---

## 8. Human-in-the-Loop

### Korrekturpfad

Wenn der Benutzer ein Feld im Buchungsvorschlag ändert, erzeugt das System ein strukturiertes **Korrekturevent**:

```json
{
  "receipt_id": "...",
  "field": "datev_account",
  "ai_suggestion": "4666",
  "user_correction": "4606",
  "correction_source": "user_edit",
  "timestamp": "2026-06-24T10:00:00Z"
}
```

### Feedback-Loop in die Evaluierung

Korrekturevents sind wertvolle Signale — aber sie dürfen **nicht direkt als Ground Truth** ins Dataset übernommen werden.

**Warum nicht:** Benutzer machen Fehler. Benutzer mit schlechtem Buchhaltungswissen korrigieren `4670` (Taxi) nach `4660` (Unterkunft) — weil beides „Reise" ist. Diese fehlerhafte Korrektur als Ground Truth zu behandeln würde das Dataset verschlechtern.

**Korrekter Prozess:**
1. Korrekturevent wird gesammelt und in einer Review-Queue gespeichert.
2. Ein Buchhaltungsexperte validiert die Korrektur — nicht das Entwicklungsteam.
3. Nach Validierung wird der Beleg mit der korrigierten Ground Truth ins Dataset aufgenommen.
4. Korrekturen, die über einem Konfidenz-Schwellenwert lagen, werden als besonders wertvolle Grenzfälle markiert.

**Zukünftige Modellverbesserung:** Kuratierte Korrekturdaten können für Fine-Tuning oder Few-Shot-Prompt-Erweiterungen genutzt werden — aber erst nach einer separaten Governance-Prüfung und niemals ohne Kontrollgruppe, die das Basismodell evaluiert.

---

## 9. Produktionsmonitoring

### Metriken

| Metrik | Definition | Alarmschwelle |
|---|---|---|
| **Korrekturrate** | Anteil der Buchungen, die der Benutzer vor Bestätigung ändert | > 15 % |
| **Ablehnungsrate** | Anteil der Vorschläge, die komplett abgelehnt werden | > 10 % |
| **Konfidenzverteilung** | Histogramm der Konfidenzwerte über alle Felder | Median-Abfall um > 5 % |
| **Unbekannte Konten** | Anzahl der Ausgaben mit nicht-gültigem DATEV-Konto | > 0 (Null-Toleranz) |
| **OCR-Fehlerrate** | Anteil der Uploads, bei denen OCR kein verwertbares Ergebnis liefert | > 3 % |
| **Extraktionsgenauigkeit** | Sampling-basierte Stichprobe aus Produktion, manuell bewertet | < 90 % |
| **Export-Fehlerrate** | Anteil der DATEV-Exporte, die fehlschlagen oder abgelehnt werden | > 0,5 % |

**Drift-Erkennung:** Einzelne Metrik-Snapshots reichen nicht. Produktionsmonitoring muss Trends erkennen. Eine Korrekturrate, die über drei Wochen von 8 % auf 14 % steigt, ist ein Warnsignal — selbst wenn 14 % noch unter dem Alarm-Schwellenwert liegt. Verwenden Sie gleitende Durchschnitte mit Trendwarnung, nicht nur Schwellenwert-Alerts.

---

## 10. KI-Qualitäts-Dashboard

### Empfohlene KPIs

| KPI | Zielwert | Kritischer Bereich |
|---|---|---|
| **Beleg-Accuracy** (Business Accuracy) | ≥ 90 % | < 85 % |
| **Feldgenaue Accuracy** (Durchschnitt über alle Felder) | ≥ 95 % | < 90 % |
| **Buchungs-Accuracy** (Vorschlag × Benutzer bestätigt ohne Änderung) | ≥ 85 % | < 75 % |
| **DATEV-Konto-Accuracy** | ≥ 95 % | < 90 % |
| **Korrekturrate** | ≤ 10 % | > 15 % |
| **Durchschnittliche Konfidenz** | ≥ 85 % | < 75 % |
| **Export-Erfolgsrate** | ≥ 99,5 % | < 99 % |

**Hinweis zur Dashboard-Governance:** Ein Dashboard ohne definierten Verantwortlichen ist dekorativ. Für jeden KPI muss klar sein, wer bei einem Alert reagiert, innerhalb welcher SLA, und welcher Prozess ausgelöst wird. Andernfalls sind die Metriken sichtbar aber nicht handlungsfähig.

---

## 11. Zukünftige Verbesserungen

### Active Learning

Das System identifiziert automatisch Belege, bei denen das Modell unsicher ist (niedrige Konfidenz oder Grenzfall-Klassifikation), und priorisiert diese für die manuelle Annotation. Dies maximiert den Informationsgewinn pro Labeling-Aufwand.

**Risiko, das oft übersehen wird:** Active Learning kann einen Feedback-Loop erzeugen. Wenn das Modell systematisch bei einem Belegtyp schlecht ist, werden diese überproportional annotiert — das Dataset wird unbalanciert. Active Learning benötigt eine **Diversitätsbedingung**, die sicherstellt, dass seltene Belegtypen nicht aus dem Annotationspool verdrängt werden.

### LLM-as-Judge

Ein separates LLM bewertet die Ausgaben des primären Extraktions-LLMs — insbesondere für schwer zu messende Felder wie Händlerklassifikation und Kategoriezuordnung.

**Kritische Einschränkung:** LLM-as-Judge-Systeme können dieselben Biases haben wie das bewertete Modell, wenn beide vom selben Anbieter oder auf ähnlichen Daten trainiert wurden. Der Judge muss auf seine eigene Kalibrierungsgüte hin getestet werden. Verwenden Sie ein anderes Modell als Judge, nicht dieselbe Version wie der Agent.

### Synthetische Testdaten

Für seltene Grenzfälle (verblasste Belege, Handschrift, unbekannte Händler) können synthetische Belege generiert werden — mit kontrollierten Eigenschaften, die echte Belege dieser Klasse nicht in ausreichender Zahl liefern.

**Caveat:** Synthetische Daten messen, ob das Modell synthetische Belege versteht — nicht, ob es echte Belege versteht. Synthetische Daten sind eine Ergänzung, kein Ersatz für echte Produktionsdaten.

### Automatische Grenzfallgenerierung

Produktions-Korrekturdaten (aus dem Human-in-the-Loop-Pfad) werden automatisch analysiert, um Muster zu identifizieren, die noch nicht im Golden-Dataset abgedeckt sind. Das System schlägt neue Testfälle vor, anstatt darauf zu warten, dass ein Tester sie erkennt.

### Self-Healing Evaluation Pipelines

Wenn sich das Ausgabeformat des LLMs subtil ändert (z. B. `"amount": "12,50 €"` statt `"amount": 12.50`), sollte die Evaluation-Pipeline dies erkennen und einen Format-Normalisierungsschritt automatisch einschalten — anstatt die gesamte Evaluation mit einem Parse-Fehler abzubrechen. Die Pipeline muss robust gegen Format-Variance sein, ohne inhaltliche Fehler zu ignorieren.

### Kontinuierliche KI-Evaluierung

Die Golden-Dataset-Evaluation sollte nicht nur bei Deployments laufen. Sie sollte auf einem Sampling der täglichen Produktionsausgaben laufen — mit manuell verifizierten Stichproben als Referenz. So werden Drift-Phänomene erkannt, die erst Wochen nach einem Deployment sichtbar werden.

**Abschließende Anmerkung zur Strategie insgesamt:** Die größte Schwachstelle bei KI-Evaluierungsframeworks ist nicht die fehlende Technik — es ist die fehlende **Ownership**. Evaluierungsläufe, die nur bei Deployments stattfinden und deren Ergebnisse kein Produktionsteam verantwortet, sind Compliance-Theater. Die Strategie ist nur so gut wie der Prozess, der ihr folgt.
