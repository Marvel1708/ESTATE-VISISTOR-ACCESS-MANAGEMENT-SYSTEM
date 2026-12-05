import nodemailer from 'nodemailer';

export const sendResetPasswordEmail = async (toEmail, resetToken, otpCode) => {
  const baseUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
  const resetLink = `${baseUrl}/new-password.html?token=${resetToken}`;
  const senderEmail = process.env.EMAIL_USER;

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

  // 1. Primary: Brevo HTTPS API (works on Render free tier over port 443)
  if (process.env.BREVO_API_KEY && senderEmail) {
    try {
      const response = await fetch('https://brevo.com', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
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

      if (response.ok) return true;
      const errData = await response.json();
      console.error('Brevo API error:', errData);
    } catch (err) {
      console.error('Brevo HTTP delivery failed:', err.message);
    }
  }

  // 2. Fallback: Gmail SMTP (for local development)
  try {
    if (!senderEmail || !process.env.EMAIL_PASS) return false;
    const transporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST || 'https://gmail.com',
      port: Number(process.env.EMAIL_PORT) || 587,
      secure: Number(process.env.EMAIL_PORT) === 465,
      auth: { user: senderEmail, pass: process.env.EMAIL_PASS },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    await transporter.sendMail({
      from: `"EstateGate Security" <${senderEmail}>`,
      to: toEmail,
      subject: 'Reset Your EstateGate Password',
      html: htmlContent,
    });
    return true;
  } catch (error) {
    console.error('SMTP email delivery failed:', error.message);
    return false;
  }
};



