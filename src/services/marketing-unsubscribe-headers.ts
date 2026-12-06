import { createMarketingUnsubscribeToken } from "@/modules/renter/marketing-unsubscribe";

/** Preparation for approved Postmark self-managed Broadcast mode only. */
export function marketingUnsubscribeHeaders(renterId: string): Record<string, string> {
  if (process.env.POSTMARK_MARKETING_UNSUBSCRIBE_MODE !== "custom")
    throw new Error("Marketing custom unsubscribe mode is not configured");
  const configured = process.env.MARKETING_UNSUBSCRIBE_ONE_CLICK_URL;
  if (!configured) 
    throw new Error("Marketing one-click URL is not configured");
  const url = new URL(configured);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
    || /[\r\n<>]/.test(configured)) {
    throw new Error("Marketing one-click URL is invalid");
  }
  url.searchParams.set("token", createMarketingUnsubscribeToken(renterId));
  return {
    "List-Unsubscribe": `<${url.href}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
