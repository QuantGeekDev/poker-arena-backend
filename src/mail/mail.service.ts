import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SendEmailOptions {
  to: string;
  subject: string;
  text?: string;
  html?: string;
}

export interface MailgunResponse {
  id: string;
  message: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly apiKey: string;
  private readonly domain: string;
  private readonly from: string;

  constructor(private configService: ConfigService) {
    this.apiKey = this.configService.getOrThrow<string>('mailgun.apiKey');
    this.domain = this.configService.getOrThrow<string>('mailgun.domain');
    this.from = this.configService.getOrThrow<string>('mailgun.from');
  }

  sendEmail(options: SendEmailOptions): MailgunResponse {
    this.logger.log(`[MOCK] Sending email to ${options.to}`);
    this.logger.log(`[MOCK] From: ${this.from}`);
    this.logger.log(`[MOCK] Subject: ${options.subject}`);
    this.logger.log(`[MOCK] Domain: ${this.domain}`);

    return {
      id: `mock-${Date.now()}@${this.domain}`,
      message: 'Queued. Thank you.',
    };
  }

  sendWelcomeEmail(email: string): MailgunResponse {
    return this.sendEmail({
      to: email,
      subject: 'Welcome to Poker Arena!',
      html: `
        <h1>Welcome to Poker Arena!</h1>
        <p>Thank you for registering. Your account has been created successfully.</p>
        <p>Get ready to play!</p>
      `,
    });
  }

  sendPasswordResetEmail(email: string, resetToken: string): MailgunResponse {
    return this.sendEmail({
      to: email,
      subject: 'Reset Your Password - Poker Arena',
      html: `
        <h1>Password Reset Request</h1>
        <p>You requested to reset your password.</p>
        <p>Use this token to reset your password: ${resetToken}</p>
        <p>If you didn't request this, please ignore this email.</p>
      `,
    });
  }
}
