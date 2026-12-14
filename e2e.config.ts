import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';

export default {
  workers: 1,
  assertionTimeout: 25000,
  credentials: {
    hotelFinance: { username: 'finance.hotel@demo.airrest.vn', password: process.env.E2E_DEMO_PASSWORD ?? '' },
    adminFinance: { username: 'finance.admin@demo.airrest.vn', password: process.env.E2E_DEMO_PASSWORD ?? '' },
  },
  targets: [{
    engine: web(),
    app: {
      url: process.env.APP_URL ?? 'http://localhost:5174',
    },
  }],
} satisfies E2EConfig;

