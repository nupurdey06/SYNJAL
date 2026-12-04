import { z } from "zod";

export const ProfileSchema = z
  .object({
    id: z.string().min(1),
    email: z.string().nullable(),
    fullName: z.string().min(1),
    role: z.string().min(1),
    permissions: z.array(z.string()),
    districtId: z.string().nullable(),
  })
  .passthrough();

export const DashboardSummarySchema = z
  .object({
    scope: z.enum(["all", "district"]),
    farmers: z.number(),
    schemes: z.number(),
    pumps: z.number(),
    requests: z.number(),
    requestsAwaitingReview: z.number(),
  })
  .passthrough();

export const DistrictRollupSchema = z
  .object({
    districtId: z.string(),
    name: z.string(),
    schemes: z.number(),
    pumps: z.number(),
    farmers: z.number(),
    requests: z.number(),
    openRequests: z.number(),
    escalatedL1: z.number(),
    escalatedL2: z.number(),
  })
  .passthrough();

export const DistrictsDashboardSchema = z
  .object({
    basis: z.string(),
    totals: z.object({
      districts: z.number(),
      schemes: z.number(),
      pumps: z.number(),
      farmers: z.number(),
      requests: z.number(),
      openRequests: z.number(),
      escalatedL1: z.number(),
      escalatedL2: z.number(),
    }),
    districts: z.array(DistrictRollupSchema),
  })
  .passthrough();

export const IrrigationRequestSchema = z
  .object({
    id: z.string().min(1),
    farmer_id: z.string().nullable(),
    farmer_name: z.string(),
    scheme_id: z.string().nullable(),
    crop_name: z.string(),
    crop_stage: z.string(),
    requested_hours: z.number(),
    estimated_volume_litres: z.number(),
    urgency: z.string(),
    status: z.string(),
  })
  .passthrough();

export function parseBoundary<T>(schema: z.ZodType<T>, data: unknown, label: string): T {
  const res = schema.safeParse(data);
  if (!res.success) {
    throw new Error(`Unexpected ${label} response shape from API.`);
  }
  return res.data;
}
