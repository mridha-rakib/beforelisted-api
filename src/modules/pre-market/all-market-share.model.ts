import type { Types } from "mongoose";

import mongoose, { Schema } from "mongoose";

export interface AllMarketShare {
  requestId: Types.ObjectId;
  agentId: Types.ObjectId;
  eventId: string;
  sharedAt: Date;
  notes: string;
  origin?: "agent_confirmed" | "system_unmatch";
  notificationStatus: "pending" | "sending" | "dispatch_returned_success" | "unconfirmed" | "suppressed" | "no_recipients" | "not_dispatched";
}

const schema = new Schema<AllMarketShare>({
  requestId: { type: Schema.Types.ObjectId, required: true, index: true },
  agentId: { type: Schema.Types.ObjectId, required: true },
  eventId: { type: String, required: true, unique: true },
  sharedAt: { type: Date, required: true },
  origin: { type: String, enum: ["agent_confirmed", "system_unmatch"] },
  notes: { type: String, maxlength: 350, default: "" },
  notificationStatus: { type: String, required: true, enum: ["pending", "sending", "dispatch_returned_success", "unconfirmed", "suppressed", "no_recipients", "not_dispatched"] },
}, { collection: "all_market_shares" });

export const AllMarketShareModel = mongoose.model<AllMarketShare>("AllMarketShare", schema);
