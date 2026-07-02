/**
 * Ungültiger Upload
 *
 * Annahmen:
 * - Ein beschädigtes/nicht unterstütztes Fixture existiert unter ./fixtures/corrupt-file.xyz.
 *   Diese Datei hat einen nicht unterstützten MIME-Typ und/oder ist absichtlich beschädigt.
 * - Die Anwendung reagiert auf einen ungültigen Upload mit der Anzeige von [data-testid="error-banner"].
 * - Der Text des Fehlerbanners enthält das Wort "invalid" (Groß-/Kleinschreibung ignoriert); die genaue
 *   Nachricht wird nicht geprüft, um die Tests nicht an Textänderungen zu koppeln.
 * - Bei einem ungültigen Upload wird [data-testid="booking-suggestion"] niemals angezeigt.
 * - Eine leere Datei (0 Bytes) wird von der Anwendung als ungültig behandelt.
 */

import { test, expect } from '@playwright/test';
import path from 'path';

const FIXTURE_CORRUPT = path.resolve(__dirname, 'fixtures/corrupt-file.xyz');
const FIXTURE_EMPTY   = path.resolve(__dirname, 'fixtures/empty-file.pdf');

test.describe('Ungültiger Upload — nicht unterstützte oder beschädigte Datei löst Fehler aus', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('sollte ein Fehlerbanner anzeigen, wenn ein nicht unterstützter Dateityp hochgeladen wird', async ({ page }) => {
    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_CORRUPT);

    await expect(page.getByTestId('error-banner')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('error-banner')).toContainText(/invalid/i);
  });

  test('sollte nach einem ungültigen Upload keinen Buchungsvorschlag anzeigen', async ({ page }) => {
    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_CORRUPT);

    await expect(page.getByTestId('error-banner')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('booking-suggestion')).not.toBeVisible();
  });

  test('sollte ein Fehlerbanner anzeigen, wenn eine leere Datei (0 Bytes) hochgeladen wird', async ({ page }) => {
    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_EMPTY);

    await expect(page.getByTestId('error-banner')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('error-banner')).toContainText(/invalid/i);
  });

  test('sollte nach einem ungültigen Upload keine Exportzeile erstellen', async ({ page }) => {
    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_CORRUPT);

    await expect(page.getByTestId('error-banner')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('export-row')).toHaveCount(0);
  });
});
