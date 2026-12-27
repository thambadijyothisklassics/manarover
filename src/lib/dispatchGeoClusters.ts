/** Stable, radius-limited customer drop-off clusters for dispatch planning.
 *
 * This is a planning view only: the existing FastAPI preview/assignment endpoints
 * are authoritative for rider capacity, time slots, route and eligibility.
 */
export interface GeoDispatchPoint {
  bookingId: string;
  orderKey: string;
  createdAt?: string;
  latitude: number;
  longitude: number;
  serviceKey: string;
  // Order-level promises are display metadata only, never grouping criteria.
  expectedDate?: string;
  expectedTime?: string;
}

export interface DispatchGeoCluster {
  id: string;
  colorIndex: number;
  serviceKey: string;
  bookingIds: string[];
  orderKeys: string[];
  points: GeoDispatchPoint[];
  centerLatitude: number;
  centerLongitude: number;
  maxSeparationKm: number;
  oldestAt: string;
}

export function validCoordinates(latitude: unknown, longitude: unknown): boolean {
  if (latitude === null || latitude === undefined || latitude === '' ||
      longitude === null || longitude === undefined || longitude === '') return false;
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

export function haversineKm(a: Pick<GeoDispatchPoint, 'latitude' | 'longitude'>,
                            b: Pick<GeoDispatchPoint, 'latitude' | 'longitude'>): number {
  const radians = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * radians;
  const dLng = (b.longitude - a.longitude) * radians;
  const angle = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * radians) *
    Math.cos(b.latitude * radians) * Math.sin(dLng / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.min(1, Math.sqrt(angle)));
}

export function oldestFirst(a: {createdAt?: string}, b: {createdAt?: string}): number {
  const parse = (value?: string) => {
    const ms = Date.parse(String(value || ''));
    return Number.isFinite(ms) ? ms : Number.MAX_SAFE_INTEGER;
  };
  return parse(a.createdAt) - parse(b.createdAt);
}

/**
 * Build stable drop-off clusters without separating bookings at the same place.
 *
 * Oldest-first complete-link insertion was order-sensitive: a new booking at
 * exactly the same location as an existing one could be placed in another area
 * if the older area contained a far-away drop-off. We first form indivisible
 * groups for all legs of one order AND for co-located drop-offs (<= 50 metres)
 * independent of date, time or delivery speed. Then cluster atomic groups.
 *
 * The 15 km complete-link constraint still applies between *different* groups.
 * An atomic group can have a larger diameter only when grouping the same order
 * or locations made it necessary: never silently split an order / same place.
 * Customer promised dates/times remain attached to each order and unchanged.
 */
export function buildDispatchGeoClusters(
  items: readonly GeoDispatchPoint[],
  radiusKm = 15,
): DispatchGeoCluster[] {
  const radius = Math.max(0.1, Math.min(15, Number.isFinite(radiusKm) ? radiusKm : 15));
  const all = items.filter((p) => Boolean(p.bookingId) && validCoordinates(p.latitude, p.longitude) &&
    !(Number(p.latitude) === 0 && Number(p.longitude) === 0));
  // Avoid repeated booking rows returned from overlapping dispatch feeds.
  const points = [...new Map(all.map((p) => [p.bookingId, p])).values()];
  const parent = points.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const join = (i: number, j: number) => {
    const a = root(i), b = root(j);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  };

  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (points[i].serviceKey !== points[j].serviceKey) continue;
      // All seller legs of one order must remain in one area.
      const sameOrder = Boolean(points[i].orderKey) && points[i].orderKey === points[j].orderKey;
      // GPS jitter of a few metres should not split a pickup/drop-off area.
      const samePlace = haversineKm(points[i], points[j]) <= 0.05;
      if (sameOrder || samePlace) join(i, j);
    }
  }
  const atomMap = new Map<number, GeoDispatchPoint[]>();
  points.forEach((point, index) => {
    const key = root(index);
    const current = atomMap.get(key) || [];
    current.push(point);
    atomMap.set(key, current);
  });
  const oldest = (group: GeoDispatchPoint[]) => group.reduce((a, b) => oldestFirst(a, b) <= 0 ? a : b);
  // Large co-located groups are anchored first. This minimizes avoidable
  // splits of popular addresses, independent of booking ingestion order.
  const atoms = [...atomMap.values()].sort((a, b) =>
    b.length - a.length || oldestFirst(oldest(a), oldest(b)) ||
    a[0].bookingId.localeCompare(b[0].bookingId));
  const clusters: DispatchGeoCluster[] = [];
  for (const atom of atoms) {
    const serviceKey = atom[0].serviceKey;
    const compatible = clusters.filter((cluster) => cluster.serviceKey === serviceKey &&
      atom.every((p) => cluster.points.every((q) => haversineKm(p, q) <= radius + 1e-8)));
    // Of compatible clusters, choose the closest existing area to minimize
    // geographical spread and avoid arbitrary earliest-cluster assignment.
    const midpoint = {
      latitude: atom.reduce((sum, p) => sum + p.latitude, 0) / atom.length,
      longitude: atom.reduce((sum, p) => sum + p.longitude, 0) / atom.length,
    };
    compatible.sort((a, b) =>
      haversineKm(midpoint, {latitude:a.centerLatitude,longitude:a.centerLongitude}) -
      haversineKm(midpoint, {latitude:b.centerLatitude,longitude:b.centerLongitude}));
    let cluster = compatible[0];
    if (!cluster) {
      cluster = {
        id: `area-${clusters.length + 1}`, colorIndex: clusters.length % 10,
        serviceKey, bookingIds: [], orderKeys: [], points: [],
        centerLatitude: 0, centerLongitude: 0, maxSeparationKm: 0, oldestAt: '',
      };
      clusters.push(cluster);
    }
    for (const point of atom) {
      if (!cluster.bookingIds.includes(point.bookingId)) cluster.bookingIds.push(point.bookingId);
      if (point.orderKey && !cluster.orderKeys.includes(point.orderKey)) cluster.orderKeys.push(point.orderKey);
      cluster.points.push(point);
    }
    cluster.centerLatitude = cluster.points.reduce((sum, p) => sum + p.latitude, 0) / cluster.points.length;
    cluster.centerLongitude = cluster.points.reduce((sum, p) => sum + p.longitude, 0) / cluster.points.length;
    cluster.oldestAt = oldest(cluster.points).createdAt || '';
    cluster.maxSeparationKm = Math.max(0, ...cluster.points.flatMap((p, i) =>
      cluster!.points.slice(i + 1).map((q) => haversineKm(p, q))));
  }
  // Stable labels: order areas geographically rather than by incoming booking
  // position so refreshes don't constantly recolour otherwise identical areas.
  clusters.sort((a, b) => a.serviceKey.localeCompare(b.serviceKey) ||
    a.centerLatitude - b.centerLatitude || a.centerLongitude - b.centerLongitude);
  clusters.forEach((c, i) => { c.id = `area-${i + 1}`; c.colorIndex = i % 10; });
  return clusters;
}
