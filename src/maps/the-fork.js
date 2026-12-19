// Map: "The Fork" — Y-shaped corridor.
// Two entry segments on the left edge (off-screen), one exit on the right
// edge (off-screen). Walkable region is the union of the polygons below;
// everything else inside the playfield rect is blocked (tower ground).

export const theFork = {
  id: "the-fork",
  name: "The Fork",
  size: { w: 1600, h: 900 },

  terrain: {
    // Walkable polygons (may extend beyond the playfield so corridors open
    // at the edges). Overlaps are fine — the union is what matters.
    walkable: [
      // Upper arm (entry A corridor)
      [[-50, 120], [720, 120], [720, 280], [-50, 280]],
      // Lower arm (entry B corridor)
      [[-50, 620], [720, 620], [720, 780], [-50, 780]],
      // Vertical connector joining the two arms
      [[560, 120], [720, 120], [720, 780], [560, 780]],
      // Trunk to the exit
      [[560, 370], [1650, 370], [1650, 530], [560, 530]],
    ],
  },

  paths: [
    {
      id: 0,
      points: [[-40, 200], [640, 200], [640, 450], [1640, 450]],
    },
    {
      id: 1,
      points: [[-40, 700], [640, 700], [640, 450], [1640, 450]],
    },
  ],

  baseHp: 20,

  waves: [
    {
      entries: [
        { pathId: 0, type: "runner", count: 80, interval: 0.2 },
        { pathId: 1, type: "grunt", count: 60, interval: 0.3 },
      ],
      rewardPerKill: 2,
    },
  ],

  supply: { gun: 8, mortar: 3, frost: 3, tesla: 4, flamer: 2, railgun: 2 },
};