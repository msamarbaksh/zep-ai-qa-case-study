/**
 * Ablehnungsablauf
 *
 * Annahmen:
 * - Ein Klick auf [data-testid="btn-reject-booking"] schließt den aktuellen Vorschlag.
 * - Bei einer Ablehnung wird keine Exportzeile erstellt — [data-testid="export-row"] muss absent bleiben.
 * - Nach der Ablehnung ist das Buchungsvorschlags-Panel nicht mehr sichtbar (geleert oder ausgeblendet).
 * - Ein gültiges PDF-Beleg-Fixture existiert unter ./fixtures/valid-receipt.pdf.
 * - Falls die Seite eine bereits vorhandene Exportliste aus anderen Sitzungen zeigt, prüft der Test,
 *   dass keine *neue* Exportzeile hinzugefügt wurde (Anzahl bleibt 0, wenn die Liste leer beginnt).
 */

import { test, expect } from '@playwright/test';
import path from 'path';

const FIXTURE_RECEIPT = path.resolve(__dirname, 'fixtures/valid-receipt.pdf');

test.describe('Ablehnungsablauf — Benutzer lehnt Vorschlag ab, kein Export erstellt', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');

    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_RECEIPT);

    await expect(page.getByTestId('booking-suggestion')).toBeVisible({ timeout: 15_000 });
  });

  test('sollte den Buchungsvorschlag ausblenden, wenn der Benutzer ihn ablehnt', async ({ page }) => {
    await page.getByTestId('btn-reject-booking').click();

    await expect(page.getByTestId('booking-suggestion')).not.toBeVisible();
  });

  test('sollte nach einer Ablehnung keine Exportzeile erstellen', async ({ page }) => {
    // Absicherung: Vor der Aktion bestätigen, dass die Liste leer ist.
    await expect(page.getByTestId('export-row')).toHaveCount(0);

    await page.getByTestId('btn-reject-booking').click();

    // Nach der Ablehnung muss die Anzahl bei null bleiben.
    await expect(page.getByTestId('export-row')).toHaveCount(0);
  });

  test('sollte nach einer sauberen Ablehnung kein Fehlerbanner anzeigen', async ({ page }) => {
    await page.getByTestId('btn-reject-booking').click();

    await expect(page.getByTestId('error-banner')).not.toBeVisible();
  });
});
