import { logger } from "@/middlewares/pino-logger";
import { emailService } from "@/services/email.service";

import type { IPreMarketRequest } from "./pre-market.model.js";

export interface SharedNotificationDependencies {
  getRecipients: (agentId: string, requestId: string) => Promise<Array<{ userId: string; name: string; email: string }>>;
  findRenter: (userId: string) => Promise<{ fullName?: string } | null>;
  currency: (value: number | undefined) => string;
  date: (value: Date | string | undefined) => string;
  locations: (value: IPreMarketRequest["locations"]) => string;
  features: (request: IPreMarketRequest) => string;
  easternTime: (value: Date) => string;
}

/** Prepare every recipient independently; acceptance is never inferred from success alone. */
export async function dispatchSharedRequestNotification(
  request: IPreMarketRequest, 
  registeredAgentId: string, 
  dependencies: SharedNotificationDependencies,
): Promise<"dispatch_returned_success" | "unconfirmed" | "suppressed" | "no_recipients"> {
  const recipients
    = await dependencies.getRecipients(
      registeredAgentId,
      request._id?.toString() || "",
    );

  if (recipients.length === 0) {
    logger.info(
      { requestId: request._id?.toString() },
      "No non-registered agents eligible for shared request notification",
    );
    return "no_recipients";
  }

  const renter = request.renterId
    ? await dependencies.findRenter(
        request.renterId.toString(),
      )
    : null;
  const requestId = request.requestId || request._id?.toString() || "N/A";
  const renterFirstName
    = renter?.fullName?.trim().split(/\s+/)[0] || "Renter";
  const minPrice = dependencies.currency(request.priceRange?.min);
  const maxPrice = dependencies.currency(request.priceRange?.max);
  const bedrooms
    = Array.isArray(request.bedrooms) && request.bedrooms.length > 0
      ? request.bedrooms.join(", ")
      : "Any";
  const bathrooms
    = Array.isArray(request.bathrooms) && request.bathrooms.length > 0
      ? request.bathrooms.join(", ")
      : "Any";
  const earliestDate = dependencies.date(
    request.movingDateRange?.earliest,
  );
  const latestDate = dependencies.date(request.movingDateRange?.latest);
  const location = dependencies.locations(request.locations);
  const marketScope = request.scope || "Upcoming";
  const features = dependencies.features(request);
  const preferencesByOrder
    = Array.isArray(request.preferences) && request.preferences.length > 0
      ? request.preferences.map(value => String(value)).join(", ")
      : "Not specified";
  const submittedAt = dependencies.easternTime(
    request.createdAt ? new Date(request.createdAt) : new Date(),
  );

  const sendResults = await Promise.allSettled(
    recipients.map(recipient =>
      emailService.sendNonRegisteredAgentSharedRequestNotification({
        to: recipient.email,
        agentName: recipient.name,
        renterFirstName,
        requestId,
        marketScope,
        minPrice,
        maxPrice,
        earliestDate,
        latestDate,
        bedrooms,
        bathrooms,
        location,
        features,
        preferencesByOrder,
        submittedAt,
      }),
    ),
  );

  let sentCount = 0;
  let failedCount = 0;
  let suppressedCount = 0;

  sendResults.forEach((result) => {
    if (result.status === "rejected") {
      failedCount += 1;
      logger.warn(
        {
          requestId,
        },
        "Failed to send shared request notification to non-registered agent",
      );
      return;
    }

    if (result.value.deliveryOutcome === "suppressed" || result.value.skipped || result.value.messageId?.startsWith("sandbox-")) {
      suppressedCount += 1;
    }
    else if (result.value.success && result.value.deliveryOutcome === "accepted") {
      sentCount += 1;
    }
    else {
      failedCount += 1;
      logger.warn(
        {
          requestId,
        },
        "Shared request notification returned unsuccessful result",
      );
    }
  });

  logger.info(
    { requestId, sentCount, failedCount, recipientCount: recipients.length },
    "Shared request notification dispatch completed",
  );
  return failedCount ? "unconfirmed" : suppressedCount ? "suppressed" : "dispatch_returned_success";
}
