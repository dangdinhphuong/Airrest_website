import { describe, test } from '@e2e-dev/web';
import { expect } from 'e2e';

describe('Google passenger sign in', () => {
  test('opens Google authorization from the passenger login page', async ({ app, screen, browser }) => {
    await app.open('/dang-nhap');

    await screen.getByTestId('google-auth').tap();

    await expect(browser).toHaveURL(/^https:\/\/accounts\.google\.com\//);
  });
});
