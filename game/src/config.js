// Summit Post — shared tuning: world size, aircraft limits, scoring and palette.
// One place to balance the sortie; every other module reads from here.

export const WORLD = {
  half: 2300,          // flyable square is 2*half metres across, centred on the home strip
  ceiling: 950,        // soft ceiling in metres; the engine wheezes above it
  cell: 92,            // terrain mesh cell size in metres
  viewRange: 2700,     // how far the terrain mesh is drawn
};

export const PLANE = {
  minSpeed: 17,        // m/s, below this the wing stalls
  cruiseSpeed: 46,
  maxSpeed: 78,
  maxPitch: 0.44,      // radians of climb / dive authority
  maxBank: 1.05,       // radians of bank authority
  turnRate: 0.62,      // heading radians per second at full bank, scaled by speed
  climbRate: 15,       // m/s of vertical speed at full pitch and cruise
  fuelBurn: 0.34,      // percent per second at full throttle
  startFuel: 100,
  startHull: 100,
  parcels: 6,
};

export const SCORE = {
  ring: 400,
  ringCentreBonus: 300,
  dropBullseye: 650,
  dropNear: 380,
  dropFar: 150,
  landingBase: 500,
  landingGentleBonus: 350,
  fuelPerPercent: 6,
  hullPerPercent: 5,
  parSeconds: 420,
  timePerSecond: 4,
};

export const PALETTE = {
  skyTop: '#2e6fb7',
  skyMid: '#7db8dd',
  skyHorizon: '#dceef2',
  sun: '#fff3c4',
  meadow: '#69a854',
  meadowDry: '#93b45c',
  forest: '#2f6b3c',
  forestDark: '#24522f',
  rock: '#7a7268',
  rockDark: '#5d564d',
  snow: '#f4f8fb',
  lake: '#2f7fa8',
  lakeShine: '#7fc4dd',
  runway: '#4a4d52',
  runwayLine: '#f5f2e4',
  ring: '#ffb02e',
  ringGlow: '#ffd97a',
  target: '#e5484d',
  hudInk: '#eaf6ff',
  hudAccent: '#ffb02e',
  hudPanel: 'rgba(9, 26, 43, 0.62)',
  planeRed: '#c8352c',
  planeCream: '#f6ead2',
  planeDark: '#26313d',
};

export const KEYS_HELP = [
  ['↑ ↓  or  W S', 'pitch the nose up / down'],
  ['← →  or  A D', 'bank and turn'],
  ['Shift / Ctrl', 'throttle up / down  (R / F also work)'],
  ['Space or click', 'drop a mail parcel'],
  ['Mouse', 'hold and drag to steer'],
  ['C', 'chase / cockpit camera'],
  ['P', 'pause        M  mute'],
];
