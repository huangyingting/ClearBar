import { z } from 'zod';

export type AccountMailSender =
  | { readonly provider: 'sendmail'; readonly url: string; readonly token: string }
  | { readonly provider: 'resend'; readonly apiKey: string; readonly from: string };

/**
 * The enabled account-mail transport. On the webstack VM this is the
 * vibewatch/sendmail send API (SENDMAIL_URL + SENDMAIL_TOKEN), which queues
 * each message and sends it as "ClearBar <noreply@genisisiq.com>" from the
 * VM's SPF-authorized address; otherwise Resend.
 */
export function loadAccountMailSender(env: Readonly<Record<string, string | undefined>> = process.env): AccountMailSender | null {
  const enabled = env.ACCOUNT_MAIL_WORKFLOW_ENABLED;
  if (enabled === undefined || enabled === 'false') return null;
  if (enabled !== 'true') throw new Error('ACCOUNT_MAIL_WORKFLOW_ENABLED must be true or false.');
  const sendmailUrl = env.SENDMAIL_URL?.trim();
  const sendmailToken = env.SENDMAIL_TOKEN?.trim();
  if (sendmailUrl || sendmailToken) {
    if (!sendmailUrl || !sendmailToken || !/^[A-Za-z0-9]{32,128}$/.test(sendmailToken)) {
      throw new Error('SENDMAIL_URL and SENDMAIL_TOKEN must be configured together.');
    }
    let parsed: URL;
    try {
      parsed = new URL(sendmailUrl);
    } catch {
      throw new Error('SENDMAIL_URL must be an http(s) origin such as http://172.30.0.1:10025.');
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error('SENDMAIL_URL must be an http(s) origin such as http://172.30.0.1:10025.');
    }
    return Object.freeze({ provider: 'sendmail' as const, url: sendmailUrl, token: sendmailToken });
  }
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey || !/^[^\s\x00-\x1f\x7f]{8,4096}$/.test(apiKey)) {
    throw new Error('SENDMAIL_URL and SENDMAIL_TOKEN, or RESEND_API_KEY, are required for enabled account email delivery.');
  }
  const from = env.ACCOUNT_MAIL_FROM?.trim();
  const address = from?.match(/^(?:[^<>\r\n]+<([^<>\r\n]+)>|([^<>\r\n]+))$/);
  if (!from || from.length > 320 || !z.email().safeParse(address?.[1] ?? address?.[2]).success) {
    throw new Error('ACCOUNT_MAIL_FROM must contain a verified sender email address.');
  }
  return Object.freeze({ provider: 'resend' as const, apiKey, from });
}
