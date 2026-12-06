// file: src/services/email-notification.types.ts

export type IPreMarketAgentNotificationPayload = {
  to: string;
  agentName: string;
  agentType: "Grant Access" | "Normal";
  listingTitle: string;
  listingDescription: string;
  location: string;
  serviceType: string;
  listingUrl: string;
};

export type IPreMarketAdminNotificationPayload = {
  to: string;
  listingTitle: string;
  listingDescription: string;
  location: string;
  serviceType: string;
  renterName: string;
  renterEmail: string;
  renterPhone: string;
  listingUrl: string;
  preMarketRequestId: string;
  requestId: string;
};

export type IRenterRequestConfirmationPayload = {
  to: string;
  renterName: string;
  taggedAgentEmail: string;
  taggedAgentFullName: string;
  taggedAgentTitle: string;
  taggedAgentBrokerage: string;
};

export type IRenterRequestExpiredNotificationPayload = {
  to: string;
  renterName: string;
};

export type IRenterRequestUpdatedNotificationPayload = {
  to: string;
  agentName: string;
  requestId: string;
  renterName: string;
  updatedFields: string[];
  updatedFieldValues: string[];
  updatedAt: string;
  cc?: string[];
};

/**
 * Email template #4B payload — sent to the renter (to) with the registered
 * agent and matched agents on CC when an admin updates a pre-market request.
 */
export type IRenterRequestUpdatedByAdminNotificationPayload = {
  to: string;
  renterFirstName: string;
  renterFullName: string;
  requestId: string;
  updatedFields: string[];
  updatedFieldValues: string[];
  updatedAt: string;
  cc?: string[];
};

export type INonRegisteredAgentSharedRequestNotificationPayload = {
  to: string;
  agentName: string;
  renterFirstName: string;
  requestId: string;
  marketScope: string;
  minPrice: string;
  maxPrice: string;
  earliestDate: string;
  latestDate: string;
  bedrooms: string;
  bathrooms: string;
  location: string;
  features: string;
  preferencesByOrder: string;
  submittedAt: string;
};

export type INonRegisteredAgentRequestSubmissionNotificationPayload
  = INonRegisteredAgentSharedRequestNotificationPayload;

export type IAgentRequestConfirmationPayload = {
  to: string;
  agentName: string;
  renterName: string;
  renterEmail: string;
  renterPhoneNumber: string;
  requestId: string;
  marketScope: string;
  minPrice: string;
  maxPrice: string;
  earliestDate: string;
  latestDate: string;
  bedrooms: string;
  bathrooms: string;
  location: string;
  features: string;
  preferencesByOrder: string;
  submittedAt: string;
  purchaseTimeline?: string;
  cc?: string[];
};

export type IMatchCompatibilitySummary = {
  compatibilityMisses: string[];
  preferenceMatches: string[];
  preferenceDetails?: string[];
  rent?: number;
  movingDateEarliest?: Date | string;
  movingDateLatest?: Date | string;
};

export type IRenterOpportunityFoundRegisteredAgentPayload = {
  to: string;
  renterName: string;
  registeredAgentFullName: string;
  registeredAgentTitle: string;
  registeredAgentBrokerage: string;
  registeredAgentEmail: string;
  registeredAgentPhone: string;
  requestScope?: "Upcoming" | "All Market" | "Upcoming (M)";
  opportunityDetails?: string;
  additionalOpportunity?: boolean;
  matchSummary?: IMatchCompatibilitySummary;
  brokerFee?: string;
};

export type IRenterOpportunityFoundOtherAgentPayload = {
  to: string;
  renterName: string;
  cc?: string[];
  replyTo?: string;
  requestScope?: "Upcoming" | "All Market" | "Upcoming (M)";
  matchedAgentFullName?: string;
  matchedAgentTitle?: string;
  matchedAgentBrokerageName?: string;
  matchedAgentEmail?: string;
  matchedAgentPhone?: string;
  matchedAgentDisclosureLink?: string | null;
  opportunityDetails?: string;
  additionalOpportunity?: boolean;
  matchSummary?: IMatchCompatibilitySummary;
  brokerFee?: string;
};

export type IMatchReferralAcknowledgmentToMatchingAgentPayload = {
  to: string;
  matchedAgentName: string;
  renterFullName: string;
  registeredAgentFullName: string;
  registeredAgentTitle: string;
  registeredAgentBrokerage: string;
  requestRepresentedByTuvalMor?: boolean;
  matchedAgentIsTuvalMor?: boolean;
  referralScope?: string;
  referralRegisteredAgentName?: string;
  referralMatchedAgentName?: string;
  referralRegisteredAgentIsTuval?: boolean;
  referralIsOwnRenter?: boolean;
  cc?: string[];
};

export type IOwnerRepresentationMatchReferralAcknowledgmentPayload = {
  to: string;
  registeredAgentFirstName: string;
  renterFullName: string;
  requestId: string;
  registeredAgentFullName: string;
  registeredAgentTitle: string;
  registeredAgentBrokerage: string;
  matchedAgentFullName: string;
  matchedAgentTitle: string;
  matchedAgentBrokerage: string;
  matchedAgentEmail: string;
  matchedAgentPhoneNumber: string;
  opportunityDetails?: string;
  additionalOpportunity?: boolean;
  requestRepresentedByTuvalMor?: boolean;
  referralScope?: string;
  referralRegisteredAgentName?: string;
  referralRegisteredAgentIsTuval?: boolean;
  referralIsOwnRenter?: boolean;
  matchSummary?: IMatchCompatibilitySummary;
  cc?: string[];
};

export type IRenterRequestClosedAgentAlertPayload = {
  to: string;
  agentName: string;
  renterFullName: string;
  renterEmail: string;
  renterPhoneNumber: string;
  requestId: string;
  reason: string;
  closedAt: string;
  marketScope: string;
  minPrice: string;
  maxPrice: string;
  earliestDate: string;
  latestDate: string;
  bedrooms: string;
  bathrooms: string;
  location: string;
  features: string;
  preferencesByOrder: string;
  submittedAt: string;
  cc?: string[];
};

export type IRenterRequestClosedRenterNotificationPayload = {
  to: string;
  renterFirstName: string;
  requestId: string;
  reason: string;
  closedAt: string;
};

export type IRenterArchiveNotificationPayload = {
  to: string;
  renterName: string;
  subject: string;
  headerTitle?: string;
  bodyHtml: string;
  cc?: string[];
  replyTo?: string;
  templateType: string;
};

export type IRenterSearchReactivatedAgentNotificationPayload = {
  to: string;
  agentName: string;
  clientFullName: string;
  requestId: string;
  requestLink: string;
};

export type IActiveSearchConfirmationReminderPayload = {
  to: string;
  renterName: string;
  subject: string;
  headerTitle?: string;
  bodyHtml: string;
  cc?: string[];
  replyTo?: string;
  templateType: string;
};

export type IUpcomingRequestSearchExpansionReminderPayload = {
  to: string;
  renterName: string;
  subject: string;
  headerTitle?: string;
  bodyHtml: string;
  replyTo?: string;
  templateType: string;
};

export type ISystemArchivedSearchInactiveAgentNotificationPayload = {
  to: string;
  agentName: string;
  renterName: string;
  requestId: string;
};

export type IRenterUnarchiveNotificationPayload = {
  to: string;
  renterName: string;
  subject: string;
  headerTitle?: string;
  bodyHtml: string;
  cc?: string[];
  replyTo?: string;
  templateType: string;
};

export type IAdminContactRequestPayload = {
  to: string;
  senderEmail: string;
  subject: string;
  message: string;
  receivedAt: string;
  ipAddress?: string;
  userAgent?: string;
};

export type IAgentRegistrationVerifiedAdminPayload = {
  to: string;
  agentFirstName: string;
  agentLastName: string;
  agentTitle: string;
  agentBrokerage: string;
  agentEmail: string;
  agentPhoneNumber: string;
  registrationDate: string;
  agentRegistrationLink: string;
};

export type IRenterRegistrationVerifiedAdminPayload = {
  secondaryEventId?: string;
  to: string;
  renterName: string;
  renterPhone: string;
  renterEmail: string;
  registrationDate: string;
  registeredAgentName: string;
  registeredAgentBrokerage: string;
  registeredAgentEmail?: string;
  purchaseTimeline?: string;
};

export type IRenterRegisteredAgentInactivePayload = {
  to: string;
  renterName: string;
  defaultAgentReferralLoginLink?: string;
  notificationReason?: "inactive" | "deleted";
};

export type IPreMarketAgentNotification = {
  notificationId: string;
  agentId: string;
  preMarketRequestId: string;
  type: "NEW_LISTING" | "ACCESS_GRANTED" | "ACCESS_DENIED" | "PAYMENT_REQUIRED";
  title: string;
  message: string;
  listingTitle?: string;
  location?: string;
  serviceType?: string;
  read: boolean;
  createdAt: Date;
  expiresAt?: Date;
  actionUrl?: string;
};

export type IPreMarketAdminNotification = {
  notificationId: string;
  preMarketRequestId: string;
  type: "NEW_LISTING" | "NEW_ACCESS_REQUEST" | "PAYMENT_RECEIVED";
  title: string;
  message: string;
  renterName?: string;
  renterEmail?: string;
  renterPhone?: string;
  listingTitle?: string;
  location?: string;
  read: boolean;
  createdAt: Date;
  expiresAt?: Date;
  actionUrl?: string;
};

export type INotificationEmailResult = {
  success: boolean;
  messageId?: string;
  error?: string;
  timestamp: Date;
  attempt: number;
  maxAttempts: number;
};

// ============================================
// EMAIL TEMPLATE #32 — Agent Unmatched from Renter Request
// ============================================

export type IAgentUnmatchedFromRenterRequestPayload = {
  to: string;
  unmatchedAgentFirstName: string;
  unmatchedAgentFullName: string;
  registeredAgentFullName: string;
  registeredAgentEmail: string;
  renterFullName: string;
  renterFirstName: string;
  renterLastInitial: string;
  personalMessage?: string;
};

// ============================================
// EMAIL TEMPLATE #33 — Request Update (Sent to the matched agent)
// ============================================

export type IRequestUpdateToMatchedAgentPayload = {
  to: string;
  renterFirstName: string;
  renterFullName: string;
  renterLastInitial: string;
  registeredAgentFullName: string;
  registeredAgentEmail: string;
  matchedAgentFullName: string;
  matchedAgentFirstName: string;
  personalMessage?: string;
};
