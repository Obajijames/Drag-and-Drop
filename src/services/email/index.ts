import 'server-only';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (transporter) return transporter;

  const host = process.env.SMTP_HOST;
  if (!host) {
    throw new Error(
      'SMTP_HOST is not set. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM to your environment to send emails.'
    );
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user ? { user, pass: process.env.SMTP_PASS || '' } : undefined,
  });

  return transporter;
}

const fromAddress = () =>
  process.env.SMTP_FROM ||
  `NotesToBook <${process.env.SMTP_USER || 'noreply@notestobook.app'}>`;

export async function sendVerificationEmail({
  to,
  code,
}: {
  to: string;
  code: string;
}) {
  const transport = getTransporter();

  await transport.sendMail({
    from: fromAddress(),
    to,
    subject: 'Verify your NotesToBook email',
    text: `Your NotesToBook verification code is ${code}. It expires in 15 minutes. If you did not create an account, you can ignore this email.`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
        <div style="display:inline-block;width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#2563eb,#4f46e5);color:#ffffff;font-weight:bold;font-size:20px;text-align:center;line-height:40px;">N</div>
        <h1 style="color:#0f172a;font-size:22px;margin:20px 0 8px;">Verify your email</h1>
        <p style="color:#475569;font-size:15px;line-height:1.5;margin:0 0 20px;">Use the code below to verify your NotesToBook account. This code expires in 15 minutes.</p>
        <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:20px;text-align:center;margin:0 0 20px;">
          <span style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#1d4ed8;">${code}</span>
        </div>
        <p style="color:#64748b;font-size:13px;line-height:1.5;margin:0;">If you did not create a NotesToBook account, you can safely ignore this email.</p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail({
  to,
  code,
}: {
  to: string;
  code: string;
}) {
  const transport = getTransporter();

  await transport.sendMail({
    from: fromAddress(),
    to,
    subject: 'Reset your NotesToBook password',
    text: `Your NotesToBook password reset code is ${code}. It expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
        <div style="display:inline-block;width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#2563eb,#4f46e5);color:#ffffff;font-weight:bold;font-size:20px;text-align:center;line-height:40px;">N</div>
        <h1 style="color:#0f172a;font-size:22px;margin:20px 0 8px;">Reset your password</h1>
        <p style="color:#475569;font-size:15px;line-height:1.5;margin:0 0 20px;">Use the code below to set a new password for your NotesToBook account. This code expires in 15 minutes.</p>
        <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:20px;text-align:center;margin:0 0 20px;">
          <span style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#1d4ed8;">${code}</span>
        </div>
        <p style="color:#64748b;font-size:13px;line-height:1.5;margin:0;">If you did not request a password reset, you can safely ignore this email.</p>
      </div>
    `,
  });
}

export async function sendWelcomeEmail({
  to,
  name,
}: {
  to: string;
  name: string;
}) {
  const transport = getTransporter();

  await transport.sendMail({
    from: fromAddress(),
    to,
    subject: "Welcome to NotesToBook – let's study together!",
    text: `Hi ${name},

Welcome to NotesToBook! Your account is ready to go — we're really glad you're here.

You're about to turn your messy handwritten notes into clean, structured digital books you can actually study from.

But studying is better with friends. Join our Discord community where students hang out, share tips, ask questions, and keep each other motivated through exams.

Join the community: https://chat.whatsapp.com/Lkho4WpdL7tE85tNeLwrzZ

See you in there!

The NotesToBook Team`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
        <div style="display:inline-block;width:40px;height:40px;border-radius:10px;background:linear-gradient(135deg,#2563eb,#4f46e5);color:#ffffff;font-weight:bold;font-size:20px;text-align:center;line-height:40px;">N</div>
        <h1 style="color:#0f172a;font-size:22px;margin:20px 0 8px;">Welcome to NotesToBook!</h1>
        <p style="color:#475569;font-size:15px;line-height:1.5;margin:0 0 16px;">Hi ${name}, your account is ready to go — we're really glad you're here.</p>
        <p style="color:#475569;font-size:15px;line-height:1.5;margin:0 0 16px;">You're about to turn your messy handwritten notes into clean, structured digital books you can actually study from.</p>
        <p style="color:#475569;font-size:15px;line-height:1.5;margin:0 0 20px;">But studying is better with friends. Join our Discord community where students hang out, share tips, ask questions, and keep each other motivated through exams.</p>
        <div style="text-align:center;margin:0 0 20px;">
          <a href="https://chat.whatsapp.com/Lkho4WpdL7tE85tNeLwrzZ" style="background:linear-gradient(135deg,#2563eb,#4f46e5);color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;display:inline-block;padding:14px 28px;border-radius:12px;">Join the community</a>
        </div>
        <p style="color:#64748b;font-size:13px;line-height:1.5;margin:0;">See you in there!<br/>The NotesToBook Team</p>
      </div>
    `,
  });
}
