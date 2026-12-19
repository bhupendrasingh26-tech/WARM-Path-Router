import defaultGraph from '../data/mockGraph.js'

export const WALKING_SPEED_MPS = 1.4

export const MODE_WEIGHT_MULTIPLIERS = {
  fastest: {
    indoor: 1,
    covered: 1,
    exposed: 1,
  },
  warm: {
    indoor: 0.4,
    covered: 0.65,
    exposed: 1.5,
  },
}

/**
 * Compute Haversine distance in meters between two [lat, lng] points.
 */
function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/**
 * Find the closest graph node to a given coordinate pair [lat, lng] or { lat, lng }.
 */
export function findNearestNode(point, nodes = defaultGraph.nodes) {
  const lat = Array.isArray(point) ? point[0] : point.lat
  const lng = Array.isArray(point) ? point[1] : point.lng

  let nearest = null
  let bestDistance = Infinity

  for (const node of nodes) {
    const dist = haversineMeters(lat, lng, node.lat, node.lng)
    if (dist < bestDistance) {
      bestDistance = dist
      nearest = node
    }
  }

  return nearest
}

function resolveNodeId(input, nodesById, nodes) {
  if (typeof input === 'string') {
    if (!nodesById.has(input)) {
      throw new Error(`Unknown node id: "${input}"`)
    }
    return input
  }

  if (input && (Array.isArray(input) || (typeof input.lat === 'number' && typeof input.lng === 'number'))) {
    const nearest = findNearestNode(input, nodes)
    if (!nearest) {
      throw new Error('Graph contains no nodes to snap coordinates to')
    }
    return nearest.id
  }

  throw new Error('Start and end must be valid node IDs or coordinates')
}

function getEdgeWeight(edge, mode) {
  const multipliers = MODE_WEIGHT_MULTIPLIERS[mode]
  if (!multipliers) {
    throw new Error(`Unsupported routing mode: "${mode}". Expected "fastest" or "warm".`)
  }
  const factor = multipliers[edge.type] ?? 1
  return edge.distance * factor
}

function buildAdjacencyList(nodes, edges) {
  const adj = new Map()
  for (const node of nodes) {
    adj.set(node.id, [])
  }

  for (const edge of edges) {
    if (!adj.has(edge.from) || !adj.has(edge.to)) {
      continue
    }
    // Treat corridors as bidirectional pedestrian connections
    adj.get(edge.from).push({ neighborId: edge.to, edge })
    adj.get(edge.to).push({ neighborId: edge.from, edge })
  }

  return adj
}

function computeBreakdown(segments, totalDistance) {
  let indoorDistance = 0
  let coveredDistance = 0
  let exposedDistance = 0

  for (const segment of segments) {
    if (segment.type === 'indoor') {
      indoorDistance += segment.distance
    } else if (segment.type === 'covered') {
      coveredDistance += segment.distance
    } else {
      exposedDistance += segment.distance
    }
  }

  const warmCoveredDistance = indoorDistance + coveredDistance
  const toPct = (dist) =>
    totalDistance > 0 ? Number(((dist / totalDistance) * 100).toFixed(1)) : 0

  return {
    indoorDistance,
    coveredDistance,
    exposedDistance,
    warmCoveredDistance,
    warmCoveredPercentage: toPct(warmCoveredDistance),
    indoorPercentage: toPct(indoorDistance),
    coveredPercentage: toPct(coveredDistance),
    exposedPercentage: toPct(exposedDistance),
  }
}

/**
 * Compute shortest path between two nodes using Dijkstra's algorithm.
 *
 * @param {string | [number, number] | {lat: number, lng: number}} start - Start node ID or coordinates
 * @param {string | [number, number] | {lat: number, lng: number}} end - End node ID or coordinates
 * @param {'warm' | 'fastest'} [mode='warm'] - Routing optimization mode
 * @param {{ nodes: Array, edges: Array }} [graph=defaultGraph] - Graph data
 */
export function findRoute(start, end, mode = 'warm', graph = defaultGraph) {
  if (!MODE_WEIGHT_MULTIPLIERS[mode]) {
    throw new Error(`Unsupported routing mode: "${mode}". Expected "fastest" or "warm".`)
  }

  const { nodes, edges } = graph
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const startId = resolveNodeId(start, nodesById, nodes)
  const endId = resolveNodeId(end, nodesById, nodes)

  if (startId === endId) {
    const node = nodesById.get(startId)
    return {
      found: true,
      mode,
      nodeIds: [startId],
      nodes: [node],
      coordinates: [[node.lat, node.lng]],
      segments: [],
      totalDistance: 0,
      weightedDistance: 0,
      estimatedWalkingTimeSeconds: 0,
      estimatedWalkingTimeMinutes: 0,
      breakdown: computeBreakdown([], 0),
    }
  }

  const adj = buildAdjacencyList(nodes, edges)
  const distances = new Map()
  const previous = new Map()
  const visited = new Set()

  for (const node of nodes) {
    distances.set(node.id, Infinity)
  }
  distances.set(startId, 0)

  // Priority queue implemented with a simple array for small neighborhood graphs
  const queue = [{ id: startId, cost: 0 }]

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost)
    const current = queue.shift()

    if (visited.has(current.id)) {
      continue
    }
    visited.add(current.id)

    if (current.id === endId) {
      break
    }

    const neighbors = adj.get(current.id) || []
    for (const { neighborId, edge } of neighbors) {
      if (visited.has(neighborId)) {
        continue
      }

      const edgeCost = getEdgeWeight(edge, mode)
      const candidateCost = current.cost + edgeCost

      if (candidateCost < distances.get(neighborId)) {
        distances.set(neighborId, candidateCost)
        previous.set(neighborId, { fromId: current.id, edge, weightedCost: edgeCost })
        queue.push({ id: neighborId, cost: candidateCost })
      }
    }
  }

  if (!previous.has(endId)) {
    return {
      found: false,
      mode,
      nodeIds: [],
      nodes: [],
      coordinates: [],
      segments: [],
      totalDistance: 0,
      weightedDistance: Infinity,
      estimatedWalkingTimeSeconds: 0,
      estimatedWalkingTimeMinutes: 0,
      breakdown: computeBreakdown([], 0),
    }
  }

  const nodeIds = []
  const segments = []
  let cursor = endId

  while (cursor !== startId) {
    const step = previous.get(cursor)
    const fromNode = nodesById.get(step.fromId)
    const toNode = nodesById.get(cursor)

    nodeIds.unshift(cursor)
    segments.unshift({
      id: step.edge.id,
      from: step.fromId,
      to: cursor,
      fromName: fromNode.name,
      toName: toNode.name,
      coordinates: [
        [fromNode.lat, fromNode.lng],
        [toNode.lat, toNode.lng],
      ],
      distance: step.edge.distance,
      weightedCost: Number(step.weightedCost.toFixed(2)),
      type: step.edge.type,
      label: step.edge.label,
    })

    cursor = step.fromId
  }
  nodeIds.unshift(startId)

  const orderedNodes = nodeIds.map((id) => nodesById.get(id))
  const coordinates = orderedNodes.map((node) => [node.lat, node.lng])
  const totalDistance = segments.reduce((sum, seg) => sum + seg.distance, 0)
  const weightedDistance = Number(distances.get(endId).toFixed(2))
  const estimatedWalkingTimeSeconds = Math.round(totalDistance / WALKING_SPEED_MPS)
  const estimatedWalkingTimeMinutes = Number((estimatedWalkingTimeSeconds / 60).toFixed(1))

  return {
    found: true,
    mode,
    nodeIds,
    nodes: orderedNodes,
    coordinates,
    segments,
    totalDistance,
    weightedDistance,
    estimatedWalkingTimeSeconds,
    estimatedWalkingTimeMinutes,
    breakdown: computeBreakdown(segments, totalDistance),
  }
}
