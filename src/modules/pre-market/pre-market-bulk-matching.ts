/** Sequential operation order, first identity wins, failures remain per request. */
export async function matchRequestsSequentially(
  requestIds: string[], 
  match: (requestId: string) => Promise<unknown>,
): Promise<{ matched: Array<{ requestId: string; result: unknown }>; failed: Array<{ requestId: string; message: string }> }> {
  const matched: Array<{ requestId: string; result: unknown }> = [];
  const failed: Array<{ requestId: string; message: string }> = [];
  for (const requestId of new Set(requestIds.filter(Boolean))) {
    try {
      matched.push({ requestId, result: await match(requestId) });
    }
    catch (error) { failed.push({ requestId, message: error instanceof Error ? error.message : "Unable to match this request" }); }
  }
  return { matched, failed };
}
