
/**
 * Envoi d'e-mail via Resend (best-effort — n'échoue jamais le flux métier).
 */
export async function sendMail(params: { to: string; subject: string; html: string }): Promise<boolean> {
  try {
    const { Resend } = require("resend") as { Resend: new (key: string) => { emails: { send: (p: unknown) => Promise<unknown> } } };
    const resend = new Resend(process.env.RESEND_API_KEY!);
    await resend.emails.send({
      from: process.env.RESEND_FROM || "noreply@yehiortech.com",
      to: params.to,
      subject: params.subject,
      html: params.html,
    });
    return true;
  } catch (err) {
    console.error("[mail] envoi échoué:", err instanceof Error ? err.message : err);
    return false;
  }
}
