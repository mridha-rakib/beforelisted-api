import { Types } from "mongoose";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

import { BadRequestException, ConflictException } from "@/utils/app-error.utils";

import { RenterModel } from "./renter.model.js";

const audience = "beforelisted-marketing-unsubscribe";

function signingSecret(): string {
  const secret = process.env.MARKETING_UNSUBSCRIBE_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("Marketing unsubscribe signing is not configured");
  return secret;
}

/** The link is scoped to opting out and uses a separate encryption secret. */
export function createMarketingUnsubscribeToken(renterId: string): string {
  if (!Types.ObjectId.isValid(renterId))
    throw new Error("Invalid renter identifier");
  const key = createHash("sha256").update(signingSecret()).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(audience));
  const encrypted = Buffer.concat([cipher.update(renterId, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function createMarketingUnsubscribeLink(renterId: string): string {
  const token = createMarketingUnsubscribeToken(renterId);
  const configuredUrl = process.env.MARKETING_UNSUBSCRIBE_PAGE_URL;
  if (!configuredUrl)
    throw new Error("Marketing unsubscribe page is not configured");
  const url = new URL(configuredUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("Marketing unsubscribe page URL is invalid");
  url.hash = new URLSearchParams({ token }).toString();
  return url.toString();
}

export async function unsubscribeFromMarketing(token: string): Promise<void> {
  const secret = signingSecret();
  let renterId: string;
  try {
    if (!/^[\w-]+$/.test(token)) 
      throw new Error("Invalid token");
    const data = Buffer.from(token, "base64url");
    if (data.length !== 52 || data.toString("base64url") !== token) 
      throw new Error("Invalid token");
    const decipher = createDecipheriv("aes-256-gcm", createHash("sha256").update(secret).digest(), data.subarray(0, 12));
    decipher.setAAD(Buffer.from(audience));
    decipher.setAuthTag(data.subarray(12, 28));
    renterId = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
    if (!/^[a-f\d]{24}$/i.test(renterId))
      throw new Error("Invalid token");
  }
  catch {
    throw new BadRequestException("Invalid unsubscribe link");
  }

  // A repeated renter unsubscribe leaves the original timestamp intact.
  await RenterModel.updateOne(
    { _id: renterId, isDeleted: false, $nor: [{ marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter" }] },
    { $set: { marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Renter", marketing_unsubscribed_date: new Date() } },
  );
}

export async function adminUnsubscribeFromMarketing(renterId: string): Promise<void> {
  if (!/^[a-f\d]{24}$/i.test(renterId))
    throw new BadRequestException("Invalid renter identifier");
  const result = await RenterModel.updateOne(
    {
      _id: renterId,
      isDeleted: false,
      marketing_unsubscribed_source: { $ne: "Renter" },
      $or: [{ marketing_emails: "Active" }, { marketing_emails: { $exists: false } }],
    },
    { $set: { marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Admin", marketing_unsubscribed_date: new Date() } },
  );
  if (!result.modifiedCount)
    throw new ConflictException("Marketing preference could not be updated");
}

export async function adminReactivateMarketing(renterId: string): Promise<void> {
  if (!/^[a-f\d]{24}$/i.test(renterId))
    throw new BadRequestException("Invalid renter identifier");
  const result = await RenterModel.updateOne(
    { _id: renterId, isDeleted: false, marketing_emails: "Unsubscribed", marketing_unsubscribed_source: "Admin" },
    { $set: { marketing_emails: "Active" }, $unset: { marketing_unsubscribed_source: "", marketing_unsubscribed_date: "" } },
  );
  if (!result.modifiedCount)
    throw new ConflictException("Marketing preference could not be updated");
}
