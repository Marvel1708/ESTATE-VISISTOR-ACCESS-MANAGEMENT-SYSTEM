export const sendResetPasswordEmail = async (toEmail, resetToken, otpCode) => {
  const baseUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const resetLink = `${baseUrl}/new-password.html?token=${resetToken}`;
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resendEndpoint = ['https://', 'https://resend.com', '/emails'].join('');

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

  if (resendKey) {
    try {
      const response = await fetch(resendEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: 'EstateGate Security <onboarding@resend.dev>',
          to: [toEmail],
          subject: 'Reset Your EstateGate Password',
          html: htmlContent,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        return { sent: true, provider: 'resend', id: data.id };
      }
      console.error('Resend API error:', response.status, data);
      return { sent: false, provider: 'resend', error: data.message || JSON.stringify(data) };
    } catch (err) {
      return { sent: false, provider: 'resend', error: err.message };
    }
  }

  return { sent: false, provider: 'none', error: 'RESEND_API_KEY is not configured.' };
};




