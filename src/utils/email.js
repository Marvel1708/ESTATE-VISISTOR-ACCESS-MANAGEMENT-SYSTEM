import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'https://gmail.com',
  port: Number(process.env.EMAIL_PORT) || 587,
  secure: Number(process.env.EMAIL_PORT) === 465,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 10000,
});

export const sendResetPasswordEmail = async (toEmail, resetToken, otpCode) => {
  try {
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      console.warn('Email credentials missing; skipping SMTP delivery.');
      return false;
    }

    const baseUrl = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    const resetLink = `${baseUrl}/new-password.html?token=${resetToken}`;

    await transporter.sendMail({
      from: `"EstateGate Security" <${process.env.EMAIL_USER}>`,
      to: toEmail,
      subject: 'Reset Your EstateGate Password',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 10px;">
          <h2 style="color: #4f46e5;">Password Reset Request</h2>
          <p>Use the button below to reset your password on the web app (expires in 10 minutes):</p>
          <a href="${resetLink}" style="display: inline-block; padding: 12px 20px; background: #4f46e5; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: bold;">Reset Password</a>
          <p style="margin-top: 20px;">Or enter this 6-digit code in the mobile app:</p>
          <div style="font-size: 24px; font-weight: bold; letter-spacing: 6px; color: #111827; background: #f3f4f6; padding: 12px; text-align: center; border-radius: 6px;">${otpCode}</div>
          <p style="color: #6b7280; font-size: 12px; margin-top: 20px;">If you did not request this, you can safely ignore this email.</p>
        </div>
      `,
    });

    return true;
  } catch (error) {
    console.error('SMTP email delivery skipped/timed out:', error.message);
    return false;
  }
};


