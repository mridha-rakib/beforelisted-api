import type { Types } from "mongoose";

import mongoose, { Schema } from "mongoose";

export interface LeaseRenewalEvent {
  renterId: Types.ObjectId;
  cycle: number;
  dueAt: Date;
  status: "processing" | "skipped" | "blocked" | "accepted" | "uncertain" | "failed" | "suppressed";
  reason?: string;
  messageId?: string;
  updatedAt: Date;
}

const schema = new Schema<LeaseRenewalEvent>({
  renterId: { type: Schema.Types.ObjectId, required: true },
  cycle: { type: Number, required: true, min: 1 },
  dueAt: { type: Date, required: true },
  status: { type: String, required: true, enum: ["processing", "skipped", "blocked", "accepted", "uncertain", "failed", "suppressed"] },
  reason: { type: String },
  messageId: { type: String },
  updatedAt: { type: Date, required: true },
}, { collection: "lease_renewal_events" });
schema.index({ renterId: 1, cycle: 1 }, { unique: true });
export const LeaseRenewalEventModel = mongoose.model<LeaseRenewalEvent>("LeaseRenewalEvent", schema);
