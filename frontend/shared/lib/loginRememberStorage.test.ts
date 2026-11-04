import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  loadRememberedEmail,
  persistRememberedEmail,
} from './loginRememberStorage';

describe('loginRememberStorage utility', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('returns default null email and remember false when storage is empty (opt-in, shared devices)', async () => {
    const result = await loadRememberedEmail();
    expect(result.email).toBeNull();
    expect(result.remember).toBe(false);
  });

  it('persists and loads remembered email with Web Crypto AES-GCM encryption', async () => {
    const testEmail = 'driver@wasla.sa';

    await persistRememberedEmail(testEmail, true);
    const loaded = await loadRememberedEmail();

    expect(loaded.email).toBe(testEmail);
    expect(loaded.remember).toBe(true);
  });

  it('clears cipher when remember is set to false', async () => {
    await persistRememberedEmail('test@wasla.sa', true);
    await persistRememberedEmail(null, false);

    const loaded = await loadRememberedEmail();
    expect(loaded.email).toBeNull();
    expect(loaded.remember).toBe(false);
  });

  it('migrates legacy plaintext email to v2 AES-GCM cipher seamlessly', async () => {
    localStorage.setItem('muhimmat_login_email', 'legacy@wasla.sa');

    const loaded = await loadRememberedEmail();
    expect(loaded.email).toBe('legacy@wasla.sa');

    // Legacy plaintext key should be removed after migration
    expect(localStorage.getItem('muhimmat_login_email')).toBeNull();
    // v2 cipher key should be set
    expect(localStorage.getItem('muhimmat_login_email_v2')).not.toBeNull();
  });
});
