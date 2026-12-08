const PUBLIC_ROAD_TYPES = new Set([
  'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link',
]);
const WALKABLE_HIGHWAY_TYPES = new Set([
  'footway', 'pedestrian', 'path', 'steps', 'residential', 'service', 'unclassified', 'tertiary',
]);
const EXCLUDED_HIGHWAY_TYPES = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link']);

export function isPublicRoadType(kind) {
  return PUBLIC_ROAD_TYPES.has(kind);
}

export function selectPedestrianRoads(roads) {
  return roads.filter((road) => road
    && !EXCLUDED_HIGHWAY_TYPES.has(road.kind)
    && (road.ped === true || WALKABLE_HIGHWAY_TYPES.has(road.kind)));
}