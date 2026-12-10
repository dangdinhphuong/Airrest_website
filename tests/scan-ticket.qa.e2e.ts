import { describe, test } from '@e2e-dev/web';
import { expect } from 'e2e';

describe('boarding pass scanner', () => {
  test('opens the scanner dialog from the flight form', async ({ app, screen }) => {
    await app.open('/');

    await screen.getByRole('button', 'Quét mã thẻ lên tàu').tap();

    await expect(screen.getByRole('dialog', 'Quét mã thẻ lên tàu')).toBeVisible();
    await expect(screen.getByText('Tải ảnh thẻ lên tàu')).toBeVisible();
  });

  test('closes the scanner dialog', async ({ app, screen }) => {
    await app.open('/');
    await screen.getByRole('button', 'Quét mã thẻ lên tàu').tap();
    await screen.getByRole('dialog', 'Quét mã thẻ lên tàu').waitFor();

    await screen.getByRole('button', 'Đóng').tap();

    await expect(screen.getByRole('dialog', 'Quét mã thẻ lên tàu')).not.toBeVisible();
  });

  test('reads a boarding-pass QR and fills the flight form', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByRole('button', 'Quét mã thẻ lên tàu').tap();
    await screen.getByRole('dialog', 'Quét mã thẻ lên tàu').waitFor();

    await screen.getByLabel('Tải ảnh thẻ lên tàu').setInputFiles('tests/fixtures/boarding-sample.png');

    await expect(screen.getByRole('dialog', 'Quét mã thẻ lên tàu')).not.toBeVisible();
    await expect(screen.getByRole('textbox', 'Số hiệu chuyến bay')).toHaveValue('AC834');
    await expect(browser.locator('input[type="date"]')).toHaveValue('2026-08-14');
  });

  test('reads printed flight details from an image with OCR', async ({ app, screen, browser }) => {
    await app.open('/');
    await screen.getByRole('button', 'Quét mã thẻ lên tàu').tap();
    await screen.getByRole('dialog', 'Quét mã thẻ lên tàu').waitFor();

    await screen.getByLabel('Tải ảnh thẻ lên tàu').setInputFiles('tests/fixtures/boarding-ocr.png');

    await expect(screen.getByRole('dialog', 'Quét mã thẻ lên tàu')).not.toBeVisible();
    await expect(screen.getByRole('textbox', 'Số hiệu chuyến bay')).toHaveValue('VN218');
    await expect(browser.locator('input[type="date"]')).toHaveValue('2026-12-09');
  });
});
