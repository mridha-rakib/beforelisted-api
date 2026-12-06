// file: src/services/email.transporter.ts

import type { AxiosInstance } from "axios";

import axios from "axios";

import { logger } from "@/middlewares/pino-logger";

import type {
  IEmailConfig,
  IEmailOptions,
  IEmailResponse,
  IEmailTransporter,
  IPostmarkConfig,
} from "./email.types.js";

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&#?\w+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class PostmarkEmailTransporter implements IEmailTransporter {
  private client: AxiosInstance;
  private config: IEmailConfig;
  private postmarkConfig: IPostmarkConfig;
  private isConnected: boolean = false;
  private maxRetries: number;
  private retryDelayMs: number;

  constructor(config: IEmailConfig) {
    this.config = config;
    this.postmarkConfig = config.postmark;
    this.maxRetries = config.maxRetries || 100;
    this.retryDelayMs = config.retryDelayMs || 1000;

    this.client = axios.create({
      baseURL: this.postmarkConfig.serverUrl,
      headers: {
        "X-Postmark-Server-Token": this.postmarkConfig.apiToken,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      timeout: this.postmarkConfig.timeout,
    });

    logger.info(
      {
        service: "Postmark",
        messageStream: this.postmarkConfig.messageStream,
        sandboxMode: this.postmarkConfig.sandboxMode,
        rawSandboxEnv: process.env.POSTMARK_SANDBOX_MODE,
        rawNodeEnv: process.env.NODE_ENV,
      },
      "📧 Postmark Email Transporter initialized",
    );
  }

  async verify(): Promise<boolean> {
    try {
      const response = await this.client.get("/server", {
        validateStatus: () => true,
      });
      if (response.status === 200) {
        this.isConnected = true;
        logger.info(
          {
            serverName: response.data.Name || "Unknown",
            deliveryType: response.data.DeliveryType,
          },
          "✅ Postmark connection verified successfully",
        );
        return true;
      }
      else {
        throw new Error(
          `Postmark API error: ${response.status} - ${response.data?.Message || "Unknown error"}`,
        );
      }
    }
    catch (error) {
      this.isConnected = false;
      const errorMessage
        = error instanceof Error ? error.message : String(error);
      logger.error(
        {
          error: errorMessage,
          service: "Postmark",
        },
        "❌ Postmark connection verification failed",
      );
      throw error;
    }
  }

  /**
   * Send email with retry logic
   * @param options - Email options
   * @returns Promise<IEmailResponse> - Send result
   */
  async send(options: IEmailOptions, beforeAttempt?: () => Promise<boolean>): Promise<IEmailResponse> {
    if (beforeAttempt && !(await beforeAttempt()))
      return { messageId: "", response: "Suppressed", timestamp: new Date(), retries: 0, suppressed: true };
    if (options.deliveryPolicy === "crm-single-attempt" || options.deliveryPolicy === "otp-single-attempt" || options.deliveryPolicy === "secondary-copy-single-attempt")
      return this.sendCrmOnce(options);
    const sensitive = options.deliveryPolicy === "secondary-copy" || options.deliveryPolicy === "sensitive-email";
    // Hard-suppress when sandbox mode is on. Postmark's sandbox mode accepts
    // the call but does not deliver; the user wants zero Postmark API
    // traffic at all when this flag is set. Returning a synthetic success
    // keeps all callers (50+ email methods) working without per-method
    // short-circuits.
    if (this.postmarkConfig.sandboxMode) {
      if (beforeAttempt && !(await beforeAttempt()))
        return { messageId: "", response: "Suppressed", timestamp: new Date(), retries: 0, suppressed: true };
      const recipientEmails = this.getRecipientEmails(options.to);
      const sandboxMessageId = `sandbox-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 10)}`;
      logger.info(
        {
          sandboxMessageId,
          ...(options.deliveryPolicy === "secondary-copy"
            ? {}
            : {
                to: recipientEmails,
                cc: this.getRecipientEmails(options.cc),
                bcc: this.getRecipientEmails(options.bcc),
                subject: options.subject,
              }),
          messageStream: this.postmarkConfig.messageStream,
        },
        "📧 Email suppressed (POSTMARK_SANDBOX_MODE=true); no Postmark API call made",
      );

      return {
        messageId: sandboxMessageId,
        response: "Email suppressed: POSTMARK_SANDBOX_MODE is enabled",
        deliveryOutcome: "suppressed",
        accepted: recipientEmails,
        timestamp: new Date(),
        retries: 0,
        error: null,
      };
    }

    let lastError: Error | null = null;
    let attempt = 0;

    while (attempt < this.maxRetries) {
      // This guard runs outside the retry catch: failure to establish eligibility
      // must not turn into a provider submission or a blind retry.
      if (beforeAttempt && !(await beforeAttempt()))
        return { messageId: "", response: "Suppressed", timestamp: new Date(), retries: attempt, suppressed: true };
      try {
        // Prepare Postmark request payload
        const payload = this.preparePostmarkPayload(options);

        logger.debug(
          {
            ...(sensitive ? {} : { to: this.getRecipientEmails(options.to), subject: options.subject }),
            attempt: attempt + 1,
            maxAttempts: this.maxRetries,
            messageStream: this.postmarkConfig.messageStream,
          },
          "Sending email via Postmark",
        );

        // Send email via Postmark API
        const response = await this.client.post("/email", payload, {
          validateStatus: () => true, // Don't throw on any status
        });

        // Handle successful response
        if (response.status === 200) {
          const messageId = response.data?.MessageID;
          if (response.data?.ErrorCode !== 0 || typeof messageId !== "string" || !messageId.trim())
            return { messageId: "", response: "Unconfirmed provider response", deliveryOutcome: "uncertain", timestamp: new Date(), retries: attempt };
          logger.info(
            {
              messageId,
              ...(sensitive ? {} : { to: this.getRecipientEmails(options.to), subject: options.subject }),
              attempt: attempt + 1,
            },
            "✅ Email sent successfully via Postmark",
          );

          return {
            messageId: String(messageId),
            response: "Provider submission accepted",
            deliveryOutcome: typeof messageId === "string" && messageId.trim() ? "accepted" : "uncertain",
            accepted: this.getRecipientEmails(options.to),
            timestamp: new Date(),
            retries: attempt,
            error: null,
          };
        }

        // Every non-200 response must consume an attempt, including redirects
        // or unexpected 2xx responses. Otherwise the loop never advances.
        const errorData = response.data;
        throw new Error(
          `Postmark API error (${response.status}): ${errorData?.Message || errorData?.message || "Unknown error"}`,
        );
      }
      catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        attempt++;

        logger.warn(
          {
            error: sensitive ? "Email delivery failed" : lastError.message,
            attempt,
            maxAttempts: this.maxRetries,
            willRetry: attempt < this.maxRetries,
          },
          "Email send attempt failed",
        );

        // If retries remaining, wait before next attempt
        if (attempt < this.maxRetries) {
          await this.sleep(this.retryDelayMs);
        }
      }
    }

    // All retries exhausted
    logger.error(
      {
        error: sensitive ? "Email delivery failed" : lastError?.message,
        attempts: attempt,
        ...(sensitive ? {} : { to: this.getRecipientEmails(options.to) }),
      },
      "❌ Email send failed after all retries",
    );

    return {
      messageId: "",
      response: "Email send failed after all retries",
      deliveryOutcome: "uncertain",
      timestamp: new Date(),
      retries: attempt,
      error: sensitive && lastError ? new Error("Email delivery failed") : lastError,
    };
  }

  private async sendCrmOnce(options: IEmailOptions): Promise<IEmailResponse> {
    const timestamp = new Date();
    if (this.postmarkConfig.sandboxMode)
      return { messageId: "", response: "suppressed", deliveryOutcome: "suppressed", timestamp, retries: 0 };
    try {
      const response = await this.client.post("/email", this.preparePostmarkPayload(options), { validateStatus: () => true });
      if (response.status === 200 && response.data?.ErrorCode === 0 && typeof response.data?.MessageID === "string" && response.data.MessageID.trim())
        return { messageId: response.data.MessageID, response: "accepted", deliveryOutcome: "accepted", timestamp, retries: 0 };
      const outcome = response.status === 422 ? "failed" : "uncertain";
      return { messageId: "", response: outcome, deliveryOutcome: outcome, timestamp, retries: 0 };
    }
    catch {
      return { messageId: "", response: "uncertain", deliveryOutcome: "uncertain", timestamp, retries: 0 };
    }
  }

  async close(): Promise<void> {
    this.isConnected = false;
    logger.info("Postmark transporter closed");
  }

  /**
   * Get connection status
   * @returns boolean - Connection status
   */
  isConnectionActive(): boolean {
    return this.isConnected;
  }

  private preparePostmarkPayload(options: IEmailOptions): Record<string, any> {
    const from = options.from || this.config.from;

    return {
      From: `${from.name} <${from.email}>`,
      To: this.formatRecipients(options.to),
      Cc: options.cc ? this.formatRecipients(options.cc) : undefined,
      Bcc: options.bcc ? this.formatRecipients(options.bcc) : undefined,
      Subject: options.subject,
      ...(options.html ? { HtmlBody: options.html } : {}),
      TextBody: options.text || htmlToPlainText(options.html || ""),
      ReplyTo: options.replyTo || this.config.replyTo,
      MessageStream: this.postmarkConfig.messageStream,
      TrackOpens: true, // Enable open tracking
      TrackLinks: "HtmlAndText", // Track all links
      Tags: options.tags || [],
      Metadata: options.metadata || {},
      Headers: this.prepareHeaders(options.headers),
      Attachments: this.prepareAttachments(options.attachments),
      InReplyTo: options.inReplyTo,
      References: options.references?.join(" "),
    };
  }

  private formatRecipients(recipients: any): string {
    if (!recipients)
      return "";

    const recArray = Array.isArray(recipients) ? recipients : [recipients];
    return recArray
      .map((r) => {
        if (typeof r === "string")
          return r;
        return r.name ? `${r.name} <${r.email}>` : r.email;
      })
      .join(", ");
  }

  private getRecipientEmails(recipients: any): string[] {
    if (!recipients)
      return [];
    const recArray = Array.isArray(recipients) ? recipients : [recipients];
    return recArray.map(r => (typeof r === "string" ? r : r.email));
  }

  private prepareHeaders(headers?: Record<string, string>): any[] {
    if (!headers || Object.keys(headers).length === 0) {
      return [];
    }

    return Object.entries(headers).map(([name, value]) => ({
      Name: name,
      Value: value,
    }));
  }

  private prepareAttachments(attachments?: any[]): any[] {
    if (!attachments || attachments.length === 0) {
      return [];
    }

    return attachments.map(attachment => ({
      Name: attachment.filename,
      Content: Buffer.isBuffer(attachment.content)
        ? attachment.content.toString("base64")
        : Buffer.from(attachment.content).toString("base64"),
      ContentType: attachment.contentType || "application/octet-stream",
      ContentID: attachment.contentId,
    }));
  }

  /**
   * Sleep utility for retry delays
   * @param ms - Milliseconds to sleep
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export function createEmailTransporter(
  config: IEmailConfig,
): IEmailTransporter {
  return new PostmarkEmailTransporter(config);
}

let transporterInstance: IEmailTransporter | null = null;

export function getEmailTransporter(config: IEmailConfig): IEmailTransporter {
  if (!transporterInstance) {
    transporterInstance = createEmailTransporter(config);
  }

  return transporterInstance;
}

/**
 * Reset singleton (useful for testing)
 */
export function resetEmailTransporter(): void {
  if (transporterInstance) {
    transporterInstance.close().catch((err) => {
      logger.error(
        {
          error: err instanceof Error ? err.message : String(err),
        },
        "Error closing transporter on reset",
      );
    });
  }

  transporterInstance = null;
}
