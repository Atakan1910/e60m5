import { beforeEach, describe, expect, it } from 'vitest';
import { PAINT_OPTIONS } from '../config/e60Config';
import {
  DRIVE_CAMERA_ORDER,
  areAnyDoorsOpen,
  clampRideHeightMm,
  computeRadarFine,
  getDriveCameraLabel,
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
      volume: 0.3,
    });
  });

  it('defaults initial audio volume to 10% (0.1) gentle startup level', () => {
    const initial = useConfiguratorStore.getInitialState();
    expect(initial.volume).toBe(0.1);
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

  it('activates scenic sunny clear daytime weather automatically on mountain trail venue and driving mode', () => {
    const store = useConfiguratorStore.getState();
    store.setWeatherMode('rain');
    useConfiguratorStore.setState({ nightMode: true, headlightsOn: true });

    store.setVenueId('mountain');
    const st = useConfiguratorStore.getState();
    expect(st.venueId).toBe('mountain');
    expect(st.drivingMode).toBe('mountain');
    expect(st.nightMode).toBe(false);
    expect(st.weatherMode).toBe('clear');
    expect(st.headlightsOn).toBe(false);
    expect(st.engineRunning).toBe(true);
    expect(st.speedKmh).toBe(10);
    expect(st.gear).toBe(1);

    const prevNonce = st.highwayResetNonce;
    store.restartMountain();
    const afterRestart = useConfiguratorStore.getState();
    expect(afterRestart.drivingMode).toBe('mountain');
    expect(afterRestart.venueId).toBe('mountain');
    expect(afterRestart.nightMode).toBe(false);
    expect(afterRestart.weatherMode).toBe('clear');
    expect(afterRestart.mountainRouteDirection).toBe(1);
    expect(afterRestart.mountainFinished).toBeNull();
    expect(afterRestart.highwayResetNonce).toBe(prevNonce + 1);

    // U-turn reverses direction cleanly between +1 (ascent) and -1 (return descent)
    store.turnAroundMountain();
    expect(useConfiguratorStore.getState().mountainRouteDirection).toBe(-1);
    store.turnAroundMountain();
    expect(useConfiguratorStore.getState().mountainRouteDirection).toBe(1);

    // Reaching summit & turning around update store cleanly
    store.setMountainFinished('summit');
    expect(useConfiguratorStore.getState().mountainFinished).toBe('summit');
    expect(useConfiguratorStore.getState().speedKmh).toBe(0);
    store.turnAroundMountain();
    expect(useConfiguratorStore.getState().mountainFinished).toBeNull();
    expect(useConfiguratorStore.getState().mountainRouteDirection).toBe(-1);

    // Toggle transmission (AT/MT), ABS, TCS, Traffic & Reset-to-Road (R)
    store.toggleTransmissionMode();
    expect(useConfiguratorStore.getState().transmissionMode).toBe('manual');
    store.toggleTransmissionMode();
    expect(useConfiguratorStore.getState().transmissionMode).toBe('auto');

    store.toggleAbs();
    expect(useConfiguratorStore.getState().absEnabled).toBe(false);
    store.toggleAbs();
    expect(useConfiguratorStore.getState().absEnabled).toBe(true);

    store.toggleTcs();
    expect(useConfiguratorStore.getState().tcsEnabled).toBe(false);
    store.toggleTcs();
    expect(useConfiguratorStore.getState().tcsEnabled).toBe(true);

    store.toggleTraffic();
    expect(useConfiguratorStore.getState().trafficEnabled).toBe(false);
    store.toggleTraffic();
    expect(useConfiguratorStore.getState().trafficEnabled).toBe(true);

    store.jumpMountainToMeters(3200);
    expect(useConfiguratorStore.getState().drivingMode).toBe('mountain');
    expect(useConfiguratorStore.getState().mountainRouteDirection).toBe(1);
    expect(useConfiguratorStore.getState().mountainFinished).toBeNull();

    store.resetVehicleToRoad();
    expect(useConfiguratorStore.getState().crashed).toBe(false);

    // Exiting mountain back to static restores Borusan showroom cleanly
    store.setDrivingMode('static');
    expect(useConfiguratorStore.getState().venueId).toBe('borusan');
    expect(useConfiguratorStore.getState().drivingMode).toBe('static');
  });

  it('cycles multi-camera modes (C) cleanly and syncs timeOfDay (noon/sunset/night) with nightMode', () => {
    const store = useConfiguratorStore.getState();

    // Time of Day 3-way sync
    store.setTimeOfDay('noon');
    expect(useConfiguratorStore.getState().timeOfDay).toBe('noon');
    expect(useConfiguratorStore.getState().nightMode).toBe(false);

    store.setTimeOfDay('sunset');
    expect(useConfiguratorStore.getState().timeOfDay).toBe('sunset');
    expect(useConfiguratorStore.getState().nightMode).toBe(false);

    store.setTimeOfDay('night');
    expect(useConfiguratorStore.getState().timeOfDay).toBe('night');
    expect(useConfiguratorStore.getState().nightMode).toBe(true);

    // Multi-camera cycling through all 5 modes
    store.setDriveCameraMode('chase_near');
    const seen: string[] = [useConfiguratorStore.getState().driveCameraMode];
    for (let i = 0; i < DRIVE_CAMERA_ORDER.length - 1; i++) {
      store.cycleDriveCameraMode();
      const cur = useConfiguratorStore.getState();
      seen.push(cur.driveCameraMode);
      expect(getDriveCameraLabel(cur.driveCameraMode).length).toBeGreaterThan(2);
      if (cur.driveCameraMode === 'cockpit') {
        expect(cur.seatedSeat).toBe('driver');
      } else {
        expect(cur.seatedSeat).toBe('none');
      }
    }
    expect(seen).toEqual([...DRIVE_CAMERA_ORDER]);

    // Wraps smoothly back to chase_near
    store.cycleDriveCameraMode();
    expect(useConfiguratorStore.getState().driveCameraMode).toBe('chase_near');
  });

  it('defaults steeringMode to normal (Normal Sürüş) and switches cleanly between normal and drift modes', () => {
    expect(useConfiguratorStore.getInitialState().steeringMode).toBe('normal');
    const store = useConfiguratorStore.getState();

    store.setSteeringMode('drift');
    expect(useConfiguratorStore.getState().steeringMode).toBe('drift');

    store.toggleSteeringMode();
    expect(useConfiguratorStore.getState().steeringMode).toBe('normal');

    store.toggleSteeringMode();
    expect(useConfiguratorStore.getState().steeringMode).toBe('drift');

    store.setSteeringMode('normal');
    expect(useConfiguratorStore.getState().steeringMode).toBe('normal');
  });

  it('auto-opens hood in Tuning -> Motor tab and auto-closes hood when switching tabs or entering driving', () => {
    const store = useConfiguratorStore.getState();
    store.setActiveMenuTab('none');
    store.closeAllPanels();

    store.setActiveTuningSubTab('motor');
    expect(useConfiguratorStore.getState().activeMenuTab).toBe('tuning');
    expect(useConfiguratorStore.getState().hoodOpen).toBe(true);

    store.setActiveTuningSubTab('paint');
    expect(useConfiguratorStore.getState().hoodOpen).toBe(false);

    store.setActiveTuningSubTab('motor');
    expect(useConfiguratorStore.getState().hoodOpen).toBe(true);

    store.setActiveMenuTab('garage');
    expect(useConfiguratorStore.getState().hoodOpen).toBe(false);
  });

  it('guards numeric setters against NaN and Infinity values without corrupting state', () => {
    const store = useConfiguratorStore.getState();
    store.setVolume(0.45);
    store.setVolume(Number.NaN);
    expect(useConfiguratorStore.getState().volume).toBe(0.45);

    store.setCameraSensitivity(1.2);
    store.setCameraSensitivity(Number.POSITIVE_INFINITY);
    expect(useConfiguratorStore.getState().cameraSensitivity).toBe(1.2);

    store.setAudioMix({ engine: 0.8, exhaust: 0.7, effects: 0.6 });
    store.setAudioMix({ engine: Number.NaN, exhaust: Number.NEGATIVE_INFINITY });
    expect(useConfiguratorStore.getState().audioMix).toEqual({
      engine: 0.8,
      exhaust: 0.7,
      effects: 0.6,
    });
  });

  it('wires all tuning, appearance, drivable map modes, perf monitor, and auto-closes hood when entering drive mode', () => {
    const store = useConfiguratorStore.getState();

    // Open hood via Tuning -> Motor tab, then start Top Speed drive -> hood must close automatically!
    store.setActiveTuningSubTab('motor');
    expect(useConfiguratorStore.getState().hoodOpen).toBe(true);

    store.setTuningStage('stage3');
    store.setTurboIntake('big_turbo');
    store.setSuspensionStiffness('track');
    store.setGearRatioPreset('tall');
    store.setSpoiler('gt_wing');
    store.setPaintFinish('matte');
    store.setWindowTint('limo');
    store.setWheelSizeInch(21);
    store.toggleVarex();
    store.togglePerfMonitor();

    const modded = useConfiguratorStore.getState();
    expect(modded.tuningStage).toBe('stage3');
    expect(modded.turboIntake).toBe('big_turbo');
    expect(modded.suspensionStiffness).toBe('track');
    expect(modded.gearRatioPreset).toBe('tall');
    expect(modded.spoiler).toBe('gt_wing');
    expect(modded.paintFinish).toBe('matte');
    expect(modded.windowTint).toBe('limo');
    expect(modded.wheelSizeInch).toBe(21);
    expect(modded.varexOpen).toBe(true);
    expect(modded.perfMonitorVisible).toBe(true);

    // Entering road driving closes hood & menu drawer cleanly
    store.setDrivingMode('topspeed');
    const driving = useConfiguratorStore.getState();
    expect(driving.venueId).toBe('topspeed');
    expect(driving.drivingMode).toBe('topspeed');
    expect(driving.hoodOpen).toBe(false);
    expect(driving.activeMenuTab).toBe('none');
    expect(driving.trafficEnabled).toBe(false);

    // Clean reset
    store.togglePerfMonitor();
    store.toggleVarex();
    store.setDrivingMode('static');
    store.setTuningStage('stock');
    store.setSpoiler('none');
    store.setPaintFinish('gloss');
  });
});
