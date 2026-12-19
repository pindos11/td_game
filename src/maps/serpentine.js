// "Serpentine" — one long winding corridor, three switchbacks, two waves.
// Corridor width 140, wall gaps 90 (buildable pockets between bands).
// One walkable polygon, non-overlapping; paths start outside the left edge
// and end at the right edge.

export const serpentine = {
  id: "serpentine",
  name: "Serpentine",
  size: { w: 1600, h: 900 },
  terrain: {
    walkable: [
      [[-50, 60], [1460, 60], [1460, 430], [280, 430], [280, 520],
       [1650, 520], [1650, 660], [140, 660], [140, 290], [1320, 290],
       [1320, 200], [-50, 200]],
    ],
  },
  paths: [
    {
      id: 0,
      points: [
        [-40, 130], [1390, 130], [1390, 360], [210, 360], [210, 590],
        [1640, 590],
      ],
    },
  ],
  baseHp: 20,
  supply: { gun: 10, mortar: 3, frost: 4, tesla: 4, flamer: 2, railgun: 2 },
  waves: [
    {
      // Wave 1: runners on the long path — teaches the switchbacks.
      rewardPerKill: 2,
      entries: [
        { pathId: 0, type: "runner", count: 30, interval: 0.7 },
      ],
    },
    {
      // Wave 2: mixed pressure — swarms on the straights, tanks in the
      // corners where fire coverage is thinnest.
      rewardPerKill: 2,
      entries: [
        { pathId: 0, type: "runner", count: 24, interval: 0.6 },
        { pathId: 0, type: "swarmlet", count: 20, interval: 0.25 },
        { pathId: 0, type: "grunt", count: 10, interval: 1.0 },
        { pathId: 0, type: "tank", count: 4, interval: 2.5 },
      ],
    },
  ],
};