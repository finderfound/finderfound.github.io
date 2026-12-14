/* Yarn Ball Maze levels.
   Map legend:  #  wall   .  floor   S  start   G  goal (the basket)
                Y  spare-yarn pickup   1 2 3  cat spawn (index into cats[])
   Every row must be the same length. Corridors are one cell wide.
   yarn          total yarn length (100 = full ball)
   drainPerSec   yarn lost per second just from time passing
   drainPerUnit  extra yarn lost per unit of distance rolled
   swatCost      yarn lost when a cat swats the ball
   tugCost       yarn lost when a cat tugs the loose thread
   pickup        yarn added by the spare skein (capped at full)
   behaviors:    "ball"   always chases the ball
                 "thread" hunts the loose thread behind the ball (falls back to the ball)
                 "prowl"  wanders, then chases when the ball comes near
   cat fields:   name, sheet (4x4 sprite sheet: walk / idle / jump / pet rows),
                 speed (cells per second), rest (seconds after a swat or tug),
                 tint (optional color multiply), ring (color of the ring under the cat) */
export const LEVELS = [
  {
    id: "tangle-1",
    name: "Level 1 \u00b7 The Tangle",
    map: [
      "###############",
      "#1....#...#..G#",
      "#####.#.#.#.#.#",
      "#...#.#.#...#.#",
      "#.#.#.#.#######",
      "#.#...#.......#",
      "#.#######.###.#",
      "#.#.....#2#...#",
      "#.###.#.###.#.#",
      "#..3..#.....#.#",
      "#############.#",
      "#.#...#.......#",
      "#.#.#.#.#######",
      "#S..#.......Y.#",
      "###############"
    ],
    yarn: 100,
    drainPerSec: 0.85,
    drainPerUnit: 0.2,
    swatCost: 5,
    tugCost: 3,
    pickup: 25,
    cats: [
      { name: "Midnight", sheet: "assets/mascots/midnight-sprite.png", behavior: "ball",   speed: 1.45, rest: 2.6, ring: 0x4df2c2 },
      { name: "Luna",     sheet: "assets/mascots/luna-sprite.png",     behavior: "thread", speed: 1.15, rest: 3.0, ring: 0xff5fa2 },
      { name: "Pumpkin",  sheet: "assets/mascots/luna-sprite.png",     behavior: "prowl",  speed: 1.3,  rest: 2.8, tint: 0xffb36b, ring: 0xffb36b }
    ]
  }
];
