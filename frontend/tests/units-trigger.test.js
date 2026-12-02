import { describe, expect, it } from 'vitest';
import { FROM_FILE_UNIT, isVoltageOrTrigger, unitOrigin } from '../src/utils/units';

describe('trigger / voltage channels in the peak table', () => {
  it('voltage units and trigger roles are not ticked by default', () => {
    expect(isVoltageOrTrigger({}, 'v')).toBe(true);
    expect(isVoltageOrTrigger({}, 'mv')).toBe(true);
    expect(isVoltageOrTrigger({ role: 'trigger' }, 'raw')).toBe(true);
  });

  it('pressure channels are ticked by default', () => {
    expect(isVoltageOrTrigger({ role: 'pressure' }, 'bar')).toBe(false);
    expect(isVoltageOrTrigger({}, 'kpa')).toBe(false);
    expect(isVoltageOrTrigger({ role: 'signal' }, 'raw')).toBe(false);
  });
});

describe('where a channel unit comes from (F19)', () => {
  const assumed = { unit: 'V', unitSource: 'assumed', unitReason: 'No unit in the file; V assumed because the channel name contains "trig".' };

  it('marks an assumed unit and gives the reason', () => {
    const origin = unitOrigin(assumed, FROM_FILE_UNIT);
    expect(origin.kind).toBe('assumed');
    expect(origin.label).toBe('unit assumed');
    expect(origin.title).toContain('"trig"');
  });

  it('marks a channel without unit, and shows nothing for a unit from the file', () => {
    expect(unitOrigin({ unit: 'raw', unitSource: 'unknown' }).kind).toBe('unknown');
    const fromFile = unitOrigin({ unit: 'bar', unitSource: 'file header', unitReason: 'Unit stated in the file.' });
    expect(fromFile.kind).toBe('file');
    expect(fromFile.label).toBe('');
    expect(unitOrigin({ unit: 'ppm', unitSource: 'BGA Conc*_TC column (ppm)' }).kind).toBe('file');
  });

  it("says when the user chose the unit, and what was detected", () => {
    const origin = unitOrigin(assumed, 'bar');
    expect(origin.kind).toBe('override');
    expect(origin.title).toContain('You set this channel to bar. Detected: V.');
  });
});

