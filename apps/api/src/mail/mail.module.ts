import { Global, Injectable, Logger, Module } from "@nestjs/common";
import nodemailer, { Transporter } from "nodemailer";
import { AppConfig } from "../config/app-config";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

@Injectable()
export class MailService {
  private readonly log = new Logger("Mail");
  private readonly transport?: Transporter;

  constructor(private readonly cfg: AppConfig) {
    if (cfg.env.MAIL_DRIVER === "smtp") {
      this.transport = nodemailer.createTransport({
        host: cfg.env.SMTP_HOST,
        port: cfg.env.SMTP_PORT,
        secure: cfg.env.SMTP_PORT === 465,
        auth: cfg.env.SMTP_USER ? { user: cfg.env.SMTP_USER, pass: cfg.env.SMTP_PASSWORD } : undefined,
      });
    }
  }

  /** Never throws: a mail outage must not fail checkout / password reset requests. */
  async send(msg: MailMessage): Promise<void> {
    try {
      if (!this.transport) {
        // log driver (dev): body is only logged outside production to avoid leaking tokens
        this.log.log(`[mail:log] to=${msg.to} subject="${msg.subject}"${this.cfg.isProd ? "" : `\n${msg.text}`}`);
        return;
      }
      await this.transport.sendMail({ from: this.cfg.env.MAIL_FROM, ...msg });
    } catch (e) {
      this.log.error(`Failed to send mail to ${msg.to}: ${(e as Error).message}`);
    }
  }

  sendPasswordReset(to: string, token: string) {
    const link = `${this.cfg.env.NEXT_PUBLIC_STOREFRONT_URL}/reset-password?token=${encodeURIComponent(token)}`;
    return this.send({
      to,
      subject: "Reset your Jack's password",
      text: `Use this link to reset your password (valid for 1 hour):\n${link}\n\nIf you didn't request it, ignore this email.`,
    });
  }

  sendOrderPlaced(to: string, orderNumber: string, total: string) {
    return this.send({
      to,
      subject: `Jack's order ${orderNumber} received`,
      text: `Thank you for shopping at Jack's of Timor-Leste.\nOrder: ${orderNumber}\nTotal: USD ${total}\n\nWe'll email you when your payment is confirmed.`,
    });
  }

  sendPaymentConfirmed(to: string, orderNumber: string) {
    return this.send({
      to,
      subject: `Payment confirmed for ${orderNumber}`,
      text: `We've confirmed your payment for order ${orderNumber}. We're getting it ready.`,
    });
  }

  sendPaymentRejected(to: string, orderNumber: string, note?: string | null) {
    return this.send({
      to,
      subject: `Action needed: payment for ${orderNumber}`,
      text: `We couldn't verify your payment slip for order ${orderNumber}.${note ? `\nReason: ${note}` : ""}\nPlease upload a clearer slip from your order page.`,
    });
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
