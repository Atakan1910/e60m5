import { beforeEach, describe, expect, it } from 'vitest';
import { PAINT_OPTIONS } from '../config/e60Config';
import {
  areAnyDoorsOpen,
  clampRideHeightMm,
  computeRadarFine,
  sanitizeHexColor,
  useConfiguratorStore,
} from './useConfiguratorStore';

describe('E60 M5 Configurator Store', () => {
  beforeEach(() => {
    useConfiguratorStore.setState({
      paintId: 'siyah',
      wheelId: 'style166',
      nightMode: true,
      angelEyesOn: true,
      angelEyesColor: '#e8f4ff',
      headlightsOn: false,
      signalMode: 'off',
      hoodOpen: false,
      trunkOpen: false,
      doors: {
        frontLeft: false,
        frontRight: false,
        rearLeft: false,
        rearRight: false,
      },
      cameraView: 'hero',
      showroomTour: false,
      engineRunning: false,
      revving: false,
      rpm: 0,
      volume: 0.72,
    });
  });

  it('exposes exactly the 4 requested paint options (siyah, bordo, lacivert, beyaz)', () => {
    expect(PAINT_OPTIONS.map((p) => p.id)).toEqual(['siyah', 'bordo', 'lacivert', 'beyaz']);
  });

  it('sanitizes custom Angel Eyes hex colors and enables Angel Eyes on color change', () => {
    useConfiguratorStore.getState().setAngelEyesOn(false);
    useConfiguratorStore.getState().setAngelEyesColor('#FF1E3C');
    const state = useConfiguratorStore.getState();
    expect(state.angelEyesColor).toBe('#ff1e3c');
    expect(state.angelEyesOn).toBe(true);

    expect(sanitizeHexColor('not-a-hex', '#e8f4ff')).toBe('#e8f4ff');
  });

  it('toggles turn signals cleanly and switches between left, right, and hazard', () => {
    const store = useConfiguratorStore.getState();
    store.setSignalMode('left');
    expect(useConfiguratorStore.getState().signalMode).toBe('left');

    // Pressing active signal again turns it off
    store.setSignalMode('left');
    expect(useConfiguratorStore.getState().signalMode).toBe('off');

    store.setSignalMode('hazard');
    expect(useConfiguratorStore.getState().signalMode).toBe('hazard');
  });

  it('opens hood/trunk with smart camera focus and toggles individual or all doors', () => {
    const store = useConfiguratorStore.getState();
    store.toggleHood();
    expect(useConfiguratorStore.getState().hoodOpen).toBe(true);
    expect(useConfiguratorStore.getState().cameraView).toBe('engine');

    store.toggleTrunk();
    expect(useConfiguratorStore.getState().trunkOpen).toBe(true);
    expect(useConfiguratorStore.getState().cameraView).toBe('rear');

    store.toggleDoor('frontLeft');
    expect(areAnyDoorsOpen(useConfiguratorStore.getState().doors)).toBe(true);

    store.toggleAllDoors();
    expect(areAnyDoorsOpen(useConfiguratorStore.getState().doors)).toBe(false);

    store.toggleAllDoors();
    const { doors } = useConfiguratorStore.getState();
    expect(doors.frontLeft && doors.frontRight && doors.rearLeft && doors.rearRight).toBe(true);

    store.closeAllPanels();
    expect(useConfiguratorStore.getState().hoodOpen).toBe(false);
    expect(useConfiguratorStore.getState().trunkOpen).toBe(false);
    expect(areAnyDoorsOpen(useConfiguratorStore.getState().doors)).toBe(false);
  });

  it('prevents revving when engine is off and resets rpm when stopped', () => {
    const store = useConfiguratorStore.getState();
    store.setRevving(true);
    expect(useConfiguratorStore.getState().revving).toBe(false);

    store.setEngineRunning(true);
    expect(useConfiguratorStore.getState().rpm).toBe(850);
    store.setRevving(true);
    expect(useConfiguratorStore.getState().revving).toBe(true);

    store.setEngineRunning(false);
    expect(useConfiguratorStore.getState().revving).toBe(false);
    expect(useConfiguratorStore.getState().rpm).toBe(0);
  });

  it('clamps air suspension ride height between -80mm and 0mm and toggles cabin seats cleanly', () => {
    const store = useConfiguratorStore.getState();
    store.setRideHeightMm(-120);
    expect(useConfiguratorStore.getState().rideHeightMm).toBe(-80);
    store.setRideHeightMm(25);
    expect(useConfiguratorStore.getState().rideHeightMm).toBe(0);
    store.setRideHeightMm(-55);
    expect(useConfiguratorStore.getState().rideHeightMm).toBe(-55);
    expect(clampRideHeightMm(Number.NaN)).toBe(0);

    store.setSeatedSeat('driver');
    expect(useConfiguratorStore.getState().seatedSeat).toBe('driver');
    // Clicking the active seat exits back to exterior view
    store.setSeatedSeat('driver');
    expect(useConfiguratorStore.getState().seatedSeat).toBe('none');

    store.setSeatedSeat('rearRight');
    expect(useConfiguratorStore.getState().seatedSeat).toBe('rearRight');
    store.setCameraView('hero');
    expect(useConfiguratorStore.getState().seatedSeat).toBe('none');
  });

  it('handles venues, weather, and driving modes cleanly', () => {
    const store = useConfiguratorStore.getState();

    store.setDrivingMode('highway');
    expect(useConfiguratorStore.getState().venueId).toBe('highway');
    expect(useConfiguratorStore.getState().nightMode).toBe(true);
    expect(useConfiguratorStore.getState().engineRunning).toBe(true);
    expect(useConfiguratorStore.getState().speedKmh).toBe(10);
    expect(useConfiguratorStore.getState().gear).toBe(1);

    store.setBraking(true);
    expect(useConfiguratorStore.getState().braking).toBe(true);
    store.setSteerDir(1);
    expect(useConfiguratorStore.getState().steerDir).toBe(1);
    store.setSteerDir(-1);
    expect(useConfiguratorStore.getState().steerDir).toBe(-1);

    // Highway crash & instant restart cycle
    const prevNonce = useConfiguratorStore.getState().highwayResetNonce;
    store.triggerCrash({
      impactSpeedKmh: 196,
      vehicleLabel: 'Kargo Kamyonu',
      maxSpeedKmh: 245,
      distanceKm: 1.84,
    });
    expect(useConfiguratorStore.getState().crashed).toBe(true);
    expect(useConfiguratorStore.getState().crashInfo?.impactSpeedKmh).toBe(196);
    expect(useConfiguratorStore.getState().signalMode).toBe('hazard');
    expect(useConfiguratorStore.getState().engineRunning).toBe(false);

    store.restartHighway();
    expect(useConfiguratorStore.getState().crashed).toBe(false);
    expect(useConfiguratorStore.getState().crashInfo).toBeNull();
    expect(useConfiguratorStore.getState().speedKmh).toBe(10);
    expect(useConfiguratorStore.getState().gear).toBe(1);
    expect(useConfiguratorStore.getState().engineRunning).toBe(true);
    expect(useConfiguratorStore.getState().signalMode).toBe('off');
    expect(useConfiguratorStore.getState().highwayResetNonce).toBe(prevNonce + 1);

    store.setDrivingMode('dyno');
    expect(useConfiguratorStore.getState().venueId).toBe('dyno');
    expect(useConfiguratorStore.getState().drivingMode).toBe('dyno');
    expect(useConfiguratorStore.getState().speedKmh).toBe(0);
    expect(useConfiguratorStore.getState().braking).toBe(false);
    expect(useConfiguratorStore.getState().steerDir).toBe(0);

    store.setVenueId('studio');
    expect(useConfiguratorStore.getState().drivingMode).toBe('static');
    expect(useConfiguratorStore.getState().nightMode).toBe(false);

    store.setWeatherMode('rain');
    expect(useConfiguratorStore.getState().weatherMode).toBe('rain');
    store.setWeatherMode('snow');
    expect(useConfiguratorStore.getState().weatherMode).toBe('snow');

    // Reset back to clean defaults
    store.setVenueId('borusan');
    store.setWeatherMode('clear');
  });

  it('computes Turkish EDS radar speeding fines accurately and tracks/resets tickets', () => {
    expect(computeRadarFine(128)).toBeNull();
    expect(computeRadarFine(130)).toBeNull();
    expect(computeRadarFine(148)?.fineTl).toBe(2167);
    expect(computeRadarFine(182)?.fineTl).toBe(4512);
    expect(computeRadarFine(220)?.fineTl).toBe(9267);

    const store = useConfiguratorStore.getState();
    store.setDrivingMode('highway');
    store.issueRadarTicket(125, 'BMW E60 M5', 140);
    expect(useConfiguratorStore.getState().radarTicketCount).toBe(0);

    store.issueRadarTicket(192, 'BMW E60 M5', 320);
    const s1 = useConfiguratorStore.getState();
    expect(s1.radarTicketCount).toBe(1);
    expect(s1.totalFineTl).toBe(4512);
    expect(s1.activeRadarTicket?.excessKmh).toBe(62);
    expect(s1.activeRadarTicket?.ticketCode).toBe('EDS-0001');

    store.dismissRadarTicket();
    expect(useConfiguratorStore.getState().activeRadarTicket).toBeNull();

    store.restartHighway();
    expect(useConfiguratorStore.getState().radarTicketCount).toBe(0);
    expect(useConfiguratorStore.getState().totalFineTl).toBe(0);
    store.setVenueId('borusan');
  });
});
