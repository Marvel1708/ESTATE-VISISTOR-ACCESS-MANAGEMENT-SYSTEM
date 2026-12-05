import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: process.env.EMAIL_PORT,
  secure: process.env.EMAIL_PORT === '465',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

export const sendResetPasswordEmail = async (email, token, otpCode) => {
  const resetURL = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password/${token}`;

  const message = {
    from: process.env.EMAIL_USER,
    to: email,
    subject: 'Password Reset Request',
    text: otpCode
      ? `You requested a password reset. Your 6-digit verification code is ${otpCode}, or open this link (expires in 10 minutes): ${resetURL}`
      : `You requested a password reset. Open this link (expires in 10 minutes): ${resetURL}`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: auto; padding: 20px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="color: #111827;">Password Reset Request</h2>
        <p>You requested a password reset for your Estate Visitor Access account (expires in <strong>10 minutes</strong>).</p>
        ${otpCode ? `
        <p style="margin-bottom: 6px; font-weight: bold; color: #374151;">Mobile App 6-Digit Verification Code:</p>
        <div style="background: #f3f4f6; padding: 14px; text-align: center; font-size: 26px; font-weight: bold; letter-spacing: 6px; border-radius: 6px; margin-bottom: 20px; color: #111827;">
          ${otpCode}
        </div>
        ` : ''}
        <p style="margin-bottom: 12px; font-weight: bold; color: #374151;">Reset Link:</p>
        <p style="margin: 16px 0;">
          <a href="${resetURL}" style="background-color: #2563eb; color: #ffffff; padding: 12px 20px; text-decoration: none; border-radius: 6px; font-weight: bold;">Reset Password</a>
        </p>
        <p style="font-size: 13px; color: #4b5563;">Or copy this link:<br />
          <a href="${resetURL}">${resetURL}</a>
        </p>
        <p style="font-size: 12px; color: #6b7280;">If you did not request this, please ignore this email.</p>
      </div>
    `
  };

  await transporter.sendMail(message);
};