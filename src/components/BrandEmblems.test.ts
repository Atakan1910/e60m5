import { describe, expect, it } from 'vitest';
import { BMW_FLEET } from '../config/bmwFleet';
import {
  BRAND_COUNTRY_THEMES,
  SHOWROOM_BRAND_GROUPS,
  getBrandCountryTheme,
  getShowroomBrandKey,
} from './BrandEmblems';

describe('Brand Country Flag Themes', () => {
  it('maps every brand to its correct country code and 3 flag stripe colors', () => {
    expect(getBrandCountryTheme('bmw').countryCode).toBe('DE');
    expect(getBrandCountryTheme('mercedes').countryCode).toBe('DE');
    expect(getBrandCountryTheme('audi').countryCode).toBe('DE');
    expect(getBrandCountryTheme('porsche').countryCode).toBe('DE');
    expect(getBrandCountryTheme('vw').countryCode).toBe('DE');

    expect(getBrandCountryTheme('tofas').countryCode).toBe('TR');
    expect(getBrandCountryTheme('tofas').stripes).toEqual(['#e30a17', '#ffffff', '#e30a17']);

    expect(getBrandCountryTheme('jdm').countryCode).toBe('JP');
    expect(getBrandCountryTheme('renault').countryCode).toBe('FR');
    expect(getBrandCountryTheme('bugatti').countryCode).toBe('FR');
    expect(getBrandCountryTheme('ferrari').countryCode).toBe('IT');
    expect(getBrandCountryTheme('lambo').countryCode).toBe('IT');
    expect(getBrandCountryTheme('muscle').countryCode).toBe('US');
  });

  it('assigns a complete country theme to every car in the fleet and every showroom brand group', () => {
    for (const group of SHOWROOM_BRAND_GROUPS) {
      expect(group.country).toBe(BRAND_COUNTRY_THEMES[group.id]);
      expect(group.country.stripes).toHaveLength(3);
      expect(group.country.ribbonBg).toContain('linear-gradient');
    }

    for (const car of BMW_FLEET) {
      const theme = getBrandCountryTheme(getShowroomBrandKey(car));
      expect(theme.countryLabel.length).toBeGreaterThan(0);
      expect(theme.border).toMatch(/^#/);
    }
  });
});
