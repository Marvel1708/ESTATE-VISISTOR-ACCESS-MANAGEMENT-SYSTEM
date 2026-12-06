import nodemailer from 'nodemailer';

export const sendResetPasswordEmail = async (toEmail, resetToken, otpCode) => {
  const baseUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const resetLink = `${baseUrl}/new-password.html?token=${resetToken}`;
  const senderEmail = process.env.EMAIL_USER?.trim();
  const brevoKey = process.env.BREVO_API_KEY?.trim();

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

  if (brevoKey && senderEmail) {
    try {
      const response = await fetch('https://brevo.com', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'EstateGate Security', email: senderEmail },
          to: [{ email: toEmail }],
          subject: 'Reset Your EstateGate Password',
          htmlContent,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        return { sent: true, provider: 'brevo', messageId: data.messageId };
      }
      console.error('Brevo API rejected email:', response.status, data);
      return { sent: false, provider: 'brevo', error: data.message || JSON.stringify(data) };
    } catch (err) {
      console.error('Brevo HTTP error:', err.message);
      return { sent: false, provider: 'brevo', error: err.message };
    }
  }

  return {
    sent: false,
    provider: 'none',
    error: `Missing env vars on server (BREVO_API_KEY=${Boolean(brevoKey)}, EMAIL_USER=${Boolean(senderEmail)})`,
  };
};




