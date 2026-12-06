import type { IGrantAccessRequest } from "../grant-access/grant-access.model.js";
import type { GrantAccessRepository } from "../grant-access/grant-access.repository.js";
import type { UserRepository } from "../user/user.repository.js";
import type { IPreMarketRequest } from "./pre-market.model.js";

export interface MatchedAgentDependencies {
  grantAccessRepository: Pick<GrantAccessRepository, "findByPreMarketRequestId" | "findByPreMarketRequestIds">;
  userRepository: Pick<UserRepository, "findById" | "findByIds">;
  getRequestById: (requestId: string) => Promise<IPreMarketRequest>;
}

/** Oldest qualifying renter grant; never surface an orphan or an owner grant. */
export async function resolveMatchedAgent(
  viewerAgentId: string | undefined, 
  requestId: string, 
  parentRequest: IPreMarketRequest | undefined,
  dependencies: MatchedAgentDependencies,
): Promise<{ agentId: string; fullName: string } | null> {
  const records
    = await dependencies.grantAccessRepository.findByPreMarketRequestId(requestId);

  // Load parent request for the orphan-guard set.
  const request = parentRequest ?? (await dependencies.getRequestById(requestId));
  if (!request)
    return null;
  const viewedAgentIds = new Set(
    (request.viewedBy?.grantAccessAgents ?? []).map(id =>
      id.toString(),
    ),
  );

  const matchedRecord = records.find(
    record =>
      Boolean(record.agentId)
      && record.representation_type !== "owner_representation"
      && (!viewerAgentId
        || record.agentId.toString() !== viewerAgentId)
      && (record.status === "free"
        || record.status === "paid"
        || record.status === "approved")
      // Orphan guard: skip grants whose agent isn't in the parent's
      // `viewedBy.grantAccessAgents` set.
      && viewedAgentIds.has(record.agentId.toString()),
  );
  if (!matchedRecord)
    return null;
  const user = await dependencies.userRepository.findById(
    matchedRecord.agentId.toString(),
  );
  if (!user)
    return null;
  return {
    agentId: matchedRecord.agentId.toString(),
    fullName: user.fullName || user.email || "",
  };
}

/** Same oldest-first/orphan policy, batched without changing repository order. */
export async function buildMatchedAgents(
  requestIds: string[], 
  excludedAgentId: string | undefined,
  parentRequestsByRequestId: Map<string, IPreMarketRequest> | undefined,
  dependencies: MatchedAgentDependencies,
): Promise<Map<string, { agentId: string; fullName: string } | null>> {
  const matchedAgentByRequestId = new Map<
    string,
      { agentId: string; fullName: string } | null
  >();
  const normalizedRequestIds = Array.from(
    new Set(requestIds.filter(Boolean)),
  );

  if (normalizedRequestIds.length === 0) {
    return matchedAgentByRequestId;
  }

  const records
    = await dependencies.grantAccessRepository.findByPreMarketRequestIds(
      normalizedRequestIds,
    );

  // Group records by requestId so we can walk them in iteration order
  // (oldest-first) per request. The repository sorts globally ascending,
  // so within each requestId group order is also oldest-first.
  const recordsByRequestId = new Map<string, IGrantAccessRequest[]>();
  for (const record of records) {
    const requestId = record.preMarketRequestId?.toString();
    if (!requestId)
      continue;
    const arr = recordsByRequestId.get(requestId) ?? [];
    arr.push(record);
    recordsByRequestId.set(requestId, arr);
  }

  const matchedRecordByRequestId = new Map<string, IGrantAccessRequest>();
  for (const requestId of normalizedRequestIds) {
    const requestRecords = recordsByRequestId.get(requestId) ?? [];
    const parentRequest = parentRequestsByRequestId?.get(requestId);
    const viewedAgentIds = parentRequest
      ? new Set(
          (parentRequest.viewedBy?.grantAccessAgents ?? []).map(id =>
            id.toString(),
          ),
        )
      : null;

    for (const record of requestRecords) {
      if (!record.agentId)
        continue;
      if (record.representation_type === "owner_representation")
        continue;
      if (
        excludedAgentId && record.agentId?.toString() === excludedAgentId
      ) {
        continue;
      }
      if (!["free", "paid", "approved"].includes(String(record.status))) {
        continue;
      }
      // Orphan guard (best-effort: skipped when parent request isn't provided)
      if (
        viewedAgentIds
        && !viewedAgentIds.has(record.agentId.toString())
      ) {
        continue;
      }

      matchedRecordByRequestId.set(requestId, record);
      break; // first qualifying record wins (oldest, since repo is ascending)
    }
  }

  const matchedAgentIds = Array.from(
    new Set(
      Array.from(matchedRecordByRequestId.values())
        .map(record => record.agentId?.toString())
        .filter((agentId): agentId is string => Boolean(agentId)),
    ),
  );
  const matchedAgentUsers = await dependencies.userRepository.findByIds(
    matchedAgentIds,
    "fullName email",
  );
  const userById = new Map(
    matchedAgentUsers.map((user: any) => [user._id?.toString(), user]),
  );

  for (const [requestId, record] of matchedRecordByRequestId.entries()) {
    const agentId = record.agentId?.toString();
    const user = agentId ? userById.get(agentId) : null;

    matchedAgentByRequestId.set(
      requestId,
      user
        ? {
            agentId,
            fullName: user.fullName || user.email || "",
          }
        : null,
    );
  }

  return matchedAgentByRequestId;
}
