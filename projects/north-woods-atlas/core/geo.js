// DWELL Atlas core, phase A/B: projection from a project config.
// Same math as landscape.js (equirectangular, local plane). landscape.js is NOT changed yet;
// tests/core-parity.test.mjs proves this module gives identical numbers for North Woods.
// x = east, z = south, 1 world unit = 1 / unitsPerMeter metres. GeoJSON order: [lon, lat].
export function createGeo(g) {
  const center = g.center, unitsPerMeter = g.worldUnitsPerApproxMeter, mPerDeg = g.metersPerDegree || 111320;
  const bounds = { x: g.bounds.x, z: g.bounds.z };
  const cosLat = Math.cos(center[1] * Math.PI / 180);
  // Operation order matches landscape.js on purpose, so results are bit-for-bit equal.
  return {
    center: center.slice(), bounds, unitsPerMeter,
    project: ([lon, lat]) => [(lon - center[0]) * mPerDeg * cosLat * unitsPerMeter, (center[1] - lat) * mPerDeg * unitsPerMeter],
    unproject: ([x, z]) => [center[0] + x / (mPerDeg * cosLat * unitsPerMeter), center[1] - z / (mPerDeg * unitsPerMeter)],
    contains: ([x, z]) => Math.abs(x) <= bounds.x && Math.abs(z) <= bounds.z
  };
}
