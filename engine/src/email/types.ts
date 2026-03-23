export type EmailMessage = {
  toEmail: string;
  toName?: string;
  subject: string;
  html: string;
  text?: string;
};

export interface EmailProvider {
  send(message: EmailMessage): Promise<{ messageId: string }>;
  ensureContact?(email: string, name?: string): Promise<{ contactId: string }>;
}
