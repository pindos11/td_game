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
    // at the edges). The Y-shape is expressed as ONE non-overlapping outline
    // so vector rendering (fill + edge stroke) has no internal seams.
    walkable: [
      [
        [-50, 120], [720, 120],   // top of upper arm / connector
        [720, 370],               // connector right side down to trunk top
        [1650, 370], [1650, 530], // trunk top edge + exit face
        [720, 530],               // trunk bottom edge back
        [720, 780],               // connector right side down to lower arm
        [-50, 780],               // bottom of lower arm to left edge
        [-50, 620],               // left edge up to entry B
        [560, 620],               // top of lower arm going right
        [560, 280],               // connector left side up
        [-50, 280],               // bottom of upper arm going left
      ],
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
        // M5 balance pass: a late swarmlet burst on the lower arm so the
        // Fork exercises every enemy type the other maps introduce.
        { pathId: 1, type: "swarmlet", count: 24, interval: 0.15 },
      ],
      rewardPerKill: 2,
    },
  ],

  supply: { gun: 8, mortar: 3, frost: 3, tesla: 4, flamer: 2, railgun: 2 },
};