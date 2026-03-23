import { env } from '../config/env.js';
import type { EmailMessage, EmailProvider } from './types.js';

const GHL_VERSION = '2021-04-15';

export class GhlProvider implements EmailProvider {
  private baseUrl: string;
  private token: string;
  private locationId: string;
  private emailFrom: string;
  private emailFromName: string;
  private emailReplyTo?: string;

  constructor() {
    if (!env.GHL_BASE_URL || !env.GHL_API_TOKEN || !env.GHL_LOCATION_ID || !env.GHL_EMAIL_FROM || !env.GHL_EMAIL_FROM_NAME) {
      throw new Error('GHL configuration is incomplete');
    }

    this.baseUrl = env.GHL_BASE_URL;
    this.token = env.GHL_API_TOKEN;
    this.locationId = env.GHL_LOCATION_ID;
    this.emailFrom = env.GHL_EMAIL_FROM;
    this.emailFromName = env.GHL_EMAIL_FROM_NAME;
    this.emailReplyTo = env.GHL_EMAIL_REPLY_TO;
  }

  async ensureContact(email: string, name?: string): Promise<{ contactId: string }> {
    const resp = await fetch(`${this.baseUrl}/contacts/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.token}`,
        Version: GHL_VERSION
      },
      body: JSON.stringify({
        locationId: this.locationId,
        email,
        name: name ?? email
      })
    });

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`GHL contact error: ${resp.status} ${text}`);
    }

    const data = (await resp.json()) as { contact?: { id?: string } };
    const contactId = data?.contact?.id;
    if (!contactId) {
      throw new Error('GHL contact id missing in response');
    }

    return { contactId };
  }

  async send(message: EmailMessage): Promise<{ messageId: string }> {
    const { contactId } = await this.ensureContact(message.toEmail, message.toName);

    const resp = await fetch(`${this.baseUrl}/conversations/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.token}`,
        Version: GHL_VERSION
      },
      body: JSON.stringify({
        type: 'Email',
        contactId,
        emailFrom: this.emailFrom,
        emailFromName: this.emailFromName,
        emailReplyTo: this.emailReplyTo,
        subject: message.subject,
        html: message.html,
        status: 'pending'
      })
    });

    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`GHL email error: ${resp.status} ${text}`);
    }

    const data = (await resp.json()) as { message?: { id?: string } };
    const messageId = data?.message?.id ?? 'unknown';
    return { messageId };
  }
}
