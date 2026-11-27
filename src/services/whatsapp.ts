import { db } from '../db/index.js';
import { whatsappNotifications } from '../db/schema.js';

export type WhatsAppEventType =
  | 'payment_made'
  | 'sales_completed'
  | 'target_achieved'
  | 'incentive_calculated'
  | 'telecall_followup'
  | 'task_reassigned'
  | 'complaint_raised'
  | 'complaint_resolved'
  | 'manual_alert';

export type WhatsAppRecipientRole =
  | 'customer'
  | 'sales'
  | 'telecaller'
  | 'admin'
  | 'support';

export interface SendWhatsAppParams {
  eventType: WhatsAppEventType;
  recipientRole: WhatsAppRecipientRole;
  recipientName: string;
  recipientPhone: string;
  message: string;
  referenceCode?: string | null;
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (!digits) return '+910000000000';
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

/**
 * Dispatches a WhatsApp notification via Meta Cloud API / Webhook if configured,
 * or records a structured platform dispatch log when running in standard sandbox mode.
 */
export async function sendWhatsAppNotification(params: SendWhatsAppParams) {
  const normalizedPhone = normalizePhone(params.recipientPhone);
  const apiUrl = process.env.WHATSAPP_API_URL;
  const apiToken = process.env.WHATSAPP_API_TOKEN;

  let channel = 'sandbox_log';
  let status = 'sent';
  let providerResponse = 'Recorded in Ethertrix WhatsApp Notification Queue';

  if (apiUrl && apiToken) {
    channel = 'meta_cloud_api';
    try {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: normalizedPhone.replace('+', ''),
          type: 'text',
          text: { body: params.message },
        }),
      });
      const bodyText = await res.text();
      status = res.ok ? 'sent' : 'failed';
      providerResponse = bodyText.slice(0, 400);
    } catch (err) {
      status = 'failed';
      providerResponse = err instanceof Error ? err.message : 'Network error';
    }
  }

  try {
    const [inserted] = await db
      .insert(whatsappNotifications)
      .values({
        eventType: params.eventType,
        recipientRole: params.recipientRole,
        recipientName: params.recipientName,
        recipientPhone: normalizedPhone,
        message: params.message,
        channel,
        status,
        referenceCode: params.referenceCode ?? null,
        providerResponse,
      })
      .returning();
    return inserted;
  } catch (err) {
    console.error('WhatsApp notification log error:', err);
    return null;
  }
}
