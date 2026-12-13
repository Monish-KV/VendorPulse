import nodemailer from 'nodemailer';

export interface EmailConfigStatus {
  configured: boolean;
  host: string | null;
  port: number;
  userMasked: string | null;
  from: string | null;
  instructions: string;
}

export interface EmailSendResult {
  delivered: boolean;
  status: 'sent' | 'not_configured' | 'failed';
  message: string;
  messageId?: string;
}

function maskEmail(val: string): string {
  const [local, domain] = val.split('@');
  if (!domain) return val.slice(0, 2) + '***';
  return `${local.slice(0, 2)}***@${domain}`;
}

export function getEmailConfigStatus(): EmailConfigStatus {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || '587');
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.SMTP_FROM || user || 'VendorPulse <noreply@vendorpulse.local>').trim();

  const configured = Boolean(host && user && pass);
  return {
    configured,
    host: host || null,
    port: Number.isFinite(port) ? port : 587,
    userMasked: user ? maskEmail(user) : null,
    from: configured ? from : null,
    instructions:
      'Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM in your .env file or AI Studio Secrets panel, then restart the server.',
  };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmailHtml(params: {
  headline: string;
  eventLabel: string;
  bodyText: string;
  highlightBox?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): string {
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  const safeHeadline = escapeHtml(params.headline);
  const safeLabel = escapeHtml(params.eventLabel);
  const safeBody = escapeHtml(params.bodyText).replace(/\n/g, '<br/>');
  const safeHighlight = params.highlightBox ? escapeHtml(params.highlightBox) : '';
  const safeCtaLabel = params.ctaLabel ? escapeHtml(params.ctaLabel) : '';
  const safeCtaUrl = params.ctaUrl ? escapeHtml(params.ctaUrl) : appUrl;

  return `
  <!doctype html>
  <html>
    <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;">
      <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
        <tr>
          <td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
              <tr>
                <td style="background:#0f172a;padding:20px 28px;border-bottom:3px solid #0d9488;">
                  <span style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:-0.02em;">VendorPulse</span>
                  <span style="color:#94a3b8;font-size:12px;margin-left:10px;">Vendor Risk &amp; Operations</span>
                </td>
              </tr>
              <tr>
                <td style="padding:28px;">
                  <p style="margin:0 0 8px;font-size:12px;font-weight:600;color:#0d9488;">${safeLabel}</p>
                  <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a;">${safeHeadline}</h1>
                  <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">${safeBody}</p>
                  ${
                    safeHighlight
                      ? `<div style="margin:0 0 20px;padding:16px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;font-family:Consolas,monospace;font-size:20px;font-weight:700;letter-spacing:0.12em;text-align:center;color:#0f172a;">${safeHighlight}</div>`
                      : ''
                  }
                  ${
                    safeCtaLabel
                      ? `<a href="${safeCtaUrl}" style="display:inline-block;padding:10px 20px;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;border-radius:6px;">${safeCtaLabel}</a>`
                      : ''
                  }
                </td>
              </tr>
              <tr>
                <td style="padding:16px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
                  Automated notification from VendorPulse Intelligent Vendor Risk Management Platform.
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
  </html>`;
}

export async function sendVendorPulseEmail(params: {
  to: string;
  subject: string;
  eventLabel: string;
  headline: string;
  bodyText: string;
  highlightBox?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): Promise<EmailSendResult> {
  const status = getEmailConfigStatus();
  if (!status.configured) {
    return {
      delivered: false,
      status: 'not_configured',
      message: 'SMTP email service is not configured. In-app notification was saved.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(),
      port: Number(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER!.trim(),
        pass: process.env.SMTP_PASS!.trim(),
      },
    });

    const info = await transporter.sendMail({
      from: status.from || process.env.SMTP_USER!.trim(),
      to: params.to,
      subject: params.subject,
      text: `${params.headline}\n\n${params.bodyText}${params.highlightBox ? `\n\nCode: ${params.highlightBox}` : ''}`,
      html: buildEmailHtml(params),
    });

    return {
      delivered: true,
      status: 'sent',
      message: `Email delivered to ${params.to}`,
      messageId: info.messageId,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'SMTP delivery failed';
    console.error('[VendorPulse Email Error]', errorMessage);
    return {
      delivered: false,
      status: 'failed',
      message: `SMTP delivery failed: ${errorMessage}`,
    };
  }
}
