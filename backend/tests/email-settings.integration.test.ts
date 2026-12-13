import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../api/app';
import { PERM } from '../config/permissions';
import { readEmailSettings } from '../services/email/settings';
import { getTransport } from '../services/email/transport';
import { closeDb, freshDb, mkAdmin, one } from './support/db';

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
run('SMTP admin settings', () => {
  const app = createApp();
  const path = '/api/v1/admin/email-settings';
  const settings = { enabled: false, host: 'smtp.example.com', port: 465, secure: true, user: 'sender@example.com', password: 'example-test-secret', from: 'sender@example.com', fromName: 'AIRREST' };
  let token: string;
  let noPermission: string;
  beforeAll(async () => {
    await freshDb({ roles: true });
    token = (await mkAdmin([PERM.ADMIN_CONFIG_WRITE])).token;
    noPermission = (await mkAdmin([])).token;
  });
  afterAll(() => closeDb());

  it('restricts configuration to authorized staff and encrypts secrets', async () => {
    expect((await request(app).get(path).set('Authorization', `Bearer ${noPermission}`)).status).toBe(403);
    expect((await request(app).put(path).set('Authorization', `Bearer ${noPermission}`).send(settings)).status).toBe(403);
    const response = await request(app).put(path).set('Authorization', `Bearer ${token}`).send(settings);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ source: 'admin', hasPassword: true, enabled: false });
    expect(response.body).not.toHaveProperty('password');
    expect((await one('SELECT settings_enc FROM email_settings WHERE id = 1')).settingsEnc).not.toContain(settings.password);
    expect(await readEmailSettings()).toMatchObject(settings);
    expect((await getTransport()).disabled).toBe(true);
    const { password, ...withoutPassword } = settings;
    const update = await request(app).put(path).set('Authorization', `Bearer ${token}`).send({ ...withoutPassword, port: 587, secure: false });
    expect(update.status).toBe(200);
    expect(await readEmailSettings()).toMatchObject({ password, port: 587, secure: false });
    const read = await request(app).get(path).set('Authorization', `Bearer ${token}`);
    expect(read.body).not.toHaveProperty('password');
    expect((await request(app).post(path + '/verify').set('Authorization', `Bearer ${token}`)).status).toBe(422);
  });
});
