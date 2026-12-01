export const stages = {
  tutorial: {
    name: 'The Threshold · Empty Void',
    void: true,
    sky: 0x000000, stone: 0x000000,
    shopColor: 0xffffff,
    flagColor: 0xffffff,
    speed: 11.5, topSpeed: 24,
    segments: 22,
    gapStart: 6,
    obstacles: {
      rocks: ['left','right'],
      gap: ['center']
    },
    weights: { rocks: 1, gap: 1 },
    minGap: { gap: 3 },
    turns: [],
    embers: { chance: 0, value: 0 },
    boxes: { chance: 0 },
    segmentLength: 14,
    guardian: 'Reflection of Self', hp: 120, damage: 10,
    chaseSpeed: 3.0, attacks: ['swing'],
    sword: 'Ember Blade',
    rewardWeapon: 'ember',
    next: 'hell'
  },

  hell: {
    name: 'Hell · The Infernal Depths',
    infernal: true,
    sky: 0x302a3b, stone: 0x4f414d,
    shopColor: 0xff6b3d,
    flagColor: 0xff4d1f,
    speed: 10.5, topSpeed: 23,
    segments: 54,
    gapStart: 4,
    obstacles: {
      rocks: ['left','right'], fire: ['center'], gap: ['center'],
      hurdle: ['center'], gate: ['left','center','right'], pendulum: ['center'],
      sweeper: ['center'], slider: ['center'], boulder: ['left','center','right']
    },
    weights: { boulder: 0.35 }, minGap: { boulder: 6 },
    turns: [
      { after: 7, angle: 30 }, { after: 9, angle: -60 },
      { after: 11, angle: 45 }, { after: 10, angle: -45 }
    ],
    embers: { chance: 0.65, value: 12 },
    boxes: { chance: 0.06 },
    segmentLength: 15,
    guardian: 'The Ash Warden', hp: 240, damage: 20,
    wardenModels: 'hell',
    chaseSpeed: 2.8, attacks: ['swing','slam'],
    rechargeWaves: [
      [
        { type: 'rusher', realm: 'hell' },
        { type: 'rusher', realm: 'hell' },
        { type: 'rusher', realm: 'hell' },
        { type: 'shooter', realm: 'hell' },
        { type: 'shooter', realm: 'hell' }
      ],
      [
        { type: 'rusher', realm: 'hell' },
        { type: 'rusher', realm: 'hell' },
        { type: 'shooter', realm: 'hell' },
        { type: 'shooter', realm: 'hell' },
        { type: 'brute', realm: 'hell' },
        { type: 'brute', realm: 'hell' }
      ]
    ],
    sword: 'Ember of the Fallen Sky',
    rewardWeapon: 'warden',
    next: 'middleEarth'
  },

  middleEarth: {
    name: 'Middle Earth · Ashen Wastes',
    hedgeObstacles: true,
    forest: true,
    sky: 0x8c9c7d, stone: 0x55543b,
    shopColor: 0x7ee06a,
    flagColor: 0x5ce65c,
    speed: 11, topSpeed: 25,
    segments: 54,
    gapStart: 3,
    obstacles: {
      rocks: ['left','right'], gap: ['center'],
      hurdle: ['center'], gate: ['left','right'], pendulum: ['center'],
      sweeper: ['center'], slider: ['center'], boulder: ['left','right']
    },
    weights: { boulder: 0.35 }, minGap: { boulder: 6 },
    turns: [
      { after: 6, angle: -40 }, { after: 7, angle: 40 }
    ],
    embers: { chance: 0.72, value: 16 },
    boxes: { chance: 0.08 },
    segmentLength: 15,
    guardian: 'Warden of the Wastes', hp: 320, damage: 22,
    wardenModels: 'earth',
    dropRewardOnDefeat: true,
    chaseSpeed: 3.15, attacks: ['swing','slam'],
    rechargeWaves: [
      [
        { type: 'rusher', realm: 'earth' },
        { type: 'rusher', realm: 'earth' },
        { type: 'shooter', realm: 'earth' },
        { type: 'shooter', realm: 'earth' },
        { type: 'rusher', realm: 'hell' },
        { type: 'rusher', realm: 'hell' }
      ],
      [
        { type: 'brute', realm: 'earth' },
        { type: 'rusher', realm: 'earth' },
        { type: 'shooter', realm: 'earth' },
        { type: 'shooter', realm: 'earth' },
        { type: 'brute', realm: 'hell' },
        { type: 'shooter', realm: 'hell' },
        { type: 'rusher', realm: 'hell' }
      ]
    ],
    sword: 'Blade of Middle Earth',
    rewardWeapon: 'earthSword',
    next: 'heavensGate'
  },

  heavensGate: {
    name: 'Heaven\'s Gate · Empyrean Threshold',
    celestial: true,
    sky: 0xd4e0f1, stone: 0xc3c4c2,
    shopColor: 0x7ee8ff,
    flagColor: 0x4ce8ff,
    speed: 8, topSpeed: 24,
    segments: 54,
    gapStart: 3,
    obstacles: {
      rocks: ['left','right'], fire: ['center'],
      hurdle: ['center'], pendulum: ['center'],
      sweeper: ['center'], slider: ['center'], boulder: ['left','right']
    },
    weights: { boulder: 0.35 }, minGap: { boulder: 6 },
    turns: [
      { after: 6, angle: 45 }, { after: 7, angle: -45 }
    ],
    embers: { chance: 0.78, value: 20 },
    boxes: { chance: 0.10 },
    segmentLength: 15,
    guardian: 'Seraphic Gatekeeper', hp: 410, damage: 25,
    wardenModels: 'heaven',
    dropRewardOnDefeat: true,
    chaseSpeed: 3.5, attacks: ['swing','slam'],
    rechargeWaves: [
      [
        { type: 'rusher', realm: 'heaven' },
        { type: 'rusher', realm: 'heaven' },
        { type: 'shooter', realm: 'heaven' },
        { type: 'shooter', realm: 'earth' },
        { type: 'rusher', realm: 'earth' },
        { type: 'rusher', realm: 'hell' }
      ],
      [
        { type: 'brute', realm: 'heaven' },
        { type: 'brute', realm: 'heaven' },
        { type: 'rusher', realm: 'heaven' },
        { type: 'shooter', realm: 'heaven' },
        { type: 'shooter', realm: 'heaven' },
        { type: 'brute', realm: 'earth' },
        { type: 'shooter', realm: 'hell' },
        { type: 'rusher', realm: 'hell' }
      ]
    ],
    sword: 'Crownblade of Heaven',
    rewardWeapon: 'heavenSword',
    next: null
  }
}

export function generateRoute(cfg, random = Math.random) {
  if (cfg.void) {
    return [
      {type: 'entry', side: 'center'},
      {type: 'entry', side: 'center'},
      {type: 'entry', side: 'center'},
      {type: 'entry', side: 'center'},
      {type: 'rocks', side: 'left'},
      {type: 'entry', side: 'center'},
      {type: 'rocks', side: 'right'},
      {type: 'entry', side: 'center'},
      {type: 'gap', side: 'center'},
      {type: 'entry', side: 'center'},
      {type: 'rocks', side: 'left'},
      {type: 'entry', side: 'center'},
      {type: 'gap', side: 'center'},
      {type: 'entry', side: 'center'},
      {type: 'entry', side: 'center'},
      {type: 'entry', side: 'center'},
      {type: 'approach', side: 'center'}
    ]
  }

  const options = Object.entries(cfg.obstacles)
    .flatMap(([type, sides]) => sides.map(side => ({type, side, weight: (cfg.weights?.[type] ?? 1) / sides.length})))
  const route = [{type: 'entry', side: 'center'}]
  const lastSeen = {}
  for (let n = 1; n <= cfg.segments; n++) {
    const last = route.at(-1)
    const allowed = options.filter(o => (o.type !== 'gap' || n >= cfg.gapStart) &&
      !(n - (lastSeen[o.type] ?? -Infinity) <= (cfg.minGap?.[o.type] ?? 0)))
    const fresh = allowed.filter(o => o.type !== last.type || o.side !== last.side)
    const pool = fresh.length ? fresh : allowed.length ? allowed : options
    let pick = random() * pool.reduce((sum, o) => sum + o.weight, 0)
    const choice = pool.find(o => (pick -= o.weight) < 0) ?? pool.at(-1)
    lastSeen[choice.type] = n
    route.push({type: choice.type, side: choice.side})
  }
  route.push({type: 'approach', side: 'center'})
  return route
}