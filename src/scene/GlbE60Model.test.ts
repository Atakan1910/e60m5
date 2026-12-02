import { describe, expect, it } from 'vitest';
import { classifyMeshRole } from './GlbE60Model';

describe('GLB E60 Auto-Rig Mesh Classifier', () => {
  it('detects exact body paint material without painting black trims under body nodes', () => {
    expect(classifyMeshRole('bmw_m5_09_lod0_body_body__body_0', 'body')).toBe('paint');
    expect(classifyMeshRole('bmw_m5_09_lod0_body_black__black_0', 'black')).toBe('other');
    expect(classifyMeshRole('bmw_m5_09_lod0_body_chrome__chrome_0', 'chrome')).toBe('other');
  });

  it('classifies xenon, tail lights, passive US bumper amber reflector, wheels, gauges, glass, and tires', () => {
    expect(classifyMeshRole('bmw_m5_09_lod0_headlightL', 'head_light')).toBe('xenon');
    expect(classifyMeshRole('bmw_m5_09_lod0_taillightL', 'tail_light_lod0')).toBe('taillight');
    expect(classifyMeshRole('bmw_m5_09_lod0_bumperFa', 'detail_glass_amber')).toBe('reflector_amber');
    expect(classifyMeshRole('bmw_m5_09_wheel', 'outer_rim')).toBe('wheel');
    expect(classifyMeshRole('bmw_m5_09_interior', 'gauge_emissive')).toBe('gauge');
    expect(classifyMeshRole('bmw_m5_09_cockpit_glassF', 'window')).toBe('glass');
    expect(classifyMeshRole('bmw_m5_09_wheel', 'tire')).toBe('tire');
  });
});
