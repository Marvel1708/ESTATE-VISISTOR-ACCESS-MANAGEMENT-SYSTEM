import https from 'https';

const postJsonIPv4 = (hostname, path, headers, payload) =>
  new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const req = https.request(
      {
        hostname,
        port: 443,
        path,
        method: 'POST',
        family: 4,
        timeout: 10000,
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let data = {};
          try {
            data = JSON.parse(raw);
          } catch {
            data = { raw };
          }
          resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, data });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request timed out after 10s'));
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });

export const sendResetPasswordEmail = async (toEmail, resetToken, otpCode) => {
  const baseUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const resetLink = `${baseUrl}/new-password.html?token=${resetToken}`;
  const senderEmail = process.env.EMAIL_USER?.trim();
  const mjKey = process.env.MAILJET_API_KEY?.trim();
  const mjSecret = process.env.MAILJET_SECRET_KEY?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();

  const htmlContent = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 10px;">
      <h2 style="color: #4f46e5;">Password Reset Request</h2>
      <p>Click the button below to reset your password on the web app (expires in 10 minutes):</p>
      <a href="${resetLink}" style="display: inline-block; padding: 12px 20px; background: #4f46e5; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: bold;">Reset Password</a>
      <p style="margin-top: 20px;">Or enter this 6-digit code in the mobile app:</p>
      <div style="font-size: 24px; font-weight: bold; letter-spacing: 6px; color: #111827; background: #f3f4f6; padding: 12px; text-align: center; border-radius: 6px;">${otpCode}</div>
      <p style="color: #6b7280; font-size: 12px; margin-top: 20px;">If you did not request this, you can safely ignore this email.</p>
    </div>
  `;

  // 1. Primary: Mailjet HTTP API (sends to ANY user's email without a custom domain)
  if (mjKey && mjSecret && senderEmail) {
    try {
      const auth = Buffer.from(`${mjKey}:${mjSecret}`).toString('base64');
      const res = await postJsonIPv4(
        'api.' + 'mailjet.com',
        '/v3.1/send',
        { Authorization: `Basic ${auth}` },
        {
          Messages: [
            {
              From: { Email: senderEmail, Name: 'EstateGate Security' },
              To: [{ Email: toEmail }],
              Subject: 'Reset Your EstateGate Password',
              HTMLPart: htmlContent,
            },
          ],
        }
      );

      if (res.ok) {
        const msgId = res.data?.Messages?.[0]?.To?.[0]?.MessageID;
        return { sent: true, provider: 'mailjet', id: msgId };
      }
      return { sent: false, provider: 'mailjet', error: JSON.stringify(res.data) };
    } catch (err) {
      return { sent: false, provider: 'mailjet', error: err.message };
    }
  }

  // 2. Fallback: Resend HTTP API
  if (resendKey) {
    try {
      const res = await postJsonIPv4(
        'api.' + 'resend.com',
        '/emails',
        { Authorization: `Bearer ${resendKey}` },
        {
          from: 'EstateGate Security <onboarding@resend.dev>',
          to: [toEmail],
          subject: 'Reset Your EstateGate Password',
          html: htmlContent,
        }
      );

      if (res.ok) {
        return { sent: true, provider: 'resend', id: res.data.id };
      }
      return { sent: false, provider: 'resend', error: res.data.message || JSON.stringify(res.data) };
    } catch (err) {
      return { sent: false, provider: 'resend', error: err.message };
    }
  }

  return { sent: false, provider: 'none', error: 'No email API keys configured.' };
};






