// file: src/modules/pre-market/pre-market.repository.ts

import type { PopulateOptions, ProjectionType, SortOrder } from "mongoose";

import { Types } from "mongoose";

import type { PaginatedResponse, PaginationQuery } from "@/ts/pagination.types";

import { env } from "@/env";
import { logger } from "@/middlewares/pino-logger";
import { PaginationHelper } from "@/utils/pagination-helper";
import { hasRequestMatch } from "@/utils/request-match-scope.utils";
import { TransactionHelper } from "@/utils/transaction.utils";

import type { BrokerFee } from "../grant-access/grant-access.model.js";
import type { IPreMarketRequest } from "./pre-market.model.js";

import { AgentProfile } from "../agent/agent.model.js";
import { BaseRepository } from "../base/base.repository.js";
import { GrantAccessRequestModel } from "../grant-access/grant-access.model.js";
import { RenterModel } from "../renter/renter.model.js";
import { AllMarketShareModel } from "./all-market-share.model.js";
import {

  PreMarketRequestModel,
} from "./pre-market.model.js";

const MATCHED_SCOPE_GRANT_ACCESS_STATUSES = [
  "pending",
  "approved",
  "free",
  "paid",
] as const;

type AgentVisibleScope = "Upcoming" | "All Market" | "Upcoming (M)";

export class PreMarketRepository extends BaseRepository<IPreMarketRequest> {
  constructor() {
    super(PreMarketRequestModel);
  }

  async getAllMarketShareHistory(id: string) {
    const request = await this.model.findById(id).select("visibility").lean();
    if (!request) 
      return null;
    const history = await AllMarketShareModel.find({ requestId: id }).sort({ sharedAt: -1 }).lean();
    return { visibility: request.visibility, allMarketShareHistory: history };
  }

  async recordAllMarketShare(id: string, agentId: string, eventId: string, notes: string) {
    return TransactionHelper.withTransaction(async (session) => {
      const request = await this.model.findById(id).select("renterId").session(session).lean();
      if (!request?.renterId) 
        return null;
      // Read/write the authoritative relationship in the same transaction.
      // Concurrent reassignment/deletion of this renter conflicts with this fence.
      const owner = await RenterModel.findOneAndUpdate(
        { userId: request.renterId, referredByAgentId: agentId, isDeleted: false },
        { $inc: { shareAuthorizationVersion: 1 } },
        { session, new: true },
      );
      if (!owner) 
        return null;
      const updated = await this.model.findOneAndUpdate(
        { "_id": id, "renterId": request.renterId, "visibility": "PRIVATE", "scope": "All Market", "shareConsent": true, "isActive": true, "isDeleted": false, "agentArchives.agentId": { $ne: new Types.ObjectId(agentId) }, "registrationDisclosureConfirmations": { $elemMatch: { agentId: new Types.ObjectId(agentId) } } },
        { $set: { visibility: "SHARED" } },
        { new: true, session },
      );
      if (!updated) 
        return null;
      await AllMarketShareModel.create([{ requestId: id, agentId, eventId, sharedAt: new Date(), notes, origin: "agent_confirmed", notificationStatus: "pending" }], { session });
      return updated;
    });
  }

  async setAllMarketShareNotificationStatus(id: string, eventId: string, from: string, to: string) {
    return AllMarketShareModel.updateOne({ requestId: id, eventId, notificationStatus: from }, { $set: { notificationStatus: to } });
  }

  private resolveAgentVisibleScope(
    scope: string | undefined,
    shouldDisplayMatchedScope: boolean,
  ): AgentVisibleScope {
    if (scope === "All Market" && shouldDisplayMatchedScope) {
      return "Upcoming (M)";
    }

    return scope === "All Market" ? "All Market" : "Upcoming";
  }

  async getMatchedScopeRequestIdSet(
    requestIds: Array<string | Types.ObjectId>,
  ): Promise<Set<string>> {
    if (!requestIds || requestIds.length === 0) {
      return new Set();
    }

    const validRequestIds = requestIds
      .map((requestId) => {
        if (requestId instanceof Types.ObjectId) {
          return requestId;
        }

        return Types.ObjectId.isValid(requestId)
          ? new Types.ObjectId(requestId)
          : null;
      })
      .filter((requestId): requestId is Types.ObjectId => Boolean(requestId));

    if (validRequestIds.length === 0) {
      return new Set();
    }

    const records = await GrantAccessRequestModel.aggregate<{
      _id: Types.ObjectId;
    }>([
      {
        $match: {
          preMarketRequestId: { $in: validRequestIds },
          status: { $in: [...MATCHED_SCOPE_GRANT_ACCESS_STATUSES] },
        },
      },
      {
        $group: {
          _id: "$preMarketRequestId",
        },
      },
    ]);

    return new Set(records.map(record => record._id.toString()));
  }

  async shouldDisplayMatchedScopeForRequest(
    requestId: string | Types.ObjectId,
    options: { excludeGrantAccessId?: string | Types.ObjectId } = {},
  ): Promise<boolean> {
    if (options.excludeGrantAccessId) {
      const normalizedRequestId = requestId instanceof Types.ObjectId
        ? requestId
        : Types.ObjectId.isValid(requestId)
          ? new Types.ObjectId(requestId)
          : null;

      if (!normalizedRequestId) {
        return false;
      }

      const filter: Record<string, unknown> = {
        preMarketRequestId: normalizedRequestId,
        status: { $in: [...MATCHED_SCOPE_GRANT_ACCESS_STATUSES] },
      };

      const excludeGrantAccessId = options.excludeGrantAccessId;
      if (excludeGrantAccessId instanceof Types.ObjectId) {
        filter._id = { $ne: excludeGrantAccessId };
      }
      else if (Types.ObjectId.isValid(excludeGrantAccessId)) {
        filter._id = { $ne: new Types.ObjectId(excludeGrantAccessId) };
      }

      return Boolean(await GrantAccessRequestModel.exists(filter));
    }

    const matchedRequestIds = await this.getMatchedScopeRequestIdSet([requestId]);

    return matchedRequestIds.has(requestId.toString());
  }

  async applyAgentVisibleScopes<T extends { _id?: unknown; scope?: string; ownerRepresentationMatches?: readonly unknown[] }>(
    requests: T[],
  ): Promise<Array<T & { scope: AgentVisibleScope }>> {
    if (!requests || requests.length === 0) {
      return [];
    }

    const matchedRequestIds = await this.getMatchedScopeRequestIdSet(
      requests
        .map(request => request._id)
        .filter(
          (requestId): requestId is string | Types.ObjectId =>
            typeof requestId === "string" || requestId instanceof Types.ObjectId,
        ),
    );

    return requests.map(request => ({
      ...request,
      scope: this.resolveAgentVisibleScope(
        request.scope,
        matchedRequestIds.has(request._id?.toString() || "") || hasRequestMatch(request, []),
      ),
    }));
  }

  async applyAgentVisibleScope<T extends { _id?: unknown; scope?: string; ownerRepresentationMatches?: readonly unknown[] }>(
    request: T | null,
  ): Promise<(T & { scope: AgentVisibleScope }) | null> {
    if (!request) {
      return null;
    }

    const [visibleRequest] = await this.applyAgentVisibleScopes([request]);

    return visibleRequest ?? null;
  }

  async setAllMarketRequestPrivateAfterMatch(
    requestId: string | Types.ObjectId,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOneAndUpdate(
        {
          _id: requestId,
          scope: "All Market",
          isDeleted: { $ne: true },
        },
        {
          $set: {
            visibility: "PRIVATE",
          },
          $unset: {
            lockedByAgentId: "",
            lockedAt: "",
          },
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async findAllWithPagination(
    query: PaginationQuery,
    filters: Record<string, any> = {},
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);

    const result = await (this.model as any).paginate(
      { isDeleted: false, ...filters },
      { ...paginateOptions, useEstimatedCount: false },
    );

    return PaginationHelper.formatResponse(result);
  }

  async findArchivedForAgent(
    agentId: string,
    query: PaginationQuery,
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);
    const agentObjectId = new Types.ObjectId(agentId);

    const result = await (this.model as any).paginate(
      {
        "isDeleted": false,
        "agentArchives.agentId": agentObjectId,
      },
      { ...paginateOptions, useEstimatedCount: false },
    );

    return PaginationHelper.formatResponse(result);
  }

  async findAllWithPaginationExcludingIds(
    query: PaginationQuery,
    excludedIds: string[],
    filters: Record<string, any> = {},
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);
    const filter: Record<string, any> = { isDeleted: false, ...filters };

    if (excludedIds && excludedIds.length > 0) {
      filter._id = { $nin: excludedIds };
    }

    const result = await (this.model as any).paginate(filter, {
      ...paginateOptions,
      useEstimatedCount: false,
    });

    return PaginationHelper.formatResponse(result);
  }

  async findAllForMatchSearch(
    filters: Record<string, any> = {},
  ): Promise<IPreMarketRequest[]> {
    return this.model
      .find({ isDeleted: false, ...filters })
      .sort({ createdAt: -1 })
      .lean()
      .exec() as unknown as Promise<IPreMarketRequest[]>;
  }

  async findByRequestId(requestId: string): Promise<IPreMarketRequest | null> {
    return this.model
      .findOne({ requestId })
      .lean() as Promise<IPreMarketRequest | null>;
  }

  async findByRequestIdIncludingDeleted(
    requestId: string,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOne({ requestId })
      .setOptions({ includeDeleted: true })
      .lean() as Promise<IPreMarketRequest | null>;
  }

  async findByRenterId(
    renterId: string,
    query: PaginationQuery,
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);
    const page = paginateOptions.page ?? 1;
    const limit = paginateOptions.limit ?? 10;
    const sort = (paginateOptions.sort ?? { createdAt: -1 }) as
      | string
      | [string, SortOrder][]
      | Record<string, SortOrder | { $meta: any }>;
    const select = paginateOptions.select as
      | ProjectionType<IPreMarketRequest>
      | undefined;
    const populate = paginateOptions.populate as PopulateOptions[] | undefined;
    const skip = (page - 1) * limit;
    const filter = { renterId, isDeleted: false };

    let queryBuilder: any = this.model
      .find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit);

    if (select) {
      queryBuilder = queryBuilder.select(select);
    }

    if (populate?.length) {
      queryBuilder = queryBuilder.populate(populate);
    }

    const data = await queryBuilder.lean().exec() as IPreMarketRequest[];
    const total = await this.model.countDocuments(filter);

    return PaginationHelper.buildResponse(data, total, page, limit);
  }

  async findAllByRenterId(
    renterId: string,
    includeDeleted: boolean = false,
  ): Promise<IPreMarketRequest[]> {
    let queryBuilder = this.model.find({ renterId });

    if (includeDeleted) {
      queryBuilder = queryBuilder.setOptions({ includeDeleted: true });
    }

    return queryBuilder.lean<IPreMarketRequest[]>().exec();
  }

  async findByLocations(
    locations: string[],
    query: PaginationQuery,
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);

    const result = await (this.model as any).paginate(
      {
        locations: { $in: locations },
        status: "active",
      },
      paginateOptions,
    );

    return PaginationHelper.formatResponse<IPreMarketRequest>(result);
  }

  async findByPriceRange(
    minPrice: number,
    maxPrice: number,
    query: PaginationQuery,
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);

    const result = await (this.model as any).paginate(
      {
        "priceRange.min": { $gte: minPrice },
        "priceRange.max": { $lte: maxPrice },
        "status": "active",
      },
      paginateOptions,
    );

    return PaginationHelper.formatResponse<IPreMarketRequest>(result);
  }

  async findByFilters(
    filters: Record<string, any>,
    query: PaginationQuery,
    searchFields: string[] = [],
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);
    const searchFilter = PaginationHelper.createSearchFilter(
      query,
      searchFields,
    );

    const combinedFilter = {
      ...filters,
      ...searchFilter,
      status: "active",
    };

    const result = await (this.model as any).paginate(
      combinedFilter,
      paginateOptions,
    );

    return PaginationHelper.formatResponse<IPreMarketRequest>(result);
  }

  async addAgentToViewedBy(
    requestId: string,
    agentId: string,
    type: "grantAccessAgents" | "normalAgents",
  ): Promise<IPreMarketRequest | null> {
    return this.model.findByIdAndUpdate(
      requestId,
      {
        $addToSet: { [`viewedBy.${type}`]: agentId },
      },
      { new: true },
    );
  }

  async removeAgentFromViewedBy(
    requestId: string,
    agentId: string,
    type: "grantAccessAgents" | "normalAgents",
  ): Promise<IPreMarketRequest | null> {
    return this.model.findByIdAndUpdate(
      requestId,
      {
        $pull: { [`viewedBy.${type}`]: agentId },
      },
      { new: true },
    );
  }

  async softDelete(id: string): Promise<IPreMarketRequest | null> {
    return this.model.findByIdAndUpdate(
      id,
      {
        isDeleted: true,
        deletedAt: new Date(),
        status: "deleted",
        isActive: false,
      },
      { new: true },
    );
  }

  async restore(id: string): Promise<IPreMarketRequest | null> {
    return this.model.findByIdAndUpdate(
      id,
      {
        isDeleted: false,
        deletedAt: null,
        status: "Available",
        isActive: true,
      },
      { new: true },
    );
  }

  async countByLocation(location: string): Promise<number> {
    return this.model.countDocuments({
      locations: location,
      status: "active",
    });
  }

  async getLocationStatistics(): Promise<
    Array<{ location: string; count: number }>
  > {
    return this.model.aggregate<{ location: string; count: number }>([
      { $match: { status: "active", isDeleted: false } },
      {
        $group: {
          _id: "$locations",
          count: { $sum: 1 },
        },
      },
      {
        $project: {
          location: "$_id",
          count: 1,
          _id: 0,
        },
      },
      {
        $sort: { count: -1 },
      },
    ]);
  }

  async getPriceRangeStatistics(): Promise<{
    minPrice: number;
    maxPrice: number;
    avgPrice: number;
  }> {
    const result = await this.model.aggregate([
      { $match: { status: "active", isDeleted: false } },
      {
        $group: {
          _id: null,
          minPrice: { $min: "$priceRange.min" },
          maxPrice: { $max: "$priceRange.max" },
          avgPrice: {
            $avg: {
              $divide: [{ $add: ["$priceRange.min", "$priceRange.max"] }, 2],
            },
          },
        },
      },
      {
        $project: {
          minPrice: 1,
          maxPrice: 1,
          avgPrice: 1,
          _id: 0,
        },
      },
    ]);

    return (result && result[0]) || { minPrice: 0, maxPrice: 0, avgPrice: 0 };
  }

  async getRequestsWithStats(
    query: PaginationQuery,
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);

    const result = await (this.model as any).paginate(
      { status: "active", isDeleted: false },
      paginateOptions,
    );

    return PaginationHelper.formatResponse<IPreMarketRequest>(result);
  }

  async findForGrantAccessAgents(
    agentId: string,
    query: PaginationQuery,
    filters: Record<string, any> = {},
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);

    const result = await (this.model as any).paginate(
      {
        isDeleted: false,
        ...filters,
        // isDeleted: false,
        // "viewedBy.grantAccessAgents": { $ne: agentId },
      },
      paginateOptions,
    );

    return PaginationHelper.formatResponse(result);
  }

  async findAllForAdmin(
    query: PaginationQuery,
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);

    const result = await (this.model as any).paginate(
      { isDeleted: false },
      paginateOptions,
    );

    return PaginationHelper.formatResponse<IPreMarketRequest>(result);
  }

  async findByIdForAdmin(id: string): Promise<IPreMarketRequest | null> {
    return this.model.findById(id).lean<IPreMarketRequest | null>().exec();
  }

  async findAvailableForNormalAgents(
    agentId: string,
    query: PaginationQuery,
    filters: Record<string, any> = {},
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);

    const result = await (this.model as any).paginate(
      {
        "status": "Available",
        "isDeleted": false,
        ...filters,
        "viewedBy.normalAgents": { $ne: agentId },
      },
      paginateOptions,
    );

    return PaginationHelper.formatResponse(result);
  }

  async findVisibleForAgent(
    agentId: string,
    query: PaginationQuery,
    hasAdminAccess: boolean,
  ): Promise<PaginatedResponse<IPreMarketRequest>> {
    const paginateOptions = PaginationHelper.parsePaginationParams(query);

    // Base query
    let filter: any = {
      isDeleted: false,
    };

    if (hasAdminAccess) {
      // Admin-granted agents see "match" status requests
      filter.status = "match";
      filter["viewedBy.grantAccessAgents"] = { $ne: agentId };
    }
    else {
      // Normal agents see "Available" status requests
      filter.status = "Available";
      filter["viewedBy.normalAgents"] = { $ne: agentId };
    }

    const result = await (this.model as any).paginate(filter, paginateOptions);

    return PaginationHelper.formatResponse(result);
  }

  async getRequestById(id: string): Promise<IPreMarketRequest | null> {
    return this.model
      .findById(id)
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async claimRequestLock(
    requestId: string,
    agentId: string,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOneAndUpdate(
        {
          _id: requestId,
          isDeleted: { $ne: true },
          $or: [
            { lockedByAgentId: { $exists: false } },
            { lockedByAgentId: null },
            { lockedByAgentId: agentId },
          ],
        },
        {
          $set: {
            lockedByAgentId: agentId,
            lockedAt: new Date(),
          },
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async releaseRequestLock(
    requestId: string,
    agentId?: string,
  ): Promise<IPreMarketRequest | null> {
    const filter: Record<string, any> = {
      _id: requestId,
      isDeleted: { $ne: true },
    };

    if (agentId) {
      filter.lockedByAgentId = agentId;
    }

    return this.model
      .findOneAndUpdate(
        filter,
        {
          $unset: {
            lockedByAgentId: "",
            lockedAt: "",
          },
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async confirmRegistrationDisclosure(
    requestId: string,
    agentId: string,
  ): Promise<IPreMarketRequest | null> {
    const agentObjectId = new Types.ObjectId(agentId);

    return this.model
      .findOneAndUpdate(
        {
          "_id": requestId,
          "isDeleted": { $ne: true },
          "registrationDisclosureConfirmations.agentId": { $ne: agentObjectId },
        },
        {
          $push: {
            registrationDisclosureConfirmations: {
              agentId: agentObjectId,
              confirmedAt: new Date(),
            },
          },
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async addAgentArchiveRecords(
    requestId: string,
    records: Array<{
      agentId: string;
      archivedByAgentId: string;
      reason:
        | "registration_missing"
        | "disclosure_missing"
        | "search_inactive"
        | "search_inactive_automatic"
        | "client_placed";
      source: "registered_agent" | "matched_agent" | "system";
      archivedAt: Date;
    }>,
  ): Promise<number> {
    let modifiedCount = 0;

    for (const record of records) {
      const agentObjectId = new Types.ObjectId(record.agentId);
      const archivedByObjectId = new Types.ObjectId(record.archivedByAgentId);
      const result = await this.model.updateOne(
        {
          "_id": requestId,
          "isDeleted": { $ne: true },
          "agentArchives.agentId": { $ne: agentObjectId },
        },
        {
          $push: {
            agentArchives: {
              agentId: agentObjectId,
              archivedByAgentId: archivedByObjectId,
              reason: record.reason,
              source: record.source,
              archivedAt: record.archivedAt,
            },
          },
        },
      );

      modifiedCount += result.modifiedCount || 0;
    }

    return modifiedCount;
  }

  async archiveExpiredSearchConfirmation(
    requestId: string,
    pendingConfirmationToken: string,
    now: Date,
    records: Array<{
      agentId: string;
      archivedByAgentId: string;
      reason: "search_inactive_automatic";
      source: "system";
      archivedAt: Date;
    }>,
  ): Promise<IPreMarketRequest | null> {
    if (records.length === 0) {
      return null;
    }

    return this.model
      .findOneAndUpdate(
        {
          "_id": requestId,
          "isDeleted": { $ne: true },
          "isActive": true,
          "status": { $ne: "deleted" },
          "searchActivity.pendingConfirmationToken": pendingConfirmationToken,
          "searchActivity.pendingConfirmationExpiresAt": { $lte: now },
          "$or": [
            { agentArchives: { $exists: false } },
            { agentArchives: { $size: 0 } },
          ],
        },
        {
          $set: {
            "visibility": "PRIVATE",
            "searchActivity.pendingConfirmationToken": null,
            "searchActivity.pendingConfirmationSentAt": null,
            "searchActivity.pendingConfirmationExpiresAt": null,
          },
          $push: {
            agentArchives: {
              $each: records.map(record => ({
                agentId: new Types.ObjectId(record.agentId),
                archivedByAgentId: new Types.ObjectId(record.archivedByAgentId),
                reason: record.reason,
                source: record.source,
                archivedAt: record.archivedAt,
              })),
            },
          },
          $unset: {
            lockedByAgentId: "",
            lockedAt: "",
          },
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async removeAgentArchiveRecord(
    requestId: string,
    agentId: string,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOneAndUpdate(
        {
          "_id": requestId,
          "isDeleted": { $ne: true },
          "agentArchives.agentId": new Types.ObjectId(agentId),
        },
        {
          $pull: {
            agentArchives: {
              agentId: new Types.ObjectId(agentId),
            },
          },
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async removeAgentArchiveRecordsByReason(
    requestId: string,
    reason:
      | "registration_missing"
      | "disclosure_missing"
      | "search_inactive"
      | "search_inactive_automatic"
      | "client_placed",
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOneAndUpdate(
        {
          "_id": requestId,
          "isDeleted": { $ne: true },
          "agentArchives.reason": reason,
        },
        {
          $pull: {
            agentArchives: {
              reason,
            },
          },
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async findActiveRequestsForSearchConfirmationSweep(): Promise<
    IPreMarketRequest[]
  > {
    return this.model
      .find({
        isDeleted: false,
        isActive: true,
        status: { $ne: "deleted" },
      })
      .lean<IPreMarketRequest[]>()
      .exec();
  }

  async findActiveUpcomingRequestsForSearchExpansionReminderSweep(): Promise<
    IPreMarketRequest[]
  > {
    return this.model
      .find({
        "isDeleted": false,
        "isActive": true,
        "status": { $ne: "deleted" },
        "scope": "Upcoming",
        "searchActivity.upcomingScopeSelectedAt": { $ne: null },
        "searchActivity.upcomingSearchExpansionReminderSentAt": null,
        // An automatic reminder is sent only when no pre-day-7 toggle email
        // was sent. `null` also matches legacy documents with no counter.
        "searchActivity.allMarketOfferToggleEmailCount": { $in: [0, null] },
        "$or": [
          { agentArchives: { $exists: false } },
          { agentArchives: { $size: 0 } },
        ],
      })
      .lean<IPreMarketRequest[]>()
      .exec();
  }

  async markUpcomingSearchExpansionReminderSent(
    requestId: string,
    now: Date,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOneAndUpdate(
        {
          "_id": requestId,
          "isDeleted": false,
          "isActive": true,
          "status": { $ne: "deleted" },
          "scope": "Upcoming",
          "searchActivity.upcomingScopeSelectedAt": { $ne: null },
          "searchActivity.upcomingSearchExpansionReminderSentAt": null,
          "searchActivity.allMarketOfferToggleEmailCount": { $in: [0, null] },
          "$or": [
            { agentArchives: { $exists: false } },
            { agentArchives: { $size: 0 } },
          ],
        },
        {
          $set: {
            "searchActivity.upcomingSearchExpansionReminderSentAt": now,
          },
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  /**
   * Sets the "All Market Offer" gate for a single request. The gate is a
   * pure tracking signal for the day-7 search-expansion reminder email
   * (Template #32); it does NOT mutate the request's `scope`.
   *
   * Returns `null` when the request is not in a state where the toggle
   * can be applied — i.e. when it is missing / soft-deleted / deactivated.
   * Scope is intentionally NOT in the filter because this method should
   * be a no-op shape change on Upcoming requests; callers gate scope
   * upstream.
   *
   * The caller (service) is responsible for the registered-agent
   * authorization check; this method only enforces the existence guard
   * atomically.
   */
  async toggleAllMarketOffer(
    requestId: string,
    enabled: boolean,
    toggledByAgentId: string,
    now: Date,
    incrementToggleEmailCount = false,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOneAndUpdate(
        {
          _id: requestId,
          isDeleted: false,
          isActive: true,
          status: { $ne: "deleted" },
        },
        {
          $set: {
            "searchActivity.allMarketOfferEnabled": enabled,
            "searchActivity.allMarketOfferToggledAt": now,
            "searchActivity.allMarketOfferToggledByAgentId": toggledByAgentId,
          },
          ...(incrementToggleEmailCount
            ? { $inc: { "searchActivity.allMarketOfferToggleEmailCount": 1 } }
            : {}),
        },
        { new: true },
      )
      .lean()
      .exec() as Promise<IPreMarketRequest | null>;
  }

  async findByPendingSearchConfirmationToken(
    token: string,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOne({
        "isDeleted": false,
        "searchActivity.pendingConfirmationToken": token,
      })
      .lean<IPreMarketRequest | null>()
      .exec();
  }

  async findByConfirmedSearchConfirmationToken(
    token: string,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOne({
        "isDeleted": false,
        "searchActivity.lastConfirmedToken": token,
      })
      .lean<IPreMarketRequest | null>()
      .exec();
  }

  async addOwnerRepresentationMatch(
    requestId: string,
    agentId: string,
    agentSnapshot?: {
      fullName?: string;
      title?: string;
      brokerage?: string;
      email?: string;
      phoneNumber?: string;
    },
    opportunityDetails?: string,
    scopeAtMatch?: "Upcoming" | "All Market",
    brokerFee?: BrokerFee,
  ): Promise<IPreMarketRequest | null> {
    const agentObjectId = new Types.ObjectId(agentId);

    // Repeated owner matches keep the latest explicitly selected fee.
    if (brokerFee) {
      const existing = await this.model.findOneAndUpdate(
        { "_id": requestId, "isDeleted": { $ne: true }, "scope": "Upcoming", "isActive": true, "ownerRepresentationMatches.agentId": agentObjectId },
        { $set: { "ownerRepresentationMatches.$.brokerFee": brokerFee } },
        { new: true },
      ).exec();
      if (existing) {
        return existing;
      }
    }

    return this.model
      .findOneAndUpdate(
        {
          "_id": requestId,
          "isDeleted": { $ne: true }, 
          "scope": "Upcoming", 
          "isActive": true,
          "ownerRepresentationMatches.agentId": { $ne: agentObjectId },
        },
        {
          $push: {
            ownerRepresentationMatches: {
              agentId: agentObjectId,
              representation_type: "owner_representation",
              ...(brokerFee ? { brokerFee } : {}),
              ...(scopeAtMatch ? { scopeAtMatch } : {}),
              selectedAt: new Date(),
              viewedAt: null,
              ...(agentSnapshot?.fullName
                ? { fullName: agentSnapshot.fullName }
                : {}),
              ...(agentSnapshot?.title ? { title: agentSnapshot.title } : {}),
              ...(agentSnapshot?.brokerage
                ? { brokerage: agentSnapshot.brokerage }
                : {}),
              ...(agentSnapshot?.email ? { email: agentSnapshot.email } : {}),
              ...(agentSnapshot?.phoneNumber
                ? { phoneNumber: agentSnapshot.phoneNumber }
                : {}),
              ...(opportunityDetails
                ? { opportunityDetails }
                : {}),
            },
          },
        },
        { new: true },
      )
      .exec();
  }

  async markOwnerRepresentationMatchesViewed(
    requestId: string,
  ): Promise<void> {
    await this.model.updateOne(
      {
        _id: requestId,
        isDeleted: { $ne: true },
        ownerRepresentationMatches: {
          $elemMatch: {
            $or: [{ viewedAt: null }, { viewedAt: { $exists: false } }],
          },
        },
      },
      {
        $set: {
          "ownerRepresentationMatches.$[match].viewedAt": new Date(),
        },
      },
      {
        arrayFilters: [
          {
            "match.viewedAt": null,
          },
        ],
      },
    );
  }

  async toggleListingActive(
    id: string,
    isActive: boolean,
  ): Promise<IPreMarketRequest | null> {
    return this.model.findByIdAndUpdate(id, { isActive }, { new: true });
  }

  /**
   * Get all listings for a renter
   * @param renterId - Renter ID
   * @param includeInactive - Include deactivated listings
   */

  async findByRenterIdAll(
    renterId: string,
    includeInactive: boolean = true,
  ): Promise<IPreMarketRequest[]> {
    const query: any = {
      renterId,
      isDeleted: false,
    };

    if (!includeInactive) {
      query.isActive = true;
    }

    return this.model
      .find(query)
      .sort({ createdAt: -1 })
      .lean<IPreMarketRequest[]>()
      .exec();
  }

  async isListingActive(id: string): Promise<boolean> {
    const listing = await this.model.findById(id).select("isActive").lean();
    return listing?.isActive ?? false;
  }

  async findByIdWithActivationStatus(
    id: string,
  ): Promise<IPreMarketRequest | null> {
    return this.model
      .findOne({ _id: id, isActive: true })
      .lean() as Promise<IPreMarketRequest | null>;
  }

  async syncRequestOwnershipForRenter(
    renterId: string,
    referralAgentId: string | null,
  ): Promise<number> {
    const setData: Record<string, any> = {
      visibility: "PRIVATE",
    };
    const unsetData: Record<string, any> = {
      lockedByAgentId: "",
      lockedAt: "",
      sharedVisibilityNotificationSentAt: "",
    };

    if (referralAgentId) {
      setData.referralAgentId = referralAgentId;
    }
    else {
      unsetData.referralAgentId = "";
    }

    const result = await this.model.updateMany(
      {
        renterId,
        isDeleted: false,
      },
      {
        $set: setData,
        $unset: unsetData,
      },
    );

    return result.modifiedCount || 0;
  }

  async findExpiredRequests(now: Date = new Date()): Promise<IPreMarketRequest[]> {
    return this.model
      .find({
        "movingDateRange.latest": { $lt: now },
        "isDeleted": false,
      })
      .exec();
  }

  /**
   * Get all active requests (for Excel export)
   * Uses aggregation to reliably join renter data
   * Note: renterId stores User._id, and Renter.userId also stores User._id
   */
  // async findAll(): Promise<IPreMarketRequest[]> {
  //   return (await this.model.aggregate([
  //     { $match: { isDeleted: false } },
  //     {
  //       $lookup: {
  //         from: "renters",  // Renters collection
  //         localField: "renterId",  // PreMarketRequest.renterId = User._id
  //         foreignField: "userId",  // Renter.userId = User._id
  //         as: "renterData",
  //       },
  //     },
  //     {
  //       $addFields: {
  //         renterInfo: { $arrayElemAt: ["$renterData", 0] },
  //       },
  //     },
  //     {
  //       $project: {
  //         renterData: 0,
  //       },
  //     },
  //     { $sort: { createdAt: -1 } },
  //   ])) as any;
  // }

  async findAll(): Promise<any[]> {
    try {
      const result = await this.model.aggregate([
        { $match: { isDeleted: false } },

        {
          $lookup: {
            from: "renters",
            localField: "renterId",
            foreignField: "userId",
            as: "renterData",
          },
        },

        {
          $addFields: {
            renterInfo: {
              $arrayElemAt: ["$renterData", 0],
            },
          },
        },
        {
          $lookup: {
            from: "users",
            let: {
              referrerId: "$renterInfo.referredByAgentId",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: ["$_id", "$$referrerId"],
                  },
                },
              },
              {
                $project: {
                  _id: 1,
                  fullName: 1,
                  email: 1,
                },
              },
            ],
            as: "referredByAgentInfo",
          },
        },
        {
          $lookup: {
            from: "users",
            let: {
              referrerId: "$renterInfo.referredByAdminId",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $eq: ["$_id", "$$referrerId"],
                  },
                },
              },
              {
                $project: {
                  _id: 1,
                  fullName: 1,
                  email: 1,
                },
              },
            ],
            as: "referredByAdminInfo",
          },
        },
        {
          $addFields: {
            referredByAgentInfo: {
              $arrayElemAt: ["$referredByAgentInfo", 0],
            },
            referredByAdminInfo: {
              $arrayElemAt: ["$referredByAdminInfo", 0],
            },
          },
        },

        {
          $project: {
            renterData: 0,
          },
        },

        { $sort: { createdAt: -1 } },
      ]);

      return result;
    }
    catch (error) {
      logger.error({ error }, "Error in findAll aggregation");
      throw error;
    }
  }

  /**
   * Count total active requests
   */
  async count(): Promise<number> {
    return await this.model.countDocuments({ isDeleted: false });
  }

  /**
   * Update Excel metadata in separate collection
   */
  async updateExcelMetadata(metadata: any): Promise<void> {
    const db = this.model.db;
    await db
      .collection("excel_metadata")
      .updateOne(
        { type: "pre_market" },
        { $set: { ...metadata, updatedAt: new Date() } },
        { upsert: true },
      );
  }

  /**
   * Get Excel metadata
   */
  async getExcelMetadata(): Promise<any> {
    const db = this.model.db;
    return await db
      .collection("excel_metadata")
      .findOne({ type: "pre_market" });
  }

  async findByIds(ids: string[]): Promise<IPreMarketRequest[]> {
    if (!ids || ids.length === 0) {
      return [];
    }

    return this.model
      .find({
        _id: { $in: ids },
        isDeleted: false,
      })
      .lean()
      .exec() as unknown as Promise<IPreMarketRequest[]>;

    // return PaginationHelper.formatResponse(response) as any;
  }

  async deleteManyByIds(ids: string[]): Promise<{ deletedCount?: number }> {
    if (!ids || ids.length === 0) {
      return { deletedCount: 0 };
    }

    return this.model.deleteMany({ _id: { $in: ids } }).exec();
  }

  findByIdsWithPagination(ids: any[], query: PaginationQuery) {
    const paginationOptions = PaginationHelper.parsePaginationParams(query);
    return (this.model as any).paginate(
      { _id: { $in: ids }, isDeleted: false },
      paginationOptions,
    );
  }

  async countActiveByRenterId(renterId: string): Promise<number> {
    return this.model.countDocuments({
      renterId,
      isDeleted: { $ne: true },
      isActive: true,
    });
  }

  /** Counts every saved request except soft-deleted records. */
  async countSavedByRenterId(renterId: string): Promise<number> {
    return this.model.countDocuments({
      renterId,
      isDeleted: { $ne: true },
    });
  }

  async getActiveByRenterId(renterId: string): Promise<IPreMarketRequest[]> {
    return this.model
      .find({
        renterId,
        isDeleted: { $ne: true },
        isActive: true,
      })
      .sort({ createdAt: 1 })
      .exec();
  }

  async getAllActiveAgentIds(): Promise<string[]> {
    try {
      const agents = await this.model.db
        .collection("agentprofiles")
        .aggregate([
          {
            $match: {
              isActive: true,
              acceptingRequests: { $ne: false },
            },
          },
          {
            $lookup: {
              from: "users",
              localField: "userId",
              foreignField: "_id",
              as: "userInfo",
            },
          },
          { $unwind: "$userInfo" },
          {
            $match: {
              "userInfo.accountStatus": "active",
              "userInfo.role": "Agent",
              "userInfo.isDeleted": { $ne: true },
            },
          },
          {
            $project: {
              _id: 0,
              userId: "$userInfo._id",
            },
          },
        ])
        .toArray();

      return agents.map((agent: any) => agent.userId.toString());
    }
    catch (error) {
      logger.error(
        { error: error instanceof Error ? error.message : String(error) },
        "Failed to get active agent IDs",
      );
      return [];
    }
  }

  async getAdminIdForNotification(): Promise<string | null> {
    try {
      const adminEmail = env.ADMIN_EMAIL;
      if (!adminEmail) {
        logger.warn("ADMIN_EMAIL not configured in environment");
        return null;
      }

      const admin = await this.model.db.collection("users").findOne(
        {
          email: adminEmail,
          role: "Admin",
        },
        {
          projection: { _id: 1 },
        },
      );

      return admin ? admin._id.toString() : null;
    }
    catch (error) {
      logger.error(
        { error: error instanceof Error ? error.message : String(error) },
        "Failed to get admin ID",
      );
      return null;
    }
  }

  async getAllListingsWithAllData(): Promise<any> {
    try {
      const listings = await this.model.aggregate([
        { $match: {} },
        {
          $lookup: {
            from: "renters",
            localField: "renterId",
            foreignField: "userId",
            as: "renterData",
          },
        },
        {
          $addFields: {
            renterInfo: { $arrayElemAt: ["$renterData", 0] },
          },
        },
        {
          $project: {
            renterData: 0,
          },
        },
        { $sort: { createdAt: -1 } },
      ]);

      if (!listings || listings.length === 0) {
        return [];
      }

      const grantAccessAgents = await AgentProfile.find({
        hasGrantAccess: true,
      })
        .populate("userId", "fullName email phoneNumber")
        .lean()
        .exec();

      const listingsWithData = await Promise.all(
        listings.map(async (listing: any) => {
          const confirmedAccess = await GrantAccessRequestModel.find({
            preMarketRequestId: listing._id.toString(),
            $or: [
              { status: "free" },
              { "status": "paid", "payment.paymentStatus": "succeeded" },
            ],
          })
            .populate("agentId", "fullName email phoneNumber")
            .lean()
            .exec();

          const pending = await GrantAccessRequestModel.find({
            preMarketRequestId: listing._id.toString(),
            status: "pending",
          })
            .populate("agentId", "fullName email phoneNumber")
            .lean()
            .exec();

          // Get rejected requests
          const rejected = await GrantAccessRequestModel.find({
            preMarketRequestId: listing._id.toString(),
            status: "rejected",
          })
            .populate("agentId", "fullName email phoneNumber")
            .lean()
            .exec();

          const agentIdsForListing = Array.from(
            new Set(
              [...confirmedAccess, ...pending, ...rejected]
                .map((item: any) => item.agentId?._id?.toString())
                .filter((id): id is string => Boolean(id)),
            ),
          );

          const agentProfiles
            = agentIdsForListing.length > 0
              ? await AgentProfile.find({
                  userId: { $in: agentIdsForListing },
                })
                  .select("userId activationLink")
                  .lean()
                  .exec()
              : [];

          const activationLinkByUserId = new Map<string, string | null>(
            agentProfiles.map((profile: any) => [
              profile.userId?.toString(),
              profile.activationLink || null,
            ]),
          );

          // Format confirmed access agents
          const formattedConfirmed = confirmedAccess.map((item: any) => ({
            agentId: item.agentId?._id?.toString(),
            name: item.agentId?.fullName,
            email: item.agentId?.email,
            phone: item.agentId?.phoneNumber,
            activationLink:
              activationLinkByUserId.get(item.agentId?._id?.toString()) || null,
            accessType: item.status === "free" ? "free" : "paid",
            paymentAmount: item.payment?.amount || null,
            paymentStatus: item.payment?.paymentStatus || null,
          }));

          const grantAccessAgentsForListing = grantAccessAgents.map(
            (agent: any) => ({
              agentId: agent._id?.toString(),
              name: agent.userId?.fullName,
              email: agent.userId?.email,
              phone: agent.userId?.phoneNumber,
              activationLink: agent.activationLink || null,
              accessType: "grant_access",
              paymentAmount: null,
              paymentStatus: null,
            }),
          );

          const allConfirmedAgents = [
            ...formattedConfirmed,
            ...grantAccessAgentsForListing,
          ];

          // Format pending requests
          const formattedPending = pending.map((item: any) => ({
            agentId: item.agentId?._id?.toString(),
            name: item.agentId?.fullName,
            email: item.agentId?.email,
            activationLink:
              activationLinkByUserId.get(item.agentId?._id?.toString()) || null,
            status: "pending",
            requestedAt: item.createdAt,
          }));

          // Format rejected requests
          const formattedRejected = rejected.map((item: any) => ({
            agentId: item.agentId?._id?.toString(),
            name: item.agentId?.fullName,
            email: item.agentId?.email,
            activationLink:
              activationLinkByUserId.get(item.agentId?._id?.toString()) || null,
            status: "rejected",
            rejectionReason: item.adminDecision?.notes || null,
          }));

          // Get access breakdown
          const freeCount = confirmedAccess.filter(
            (a: any) => a.status === "free",
          ).length;
          const paidCount = confirmedAccess.filter(
            (a: any) => a.status === "paid",
          ).length;

          return {
            listing: {
              id: listing._id.toString(),
              requestId: listing.requestId,
              requestName: listing.requestName,
              description: listing.description,
              status: listing.status,
              isActive: listing.isActive,
              movingDateRange: listing.movingDateRange,
              priceRange: listing.priceRange,
              locations: listing.locations,
              bedrooms: listing.bedrooms,
              bathrooms: listing.bathrooms,
              unitFeatures: listing.unitFeatures,
              buildingFeatures: listing.buildingFeatures,
              petPolicy: listing.petPolicy,
              guarantorRequired: listing.guarantorRequired,
              preferences: listing.preferences,
              scope: listing.scope,
              createdAt: listing.createdAt,
              updatedAt: listing.updatedAt,
            },
            renter: listing.renterInfo
              ? {
                  renterId: listing.renterInfo._id?.toString(),
                  userId: listing.renterInfo.userId?.toString(),
                  name: listing.renterInfo.fullName,
                  email: listing.renterInfo.email,
                  phone: listing.renterInfo.phoneNumber,
                  registrationType: listing.renterInfo.registrationType,
                  accountStatus: listing.renterInfo.accountStatus,
                }
              : null,
            accessBreakdown: {
              totalConfirmed: freeCount + paidCount,
              freeAccess: freeCount,
              paidAccess: paidCount,
              pendingRequests: pending.length,
              rejectedRequests: rejected.length,
            },
            agents: {
              confirmed: allConfirmedAgents,
              pending: formattedPending,
              rejected: formattedRejected,
            },
          };
        }),
      );

      return listingsWithData;
    }
    catch (error) {
      throw error;
    }
  }
}
