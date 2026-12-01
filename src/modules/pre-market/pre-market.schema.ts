// file: src/modules/pre-market/pre-market.schema.ts

import { z } from "zod";

import {
  bathroomSchema,
  bedroomSchema,
  movingDateRangeSchema,
  PREMARKET_CONFIG,
  priceRangeSchema,
} from "@/config/pre-market.config";
import {
  BROKER_FEE_REQUIRED_MESSAGE,
  isBrokerFeeMissing,
} from "@/utils/broker-fee.utils";
import {
  hasRiskyOpportunityDetailsWording,
  OPPORTUNITY_DETAILS_RISKY_WORDING_MESSAGE,
} from "@/utils/opportunity-details.utils";

const opportunityDetailsSchema = z
  .string()
  .trim()
  .max(350)
  .refine(
    value => !hasRiskyOpportunityDetailsWording(value),
    OPPORTUNITY_DETAILS_RISKY_WORDING_MESSAGE,
  );

const brokerFeeSchema = z.enum([
  "One Month Rent",
  "9% Annual Rent",
  "10% Annual Rent",
  "11% Annual Rent",
  "12% Annual Rent",
  "13% Annual Rent",
  "14% Annual Rent",
  "15% Annual Rent",
  "Talk to Renter First",
]);

function requireBrokerFee(
  body: { representation_type?: string; brokerFee?: string },
  context: z.RefinementCtx,
): void {
  if (isBrokerFeeMissing(body.brokerFee)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: BROKER_FEE_REQUIRED_MESSAGE,
      path: ["brokerFee"],
    });
  }
}

const buyerInterestSchema = z
  .object({
    buyerSpecialistNeeded: z.boolean(),
    purchaseTimeline: z.string().trim().max(100).optional(),
  })
  .superRefine((value, context) => {
    if (value.buyerSpecialistNeeded && !value.purchaseTimeline) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Purchase timeline is required when buyer interest is selected",
        path: ["purchaseTimeline"],
      });
    }
  });

export const createPreMarketRequestSchema = z.object({
  body: z
    .object({
      movingDateRange: movingDateRangeSchema,
      priceRange: priceRangeSchema,
      locations: z
        .array(
          z.object({
            borough: z.string(),
            neighborhoods: z
              .array(
                z
                  .string()
                  .min(1, "Neighborhood cannot be empty")
                  .max(100)
                  .trim(),
              )
              .min(1, "At least one neighborhood required"),
          }),
        )
        .min(1, "At least one location required"),
      bedrooms: z.array(bedroomSchema).optional(),
      bathrooms: z
        .array(bathroomSchema)
        .min(1, "At least one bathroom type required"),
      description: z
        .string()
        .max(PREMARKET_CONFIG.DESCRIPTION_MAX_LENGTH)
        .optional(),
      unitFeatures: z
        .object({
          laundryInUnit: z.boolean().optional(),
          privateOutdoorSpace: z.boolean().optional(),
          dishwasher: z.boolean().optional(),
        })
        .optional(),
      buildingFeatures: z
        .object({
          doorman: z.boolean().optional(),
          elevator: z.boolean().optional(),
          laundryInBuilding: z.boolean().optional(),
        })
        .optional(),
      petPolicy: z
        .object({
          catsAllowed: z.boolean().optional(),
          dogsAllowed: z.boolean().optional(),
        })
        .optional(),
      guarantorRequired: z
        .object({
          personalGuarantor: z.boolean().default(false),
          thirdPartyGuarantor: z.boolean().default(false),
        })
        .optional(),
      buyerInterest: buyerInterestSchema.optional(),
      preferences: z.array(z.string().trim()).optional(),
      shareConsent: z.boolean().optional(),
      scope: z.enum(["Upcoming", "All Market"]).default("Upcoming"),
    })
    .refine(
      data => data.movingDateRange.earliest < data.movingDateRange.latest,
      {
        message: "Earliest date must be before latest date",
        path: ["movingDateRange"],
      },
    )
    .refine(data => data.priceRange.min <= data.priceRange.max, {
      message: "Minimum price must be less than maximum price",
      path: ["priceRange"],
    }),
});

export const updatePreMarketRequestSchema = z.object({
  body: z
    .object({
      movingDateRange: movingDateRangeSchema.optional(),
      priceRange: priceRangeSchema.optional(),
      locations: z
        .array(
          z.object({
            borough: z.string(),
            neighborhoods: z
              .array(
                z
                  .string()
                  .min(1, "Neighborhood cannot be empty")
                  .max(100)
                  .trim(),
              )
              .min(1, "At least one neighborhood required"),
          }),
        )
        .optional(),
      bedrooms: z.array(bedroomSchema).optional(),
      bathrooms: z.array(bathroomSchema).optional(),
      unitFeatures: z
        .object({
          laundryInUnit: z.boolean().default(false),
          privateOutdoorSpace: z.boolean().default(false),
          dishwasher: z.boolean().default(false),
        })
        .optional(),
      buildingFeatures: z
        .object({
          doorman: z.boolean().default(false),
          elevator: z.boolean().default(false),
          laundryInBuilding: z.boolean().default(false),
        })
        .optional(),
      petPolicy: z
        .object({
          catsAllowed: z.boolean().optional(),
          dogsAllowed: z.boolean().optional(),
        })
        .optional(),
      guarantorRequired: z
        .object({
          personalGuarantor: z.boolean().optional(),
          thirdPartyGuarantor: z.boolean().optional(),
        })
        .optional(),
      buyerInterest: buyerInterestSchema.optional(),
      preferences: z.array(z.string().trim()).optional(),
      shareConsent: z.boolean().optional(),
      scope: z.enum(["Upcoming", "All Market"]).optional(),
      visibility: z.enum(["PRIVATE", "SHARED"]).optional(),
    })
    .refine(
      (data) => {
        if (!data.movingDateRange)
          return true;
        return data.movingDateRange.earliest < data.movingDateRange.latest;
      },
      {
        message: "Earliest date must be before latest date",
        path: ["movingDateRange"],
      },
    )
    .refine(
      (data) => {
        if (!data.priceRange)
          return true;
        return data.priceRange.min <= data.priceRange.max;
      },
      {
        message: "Minimum price must be less than maximum price",
        path: ["priceRange"],
      },
    ),
});

export const requestAccessSchema = z.object({
  body: z.object({
    preMarketRequestId: z.string().min(24, "Invalid request ID"),
    representation_type: z
      .enum(["owner_representation", "renter_representation"])
      .optional(),
    opportunityDetails: opportunityDetailsSchema.optional(),
    brokerFee: brokerFeeSchema.optional(),
  }).superRefine(requireBrokerFee),
});

export const agentMatchRequestSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z
    .object({
      representation_type: z
        .enum(["owner_representation", "renter_representation"])
        .optional(),
      opportunityDetails: opportunityDetailsSchema.optional(),
      brokerFee: brokerFeeSchema.optional(),
      additionalOpportunity: z.boolean().optional(),
    })
    .optional()
    .default({})
    .superRefine(requireBrokerFee),
});

const matchSectionTogglesSchema = z
  .object({
    unitFeatures: z.boolean().default(true),
    buildingFeatures: z.boolean().default(true),
    petPolicy: z.boolean().default(true),
    guarantorsPolicy: z.boolean().default(true),
    priorityBonuses: z.boolean().default(true),
  })
  .default({
    unitFeatures: true,
    buildingFeatures: true,
    petPolicy: true,
    guarantorsPolicy: true,
    priorityBonuses: true,
  });

const matchApartmentInputSchema = z.object({
  borough: z.enum(["Manhattan", "Brooklyn"]),
  neighborhood: z.string().trim().min(1, "Neighborhood is required"),
  bedrooms: bedroomSchema,
  bathrooms: bathroomSchema,
  rent: z.coerce.number().min(0, "Rent must be zero or greater"),
  movingDateRange: movingDateRangeSchema,
  unitFeatures: z
    .object({
      laundryInUnit: z.boolean().default(false),
      privateOutdoorSpace: z.boolean().default(false),
      dishwasher: z.boolean().default(false),
    })
    .default({
      laundryInUnit: false,
      privateOutdoorSpace: false,
      dishwasher: false,
    }),
  buildingFeatures: z
    .object({
      doorman: z.boolean().default(false),
      elevator: z.boolean().default(false),
      laundryInBuilding: z.boolean().default(false),
    })
    .default({
      doorman: false,
      elevator: false,
      laundryInBuilding: false,
    }),
  petPolicy: z
    .object({
      catsAllowed: z.boolean().default(false),
      dogsAllowed: z.boolean().default(false),
    })
    .default({
      catsAllowed: false,
      dogsAllowed: false,
    }),
  guarantorPolicy: z
    .object({
      personalGuarantor: z.boolean().default(false),
      thirdPartyGuarantor: z.boolean().default(false),
    })
    .default({
      personalGuarantor: false,
      thirdPartyGuarantor: false,
    }),
  availableFeatures: z
    .record(z.string(), z.boolean())
    .default({}),
  toggles: matchSectionTogglesSchema,
});

export const agentMatchSearchSchema = z.object({
  body: matchApartmentInputSchema.extend({
    directRenters: z.boolean().default(false),
    page: z.coerce.number().positive().default(1),
    limit: z.coerce.number().positive().max(100).default(10),
  }),
});

export const agentBulkMatchRequestSchema = z.object({
  body: z.object({
    requestIds: z
      .array(z.string().min(24, "Invalid request ID"))
      .min(1, "At least one request is required"),
    representation_type: z
      .enum(["owner_representation", "renter_representation"])
      .optional(),
    opportunityDetails: opportunityDetailsSchema.optional(),
    brokerFee: brokerFeeSchema.optional(),
    additionalOpportunity: z.boolean().optional(),
    matchContext: matchApartmentInputSchema.optional(),
  }).superRefine(requireBrokerFee),
});

export const adminApproveSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z.object({
    notes: z.string().optional(),
  }),
});

export const adminRejectSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z.object({
    notes: z.string().optional(),
  }),
});

export const preMarketListSchema = z.object({
  query: z.object({
    page: z.coerce.number().positive().default(1),
    limit: z.coerce
      .number()
      .positive()
      .max(PREMARKET_CONFIG.MAX_LIMIT)
      .default(PREMARKET_CONFIG.DEFAULT_LIMIT),
    sort: z.string().default("-createdAt"),
    locations: z.string().optional(),
    borough: z.string().optional(),
    bedroomType: z.string().optional(),
    bedrooms: z.string().optional(),
    bathrooms: z.string().optional(),
    minPrice: z.coerce.number().optional(),
    maxPrice: z.coerce.number().optional(),
    rent: z.coerce.number().optional(),
    movingDateEarliest: z.string().optional(),
    movingDateLatest: z.string().optional(),
    unitFeatures: z.string().optional(),
    buildingFeatures: z.string().optional(),
    petPolicy: z.string().optional(),
    guarantorRequired: z.string().optional(),
    availableFeatures: z.string().optional(),
    allMarketReferrals: z
      .enum(["true", "false"])
      .optional()
      .transform(value => value === "true"),
  }),
});

export const toggleListingActivationSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z.object({
    isActive: z.boolean(),
  }),
});

/**
 * Body / params validation for `PATCH /pre-market/:requestId/all-market-offer`.
 *
 * The `enabled` flag controls whether the day-7 search-expansion reminder
 * (Template #32) should fire for the request. Only the **registered agent**
 * for the renter can mutate it; that authorization happens in the
 * controller and is not encoded here.
 *
 * `enabled: false` sends Template #32 to the renter immediately (same
 * helper the sweep uses) and locks the gate. Once the email has been
 * sent — whether manually via this endpoint or by the scheduled sweep —
 * the field cannot be re-enabled. The API still accepts `enabled: true`
 * so the dashboard can recover from optimistic UI mistakes; the service
 * rejects the request if the email has already been sent.
 *
 * This endpoint has NO effect on the request's `scope`.
 */
export const toggleAllMarketOfferSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z.object({
    enabled: z.boolean(),
  }),
});

export const updateRequestVisibilitySchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  // Strict: All Market agent notes (removed from this release) and any other
  // unexpected fields are rejected rather than silently accepted.
  body: z.object({
    visibility: z.enum(["PRIVATE", "SHARED"]),
  }).strict(),
});

export const toggleShareVisibilitySchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
});

export const confirmRegistrationDisclosureSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
});

export const archiveRequestSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z.object({
    reason: z.enum([
      "registration_missing",
      "disclosure_missing",
      "search_inactive",
      "client_placed",
    ]),
  }),
});

export const unarchiveRequestSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
});

export const reactivateSearchSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
});

export const requestUpdateToMatchedAgentSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z
    .object({
      personalMessage: z
        .string()
        .trim()
        .max(350, "Personal message cannot exceed 350 characters")
        .optional(),
    })
    .optional(),
});

export const unmatchRequestSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z.object({
    sendEmailNotice: z.boolean().default(false),
    personalMessage: z
      .string()
      .trim()
      .max(350, "Personal message cannot exceed 350 characters")
      .optional(),
  }),
});

export const confirmActiveSearchSchema = z.object({
  query: z.object({
    token: z.string().min(16, "Invalid confirmation token"),
  }),
});

export const adminToggleListingStatusSchema = z.object({
  params: z.object({
    renterId: z.string().min(24, "Invalid renter ID"),
    listingId: z.string().min(24, "Invalid listing ID"),
  }),
  body: z.object({}),
});

export const adminUpdateScopeSchema = z.object({
  params: z.object({
    requestId: z.string().min(24, "Invalid request ID"),
  }),
  body: z.object({
    scope: z.enum<["Upcoming", "All Market"]>(["Upcoming", "All Market"]),
  }),
});
