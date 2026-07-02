/**
 * Korrekturablauf
 *
 * Annahmen:
 * - [data-testid="field-account"] ist ein bearbeitbares Eingabefeld (kein schreibgeschütztes Anzeigeelement).
 * - Das Feld akzeptiert ein DATEV-Kontokennzeichen als einfachen String — keine Dropdown-Suche erforderlich.
 * - Die Exportzeile gibt das gebuchte Kontokennzeichen in ihrem Textinhalt aus, sodass es geprüft werden kann.
 * - Ein gültiges PDF-Beleg-Fixture existiert unter ./fixtures/valid-receipt.pdf.
 * - Der KI-Vorschlag kann ein beliebiges gültiges oder ungültiges Konto vorschlagen; der Test überschreibt
 *   es mit einem bekannt korrekten Wert (4660), um den Korrekturgpfad deterministisch zu testen.
 */

import { test, expect } from '@playwright/test';
import path from 'path';

const FIXTURE_RECEIPT = path.resolve(__dirname, 'fixtures/valid-receipt.pdf');

// Bekannt gültiges DATEV-Konto: Reisekosten — Unterkunft.
const CORRECTED_ACCOUNT = '4660';

test.describe('Korrekturablauf — Benutzer bearbeitet Konto vor der Bestätigung', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');

    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_RECEIPT);

    // Warten, bis der KI-Vorschlag erscheint, bevor Felder bearbeitet werden.
    await expect(page.getByTestId('booking-suggestion')).toBeVisible({ timeout: 15_000 });
  });

  test('sollte dem Benutzer erlauben, das vorgeschlagene DATEV-Konto zu ändern', async ({ page }) => {
    const accountField = page.getByTestId('field-account');

    await accountField.clear();
    await accountField.fill(CORRECTED_ACCOUNT);

    await expect(accountField).toHaveValue(CORRECTED_ACCOUNT);
  });

  test('sollte das korrigierte Konto nach der Bestätigung in der Exportzeile widerspiegeln', async ({ page }) => {
    const accountField = page.getByTestId('field-account');

    await accountField.clear();
    await accountField.fill(CORRECTED_ACCOUNT);

    await page.getByTestId('btn-confirm-booking').click();

    const exportRow = page.getByTestId('export-row').first();
    await expect(exportRow).toBeVisible();

    // Die Exportzeile muss das vom Benutzer korrigierte Konto enthalten, nicht den ursprünglichen KI-Vorschlag.
    await expect(exportRow).toContainText(CORRECTED_ACCOUNT);
  });

  test('sollte bei Bestätigung einer korrigierten Buchung kein Fehlerbanner anzeigen', async ({ page }) => {
    const accountField = page.getByTestId('field-account');

    await accountField.clear();
    await accountField.fill(CORRECTED_ACCOUNT);

    await page.getByTestId('btn-confirm-booking').click();

    await expect(page.getByTestId('error-banner')).not.toBeVisible();
  });
});
