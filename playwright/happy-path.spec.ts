/**
 * Happy Path
 *
 * Annahmen:
 * - Die Anwendung läuft unter der in playwright.config.ts konfigurierten Basis-URL.
 * - Ein gültiges PDF-Beleg-Fixture existiert unter ./fixtures/valid-receipt.pdf.
 * - Nach dem Upload verarbeitet der Agent den Beleg automatisch (kein manueller Auslöser nötig).
 * - [data-testid="booking-suggestion"] wird sichtbar, sobald die Verarbeitung abgeschlossen ist.
 * - Das Bestätigen einer Buchung hängt [data-testid="export-row"] ohne Navigation an die Seite an.
 * - Die Exportzeile gibt den bestätigten Betrag über den Textinhalt von [data-testid="export-row"]
 *   oder einem Kindelement aus; die exakte DOM-Struktur wird hier nur grob geprüft.
 */

import { test, expect } from '@playwright/test';
import path from 'path';

const FIXTURE_RECEIPT = path.resolve(__dirname, 'fixtures/valid-receipt.pdf');

test.describe('Happy Path — Upload, Bestätigen, Export', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('sollte nach dem Hochladen eines gültigen Belegs einen Buchungsvorschlag anzeigen', async ({ page }) => {
    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_RECEIPT);

    await expect(page.getByTestId('upload-status')).toBeVisible();
    await expect(page.getByTestId('booking-suggestion')).toBeVisible({ timeout: 15_000 });
  });

  test('sollte nach der OCR-Extraktion alle Pflichtbuchungsfelder vorausfüllen', async ({ page }) => {
    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_RECEIPT);

    await expect(page.getByTestId('booking-suggestion')).toBeVisible({ timeout: 15_000 });

    // Prüft, dass jedes Feld vorhanden und nicht leer ist — exakte Werte sind nicht-deterministisch
    // und werden separat in der KI-Auswertungspipeline validiert.
    await expect(page.getByTestId('field-amount')).not.toBeEmpty();
    await expect(page.getByTestId('field-date')).not.toBeEmpty();
    await expect(page.getByTestId('field-merchant')).not.toBeEmpty();
    await expect(page.getByTestId('field-account')).not.toBeEmpty();
    await expect(page.getByTestId('field-vat')).not.toBeEmpty();
  });

  test('sollte nach Bestätigung der Buchung durch den Benutzer eine Exportzeile erstellen', async ({ page }) => {
    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_RECEIPT);

    await expect(page.getByTestId('booking-suggestion')).toBeVisible({ timeout: 15_000 });

    // Vorgeschlagenen Betrag erfassen, um zu prüfen, dass er in der Exportzeile erscheint.
    const suggestedAmount = await page.getByTestId('field-amount').inputValue();

    await page.getByTestId('btn-confirm-booking').click();

    const exportRow = page.getByTestId('export-row').first();
    await expect(exportRow).toBeVisible();
    await expect(exportRow).toContainText(suggestedAmount);
  });

  test('sollte bei einem erfolgreichen Upload kein Fehlerbanner anzeigen', async ({ page }) => {
    const fileInput = page.getByTestId('upload-receipt');
    await fileInput.setInputFiles(FIXTURE_RECEIPT);

    await expect(page.getByTestId('booking-suggestion')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('error-banner')).not.toBeVisible();
  });
});
