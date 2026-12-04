import { describe, expect, it } from 'vitest';
import { energyIntensity, lossPercent } from '../src/common/metrics.js';
import { buildPlan } from '../src/modules/scheduler/planner.js';

describe('metrics', () => {
  it('applies the specified formulas', () => {
    expect(energyIntensity(50, 100000)).toBeCloseTo(0.5);
    expect(lossPercent(1000, 800)).toBeCloseTo(20);
  });
  it('returns null for zero denominators and inconsistent data instead of inventing a number', () => {
    expect(energyIntensity(10, 0)).toBeNull();
    expect(energyIntensity(-1, 100)).toBeNull();
    expect(energyIntensity(NaN, 100)).toBeNull();
    expect(lossPercent(0, 0)).toBeNull();
    expect(lossPercent(100, 120)).toBeNull();
  });
});

const req = (id: string, hours: number, urgency = 'routine', at = '2026-12-01T00:00:00Z') => ({ id, farmer_name: id, urgency, submitted_at: at, allocated_hours: hours, allocated_volume_litres: null });
describe('buildPlan', () => {
  const pumps = [{ id: 'p1', name: 'P1', flow_rate_lps: 10 }, { id: 'p2', name: 'P2', flow_rate_lps: 10 }];
  it('orders by urgency then submission, packs on the earliest-free pump, never overlaps', () => {
    const plan = buildPlan(pumps, [req('low', 2, 'routine', '2026-12-02T00:00:00Z'), req('crit', 3, 'critical'), req('med', 2, 'urgent')]);
    expect(plan.slots.map((s) => s.requestId)).toEqual(['crit', 'med', 'low']);
    expect(plan.slots[0]).toMatchObject({ pumpId: 'p1', startMinute: 360, endMinute: 540 });
    expect(plan.slots[1]).toMatchObject({ pumpId: 'p2', startMinute: 360 });
    expect(plan.slots[2]).toMatchObject({ pumpId: 'p2', startMinute: 480 });
  });
  it('is deterministic', () => {
    const rs = [req('a', 2), req('b', 2), req('c', 2)];
    expect(buildPlan(pumps, rs)).toEqual(buildPlan(pumps, [...rs].reverse()));
  });
  it('reports what it cannot place', () => {
    expect(buildPlan([], [req('a', 1)]).unscheduled).toEqual([{ requestId: 'a', reason: 'NO_PUMP_AVAILABLE' }]);
    expect(buildPlan(pumps, [req('big', 17)]).unscheduled[0]!.reason).toBe('EXCEEDS_DAY_WINDOW');
    expect(buildPlan(pumps, [req('zero', 0)]).unscheduled[0]!.reason).toBe('INVALID_HOURS');
  });
  it('never exceeds the day window', () => {
    const plan = buildPlan([pumps[0]!], [req('a', 8), req('b', 8), req('c', 1)]);
    expect(plan.slots.every((s) => s.endMinute <= 22 * 60)).toBe(true);
    expect(plan.unscheduled.map((u) => u.requestId)).toEqual(['c']);
  });
});
