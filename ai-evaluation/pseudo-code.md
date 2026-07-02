# KI-Auswertung Pseudo-Code — OCR / LLM Ausgabequalität

## Zweck

Dieses Dokument beschreibt die Auswertungsschleife, die die Qualität der OCR- und LLM-Extraktion im Reisekostenagenten misst und als Gate fungiert. Es ist kein Playwright. Es läuft offline gegen ein Golden-Dataset und wird durch Modell- oder Prompt-Änderungen ausgelöst.

---

## Gültigkeitsregister für Konten

```
VALID_DATEV_ACCOUNTS = {
  "4606": "Verpflegungspauschale",
  "4654": "Bewirtungskosten",
  "4660": "Reisekosten — Unterkunft",
  "4670": "Reisekosten — Taxi / allgemeine Reise",
  "4673": "Bahn / öffentliche Verkehrsmittel"
}
```

---

## Qualitätsschwellenwerte (Deployment-Gates)

```
THRESHOLDS = {
  account_exact_match:    0.95,   // 95 % der Konten müssen exakt mit Ground Truth übereinstimmen
  amount_within_tolerance: 0.97,  // 97 % der Beträge müssen innerhalb von ±0,01 liegen
  date_exact_match:       0.95,
  vat_exact_match:        0.96,
  plausibility_pass_rate: 1.00,   // 100 % — kein ungültiges Konto darf akzeptiert werden
  critical_failure_rate:  0.00    // 0 % — keine halluzierten oder fehlenden Pflichtfelder
}

AMOUNT_TOLERANCE = 0.01  // EUR
CONFIDENCE_MIN   = 0.90  // Minimaler feldgenaue Konfidenzwert zur automatischen Übernahme
```

---

## Auswertungsschleife

```
FUNCTION evaluate_golden_dataset(dataset, model_version):

  metrics = initialise_metrics()    // Zähler für jedes Feld, Gesamtzahlen pro Durchlauf

  FOR EACH receipt IN dataset:

    // ── Schritt 1: Vollständige Agent-Pipeline ausführen ─────────────────────
    agent_output = run_agent(receipt.file)
    //   agent_output = {
    //     amount:        float | null,
    //     date:          string | null,   // ISO 8601
    //     merchant:      string | null,
    //     vat_rate:      float | null,    // 0.0, 0.07 oder 0.19
    //     datev_account: string | null,   // z. B. "4606"
    //     confidence:    { amount, date, merchant, vat_rate, datev_account }
    //   }

    // ── Schritt 2: Pflichtfelder vorhanden ───────────────────────────────────
    FOR EACH field IN [amount, date, merchant, vat_rate, datev_account]:
      IF agent_output[field] IS null OR agent_output[field] IS empty:
        record_failure(metrics, receipt.id, field, "missing_required_field")
        // Kritischer Fehler — Auswertung für diesen Beleg abbrechen.
        CONTINUE to next receipt

    // ── Schritt 3: Konfidenzprüfung ──────────────────────────────────────────
    FOR EACH field IN agent_output.confidence:
      IF agent_output.confidence[field] < CONFIDENCE_MIN:
        record_low_confidence(metrics, receipt.id, field, agent_output.confidence[field])
        // Felder mit niedriger Konfidenz werden separat gezählt; sie führen nicht automatisch
        // zum Fehler, aber eine hohe Rate ist selbst ein Qualitätssignal.

    // ── Schritt 4: Plausibilitätsprüfungen (modellunabhängig) ────────────────
    IF agent_output.datev_account NOT IN VALID_DATEV_ACCOUNTS:
      // Beispiel: "4666" ist nicht in der Liste — wahrscheinlich OCR-Ziffernverwechslung 0 → 6.
      record_failure(metrics, receipt.id, "datev_account",
                     "invalid_account_not_in_registry",
                     expected=receipt.ground_truth.datev_account,
                     actual=agent_output.datev_account)
      metrics.plausibility_failures += 1
      // Kein Ground-Truth-Vergleich für ungültige Konten — es ist bereits falsch.
      CONTINUE to next check

    IF agent_output.amount < 0.01 OR agent_output.amount > 9999.99:
      record_failure(metrics, receipt.id, "amount", "amount_out_of_plausible_range",
                     actual=agent_output.amount)

    IF agent_output.date IS in the future OR agent_output.date IS more than 2 years ago:
      record_failure(metrics, receipt.id, "date", "date_out_of_plausible_range",
                     actual=agent_output.date)

    IF agent_output.vat_rate NOT IN [0.00, 0.07, 0.19]:
      record_failure(metrics, receipt.id, "vat_rate", "invalid_vat_rate",
                     actual=agent_output.vat_rate)

    // ── Schritt 5: Ground-Truth-Vergleich ────────────────────────────────────
    ground_truth = receipt.ground_truth

    //  Betrag — Toleranzabgleich
    IF abs(agent_output.amount - ground_truth.amount) <= AMOUNT_TOLERANCE:
      metrics.amount_correct += 1
    ELSE:
      record_failure(metrics, receipt.id, "amount", "amount_mismatch",
                     expected=ground_truth.amount,
                     actual=agent_output.amount,
                     delta=abs(agent_output.amount - ground_truth.amount))

    //  Datum — exakter Abgleich (nach Normalisierung auf ISO 8601)
    IF normalise_date(agent_output.date) == normalise_date(ground_truth.date):
      metrics.date_correct += 1
    ELSE:
      record_failure(metrics, receipt.id, "date", "date_mismatch",
                     expected=ground_truth.date,
                     actual=agent_output.date)

    //  MwSt.-Satz — exakter Abgleich
    IF agent_output.vat_rate == ground_truth.vat_rate:
      metrics.vat_correct += 1
    ELSE:
      record_failure(metrics, receipt.id, "vat_rate", "vat_mismatch",
                     expected=ground_truth.vat_rate,
                     actual=agent_output.vat_rate)

    //  DATEV-Konto — exakter Abgleich (nur erreicht, wenn Konto die Plausibilitätsprüfung bestand)
    IF agent_output.datev_account == ground_truth.datev_account:
      metrics.account_correct += 1
    ELSE:
      record_failure(metrics, receipt.id, "datev_account", "account_mismatch",
                     expected=ground_truth.datev_account,
                     actual=agent_output.datev_account)

    metrics.total_evaluated += 1

  // ── Schritt 6: Endmetriken berechnen ─────────────────────────────────────
  results = {
    account_exact_match:     metrics.account_correct    / metrics.total_evaluated,
    amount_within_tolerance: metrics.amount_correct     / metrics.total_evaluated,
    date_exact_match:        metrics.date_correct       / metrics.total_evaluated,
    vat_exact_match:         metrics.vat_correct        / metrics.total_evaluated,
    plausibility_pass_rate:  1 - (metrics.plausibility_failures / metrics.total_evaluated),
    critical_failure_rate:   metrics.critical_failures  / len(dataset),
    low_confidence_rate:     metrics.low_confidence_total / (len(dataset) * NUM_FIELDS)
  }

  store_metrics(results, model_version, timestamp=now())

  // ── Schritt 7: Regressions-Gate ──────────────────────────────────────────
  gate_passed = TRUE

  FOR EACH metric IN THRESHOLDS:
    IF results[metric] < THRESHOLDS[metric]:
      log_regression(metric,
                     threshold=THRESHOLDS[metric],
                     actual=results[metric])
      gate_passed = FALSE

  IF gate_passed:
    RETURN PASS   // Deployment kann fortgesetzt werden
  ELSE:
    RETURN FAIL   // Deployment wird blockiert; Untersuchung erforderlich
```

---

## Hinweise

- `run_agent(file)` ist die vollständige Produktionspipeline (OCR + LLM). Die Auswertungsschleife mockt keine der beiden Komponenten.
- `normalise_date(d)` konvertiert `DD.MM.YYYY`, `MM/DD/YYYY` und ähnliche Formate vor dem Vergleich nach `YYYY-MM-DD`.
- `store_metrics(...)` schreibt Ergebnisse in einen Zeitreihenspeicher (z. B. eine Datenbanktabelle oder eine JSON-Datei im Auswertungsartefaktverzeichnis). Historische Daten ermöglichen Trendanalysen über Modellversionen hinweg.
- Das `plausibility_pass_rate`-Gate ist auf `1,00` gesetzt. Selbst ein einziges ungültiges DATEV-Konto in der Produktion ist inakzeptabel, da es sich unbemerkt in den Buchungsexport fortsetzt.
- Die im Fallbeispiel beschriebene OCR-Verwechslung `4606 → 4666` wird in Schritt 4 (Plausibilitätsprüfung) erkannt, noch bevor der Ground-Truth-Vergleich erreicht wird — dies bestätigt, dass das Gate ein Modell blockieren würde, das diesen Fehler konsistent produziert.
