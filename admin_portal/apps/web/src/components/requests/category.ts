import type { IrrigationRequest } from "@/types/domain";

/** NULL category = legacy water request (the column defaults to 'water'). */
export const isTicket = (r: Pick<IrrigationRequest, "request_category">) => r.request_category === "electricity";
