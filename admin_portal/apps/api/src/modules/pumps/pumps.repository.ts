import { supabaseAdmin } from '../../lib/supabase.js';

export interface PumpRow {
  id: string; scheme_id: string | null; name: string; rating_kw: number; flow_rate_lps: number; head_meters: number; status: string;
}
export interface TelemetryRow {
  id: number; pump_id: string; timestamp: string; status: string; current_amps: number; voltage_volts: number; power_kw: number;
  flow_rate_lps: number; delivery_pressure_bar: number; motor_temp_celsius: number; vibration_mm_sec: number;
  cumulative_energy_kwh: number; is_simulated: boolean | null;
}

export const pumpsRepository = {
  async listByScheme(schemeId: string): Promise<PumpRow[]> {
    const { data, error } = await supabaseAdmin.from('pumps').select('*').eq('scheme_id', schemeId);
    if (error) throw error;
    return (data ?? []) as PumpRow[];
  },

  async list(schemeIds: string[] | null, range: { from: number; to: number }) {
    let q = supabaseAdmin.from('pumps').select('*', { count: 'exact' });
    if (schemeIds) q = q.in('scheme_id', schemeIds);
    const { data, error, count } = await q.order('name').range(range.from, range.to);
    if (error) throw error;
    return { rows: (data ?? []) as PumpRow[], total: count };
  },

  async findById(id: string): Promise<PumpRow | null> {
    const { data, error } = await supabaseAdmin.from('pumps').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return (data as PumpRow | null) ?? null;
  },

  async latestTelemetry(pumpId: string, limit: number): Promise<TelemetryRow[]> {
    const { data, error } = await supabaseAdmin
      .from('pump_telemetry').select('*').eq('pump_id', pumpId).order('timestamp', { ascending: false }).limit(limit);
    if (error) throw error;
    return (data ?? []) as TelemetryRow[];
  },
};
