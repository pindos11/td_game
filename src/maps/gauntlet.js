// "Gauntlet" — two feeder arms (top and bottom) merge into one long trunk
// that runs the full width. Three waves; the trunk is the kill zone.
// One walkable polygon, non-overlapping.

export const gauntlet = {
  id: "gauntlet",
  name: "Gauntlet",
  size: { w: 1600, h: 900 },
  terrain: {
    walkable: [
      [[-50, 60], [900, 60], [900, 380], [1650, 380], [1650, 520],
       [500, 520], [500, 840], [-50, 840], [-50, 700], [360, 700],
       [360, 520], [-50, 520], [-50, 380], [760, 380], [760, 200],
       [-50, 200]],
    ],
  },
  paths: [
    {
      id: 0,
      points: [[-40, 130], [830, 130], [830, 450], [1640, 450]],
    },
    {
      id: 1,
      points: [[-40, 770], [430, 770], [430, 450], [1640, 450]],
    },
  ],
  baseHp: 20,
  supply: { gun: 10, mortar: 3, frost: 4, tesla: 4, flamer: 2, railgun: 2 },
  waves: [
    {
      // Wave 1: both arms, runners.
      rewardPerKill: 2,
      entries: [
        { pathId: 0, type: "runner", count: 16, interval: 0.8 },
        { pathId: 1, type: "runner", count: 16, interval: 0.8 },
      ],
    },
    {
      // Wave 2: grunts + swarms pressuring the merge point.
      rewardPerKill: 2,
      entries: [
        { pathId: 0, type: "grunt", count: 14, interval: 1.0 },
        { pathId: 1, type: "swarmlet", count: 24, interval: 0.25 },
        { pathId: 0, type: "runner", count: 12, interval: 0.6 },
      ],
    },
    {
      // Wave 3: everything, including tanks down the trunk.
      rewardPerKill: 2,
      entries: [
        { pathId: 0, type: "tank", count: 5, interval: 2.5 },
        { pathId: 1, type: "tank", count: 5, interval: 2.5 },
        { pathId: 0, type: "grunt", count: 12, interval: 0.8 },
        { pathId: 1, type: "runner", count: 20, interval: 0.5 },
      ],
    },
  ],
};