import { describe, test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function loginStaff(app: any, screen: any, account: 'hotelFinance' | 'adminFinance') {
  const user = credentials.user(account);
  await app.open('/dang-nhap');
  await screen.getByRole('button', 'Nhân sự').tap();
  await screen.getByTestId('staff-email').fill(user.username);
  await screen.getByLabel('Mật khẩu').fill(user.password);
  await screen.getByTestId('staff-submit').tap();
}

describe('Finance MVP hotel payout request', () => {
  test('hotel requests payout and admin approves then confirms manual payment', { timeout: 120_000 }, async ({ app, screen, browser }) => {
    await loginStaff(app, screen, 'hotelFinance');
    await screen.getByTestId('tab-payouts').tap();
    const hotelPayoutRow = screen.getByTestId('po-row');
    await expect(hotelPayoutRow.getByText('450.000đ')).toBeVisible();
    await app.screenshot('finance-mvp-01-hotel-locked');

    await screen.getByTestId('payout-request-create').tap();
    await expect(screen.getByText('Đang chờ duyệt')).toBeVisible();
    await app.screenshot('finance-mvp-02-hotel-requested');

    await app.clearState();
    await loginStaff(app, screen, 'adminFinance');
    await screen.getByTestId('tab-adminSettle').tap();
    await screen.getByRole('tab', 'Chi trả khách sạn').tap();
    await expect(screen.getByText('Yêu cầu chi trả từ khách sạn')).toBeVisible();
    await expect(screen.getByTestId('admin-payout-requests').getByText('Chờ duyệt')).toBeVisible();

    await screen.getByTestId('payout-request-approve').tap();
    await screen.getByTestId('payout-request-approve-confirm').tap();
    await expect(screen.getByText('Đã duyệt')).toBeVisible();
    await app.screenshot('finance-mvp-03-admin-approved');

    await screen.getByTestId('payout-paid').last().tap();
    await screen.getByTestId('payout-paid-ref').fill('E2E-MANUAL-20261213-001');
    await screen.getByTestId('payout-paid-confirm').tap();
    await expect(screen.getByText('Đã chi trả')).toBeVisible();
    await app.screenshot('finance-mvp-04-admin-paid');

    await app.clearState();
    await loginStaff(app, screen, 'hotelFinance');
    await screen.getByTestId('tab-payouts').tap();
    await expect(screen.getByText('Đã trả')).toBeVisible();
    await expect(screen.getByText('Đã chi trả')).toBeVisible();
    await expect(screen.getByText('E2E-MANUAL-20261213-001')).toBeVisible();
    await app.screenshot('finance-mvp-05-hotel-paid');
  });
});
