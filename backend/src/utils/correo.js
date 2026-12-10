import nodemailer from 'nodemailer';

const TIEMPO_LIMITE_MS = 15000;

// El remitente debe ser una cuenta autorizada por el proveedor. En Gmail es la
// misma cuenta SMTP_USER; en Resend es un dominio verificado (o onboarding@resend.dev).
export function remitenteCorreo() {
  return process.env.CORREO_FROM
    || process.env.SMTP_FROM
    || process.env.SMTP_USER
    || 'Eléctricos MCA <onboarding@resend.dev>';
}

// Solo informa qué hay configurado, nunca los valores (usuario, clave, API key).
export function configuracionCorreo() {
  if (process.env.BREVO_API_KEY) {
    return {
      configurado: Boolean(process.env.BREVO_SENDER_EMAIL),
      proveedor: 'brevo',
    };
  }
  if (process.env.RESEND_API_KEY) return { configurado: true, proveedor: 'resend' };
  if (process.env.SMTP_HOST || process.env.SMTP_SERVICE) return { configurado: true, proveedor: 'smtp' };
  return { configurado: false, proveedor: 'ninguno' };
}

async function enviarConBrevo(destinatario, subject, text, html) {
  const respuesta = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: {
        name: process.env.BREVO_SENDER_NAME || 'Eléctricos MCA',
        email: process.env.BREVO_SENDER_EMAIL,
      },
      to: [{ email: destinatario }],
      subject,
      textContent: text,
      ...(html ? { htmlContent: html } : {}),
    }),
    signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
  });

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => '');
    throw new Error(`Brevo rechazó el envío (${respuesta.status}). ${detalle.slice(0, 200)}`.trim());
  }
}

async function enviarConResend(destinatario, subject, text, html) {
  const respuesta = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: remitenteCorreo(),
      to: [destinatario],
      subject,
      text,
      ...(html ? { html } : {}),
    }),
    signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
  });

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => '');
    throw new Error(`Resend rechazó el envío (${respuesta.status}). ${detalle.slice(0, 200)}`.trim());
  }
}

async function enviarConSmtp(destinatario, subject, text, html) {
  const transporte = nodemailer.createTransport({
    ...(process.env.SMTP_SERVICE
      ? { service: process.env.SMTP_SERVICE }
      : {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: String(process.env.SMTP_SECURE || 'false') === 'true',
      }),
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
    connectionTimeout: TIEMPO_LIMITE_MS,
    greetingTimeout: TIEMPO_LIMITE_MS,
    socketTimeout: TIEMPO_LIMITE_MS,
  });

  await transporte.sendMail({
    from: remitenteCorreo(),
    to: destinatario,
    subject,
    text,
    ...(html ? { html } : {}),
  });
}

// Lanza un error con mensaje entendible si el proveedor rechaza el envío.
export async function enviarCorreo({ destinatario, subject, text, html }) {
  if (!configuracionCorreo().configurado) {
    const error = new Error('El envío de correo no está configurado en el servidor.');
    error.status = 503;
    throw error;
  }

  if (process.env.BREVO_API_KEY) {
    await enviarConBrevo(destinatario, subject, text, html);
    return;
  }

  if (process.env.RESEND_API_KEY) {
    await enviarConResend(destinatario, subject, text, html);
    return;
  }

  await enviarConSmtp(destinatario, subject, text, html);
}
