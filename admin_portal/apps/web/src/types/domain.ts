export interface Profile {
  id: string;
  email: string | null;
  fullName: string;
  role: string;
  permissions: string[];
  districtId: string | null;
}

export interface District {
  id: string;
  name: string;
  odia_name?: string | null;
}

export interface Scheme {
  id: string;
  code: string;
  name: string;
  district_id: string | null;
  source_river_canal: string;
  installed_capacity_kw: number;
  discharge_capacity_lps: number;
  command_area_hectares: number;
  total_pumps: number;
}

export interface Pump {
  id: string;
  scheme_id: string | null;
  name: string;
  rating_kw: number;
  flow_rate_lps: number;
  head_meters: number;
  status: string;
}

export interface Telemetry {
  id: number;
  timestamp: string;
  status: string;
  power_kw: number;
  flow_rate_lps: number;
  delivery_pressure_bar: number;
  motor_temp_celsius: number;
  cumulative_energy_kwh: number;
  dataOrigin: "SIMULATED" | "MEASURED" | "UNSPECIFIED";
}

export interface FarmerListItem {
  id: string;
  farmer_id: string;
  full_name: string;
  mobile: string;
  district_name: string | null;
  block_name: string | null;
  village: string;
  scheme_name: string | null;
  verification_status: string;
}

export interface FarmerDetail {
  farmer: FarmerListItem & { email: string | null; address: string; gram_panchayat: string };
  farms: { id: string; name: string; total_area_acres: number; village: string }[];
  crops: { id: string; crop_name: string; season: string; current_stage_name: string; active: boolean | null }[];
  requests: { id: string; crop_name: string; requested_hours: number; status: string; submitted_at: string | null; request_category?: string | null }[];
}

export interface RequestLocation {
  district: string | null;
  block: string | null;
  village: string | null;
  address: string | null;
}

export interface IrrigationRequest {
  id: string;
  farmer_id: string | null;
  farmer_name: string;
  scheme_id: string | null;
  crop_name: string;
  crop_stage: string;
  requested_hours: number;
  estimated_volume_litres: number;
  urgency: string;
  notes: string | null;
  status: string;
  submitted_at: string | null;
  officer_name: string | null;
  reviewed_at: string | null;
  decision_reason: string | null;
  allocated_hours: number | null;
  allocated_volume_litres: number | null;
  request_category?: string | null;
  appeal_details?: string | null;
  review_note?: string | null;
  escalation_level?: number | null;
  escalated_to_role?: string | null;
  escalated_at?: string | null;
  sla_l1_due_at?: string | null;
  sla_l2_due_at?: string | null;
  workflow_stage?: string | null;
  assigned_dm_id?: string | null;
  assigned_officer_id?: string | null;
  location?: RequestLocation;
  sector_role?: string | null;
  executed_at?: string | null;
  execution_notes?: string | null;
  verified_at?: string | null;
}

export interface WorkflowEvent {
  id: string;
  action: string;
  from_stage: string | null;
  to_stage: string | null;
  actor_name: string;
  actor_role: string;
  note: string | null;
  subject?: string | null;
  created_at: string;
}

export interface AssignableOfficial {
  id: string;
  full_name: string;
  email: string | null;
  role: string;
  districtId: string;
  districtName: string;
}

export interface WaterAudit {
  id: string;
  scheme_id: string | null;
  period_start: string;
  period_end: string;
  water_pumped_litres: number;
  water_delivered_litres: number;
  unaccounted_water_litres: number;
  energy_consumed_kwh: number;
  electricity_cost_inr: number;
  energy_intensity_kwh_per_1000l: number;
  loss_percentage: number;
  audit_classification: string;
}

export interface WaterAllocation {
  schemeId: string;
  approvedRequests: number;
  allocatedHours: number;
  allocatedVolumeLitres: number;
  nameplateCapacityLitres: number | null;
  allocatedShareOfNameplate: number | null;
  basis: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actor_user_id?: string;
  actor_name: string;
  actor_role: string;
  action: string;
  target_entity: string;
  target_id: string;
  district_id?: string | null;
  ip_address?: string | null;
  correlation_id?: string | null;
  details: Record<string, unknown> | null;
}

export interface DashboardSummary {
  scope: "all" | "district";
  farmers: number;
  schemes: number;
  pumps: number;
  requests: number;
  requestsAwaitingReview: number;
}

export interface Authority {
  id: string;
  auth_user_id?: string;
  email: string | null;
  full_name: string;
  role: string;
  district_id: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface EscalatedRequest {
  id: string;
  farmer_id: string | null;
  farmer_name: string;
  scheme_id: string | null;
  status: string;
  submitted_at: string | null;
  escalation_level: number;
  escalated_to_role: string | null;
  escalated_at: string | null;
  sla_l1_due_at: string | null;
  sla_l2_due_at: string | null;
}

export interface DistrictRollup {
  districtId: string;
  name: string;
  schemes: number;
  pumps: number;
  farmers: number;
  requests: number;
  openRequests: number;
  escalatedL1: number;
  escalatedL2: number;
}

export interface DistrictsDashboard {
  basis: string;
  totals: {
    districts: number;
    schemes: number;
    pumps: number;
    farmers: number;
    requests: number;
    openRequests: number;
    escalatedL1: number;
    escalatedL2: number;
  };
  districts: DistrictRollup[];
}

export interface ReportSummary {
  basis: string;
  truncated: boolean;
  requests: {
    total: number;
    byCategory?: { water: number; electricity: number };
    byStatus: Record<string, number>;
    decided: number;
    approvalRate: number | null;
    avgHoursToDecision: number | null;
    escalated: number;
  };
  allocation: {
    approvedRequests: number;
    allocatedHours: number;
    allocatedVolumeLitres: number;
  };
  waterEnergy: {
    audits: number;
    waterPumpedLitres: number;
    waterDeliveredLitres: number;
    energyKwh: number;
    energyIntensityKwhPer1000L: number | null;
    lossPercent: number | null;
    skippedInvalidAudits: number;
  };
}

export interface SchedulerSlot {
  requestId: string;
  pumpId: string;
  startMinute: number;
  endMinute: number;
}

export interface SchedulerProposal {
  schemeId: string;
  date: string;
  basis: string;
  pumps: { id: string; name: string }[];
  requests: number;
  slots: SchedulerSlot[];
  unscheduled: { requestId: string; reason: string }[];
}

export interface SavedScheduleSlot {
  id: string;
  request_id: string;
  pump_id: string;
  start_minute: number;
  end_minute: number;
}
