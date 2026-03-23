import { env } from '../config/env.js';
import type { EmailProvider } from './types.js';
import { GhlProvider } from './ghl.js';

class NoopProvider implements EmailProvider {
  async send(): Promise<{ messageId: string }> {
    return { messageId: 'noop' };
  }
}

export function getEmailProvider(): EmailProvider {
  if (env.EMAIL_PROVIDER === 'ghl') {
    return new GhlProvider();
  }

  return new NoopProvider();
}
