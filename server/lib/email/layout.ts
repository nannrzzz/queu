export interface EmailCta {
  label: string;
  url: string;
}

export interface EmailLayoutOptions {
  heading: string;       // header title line
  bodyHtml: string;      // inner body HTML (composed by the template)
  cta?: EmailCta;        // optional gradient CTA button
  previewText?: string;  // optional hidden inbox preheader
}

export function renderEmailLayout({ heading, bodyHtml, cta, previewText }: EmailLayoutOptions): string {
  const preheader = previewText
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${previewText}</div>`
    : '';
  const ctaHtml = cta
    ? `<div style="text-align:center;margin-bottom:28px;">
            <a href="${cta.url}" style="display:inline-block;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:14px 32px;border-radius:8px;letter-spacing:0.1px;">${cta.label}</a>
          </div>`
    : '';
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  ${preheader}
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:40px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.1);">
        <tr>
          <td style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:32px 40px;text-align:center;">
            <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;background:rgba(255,255,255,0.2);border-radius:12px;margin-bottom:12px;">
              <span style="color:#ffffff;font-weight:800;font-size:22px;">Q</span>
            </div>
            <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.3px;">${heading}</h1>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 40px;">
            ${bodyHtml}
            ${ctaHtml}
            <p style="margin:0;font-size:13px;color:#9ca3af;text-align:center;">Sent via <a href="https://www.queu.app" style="color:#6366f1;text-decoration:none;">Queu</a> — AI-powered meeting prep &amp; debrief</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
