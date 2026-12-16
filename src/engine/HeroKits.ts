import type { CharacterId } from './r2Characters';
import type { AnimalSpecies } from './rtsSelection';

export type GameModeFSM =
  | 'MODE_RTS'
  | 'MODE_EDITOR'
  | 'TRANSITION_TO_RPG'
  | 'MODE_RPG_BATTLE'
  | 'TRANSITION_TO_RTS'
  | 'MODE_GAME_OVER';

export type HorrorArchetypeId =
  | 'tentacle-abomination'
  | 'giant-deformed-brute'
  | 'multi-headed-chimera'
  | 'multi-eye-stalker'
  | 'multi-extremity-mutant'
  | 'mutant-bird-dinosaur'
  | 'spire-walker';

export type SkillCategory = 'basic' | 'human' | 'animal' | 'limit';
export type SkillTargetType = 'enemy-part' | 'enemy-all' | 'ally-single' | 'ally-all' | 'self' | 'field';

export type StatusEffectId =
  | 'bleed'
  | 'chill'
  | 'blind'
  | 'weak-exposed'
  | 'fear'
  | 'poison'
  | 'regen'
  | 'ward'
  | 'haste'
  | 'illuminated-resolve'
  | 'defending'
  | 'evade';

export interface HeroSkillDef {
  id: string;
  name: string;
  category: SkillCategory;
  mpCost: number;
  targetType: SkillTargetType;
  power: number; // multiplier against hero ATK (or heal amount when isHeal)
  hits?: number;
  staggerPower?: number;
  armorPierce?: boolean;
  delayEnemyAtb?: number; // 0..100 subtracted from enemy ATB
  interruptCast?: boolean;
  critBonus?: number; // +0..1
  bonusVsStagger?: number; // multiplier when enemy staggered
  isHeal?: boolean;
  healMp?: number;
  cleanseDread?: number; // reduces party Dread
  cleanseStatuses?: boolean;
  stripEnemyBuffs?: boolean;
  applyStatusToEnemy?: StatusEffectId;
  applyStatusToAlly?: StatusEffectId;
  stealKind?: 'hp' | 'scrap-core' | 'blueprint';
  doubleStealSetup?: boolean;
  deployMine?: boolean;
  erectBarrierHp?: number;
  usesAnimalForm?: boolean;
  shortTag: string;
  description: string;
}

export interface HeroKitProfile {
  id: CharacterId;
  displayName: string;
  title: string;
  animalSpecies: AnimalSpecies | null;
  animalLabel: string | null;
  accentColor: string;
  accentHex: number;
  isDefaultReserve: boolean;
  baseHp: number;
  baseMp: number;
  baseAtk: number;
  baseDef: number;
  baseSpd: number; // ATB fill rate multiplier
  basicAttack: HeroSkillDef;
  humanSkills: HeroSkillDef[];
  animalSkills: HeroSkillDef[];
  limitBreak: HeroSkillDef;
}

export interface SecretWeaponItem {
  id: string;
  name: string;
  forHero: CharacterId;
  archetypeSource: HorrorArchetypeId;
  atkBonus: number;
  lore: string;
}

export interface SalvageInventory {
  scrap: number;
  mutagenCores: number;
  totalExp: number;
  level: number;
  secretWeapons: SecretWeaponItem[];
  defeatedAnomalies: number;
}

export const INITIAL_SALVAGE_INVENTORY: SalvageInventory = {
  scrap: 120,
  mutagenCores: 1,
  totalExp: 0,
  level: 1,
  secretWeapons: [],
  defeatedAnomalies: 0,
};

export const SECRET_WEAPON_CATALOG: Record<HorrorArchetypeId, SecretWeaponItem> = {
  'tentacle-abomination': {
    id: 'wpn-abyssal-coil',
    name: 'Abyssal Coil Carbine',
    forHero: 'mika',
    archetypeSource: 'tentacle-abomination',
    atkBonus: 18,
    lore: 'Bio-reactive SMG prototype salvaged from frozen lab tendrils.',
  },
  'giant-deformed-brute': {
    id: 'wpn-glacial-breaker',
    name: 'Glacial Breaker Rifle',
    forHero: 'andree',
    archetypeSource: 'giant-deformed-brute',
    atkBonus: 22,
    lore: 'Heavy anti-armor bolt rifle tuned to pierce mutated bone plates.',
  },
  'multi-headed-chimera': {
    id: 'wpn-eclipse-twins',
    name: 'Eclipse Twin Magnums',
    forHero: 'hanako',
    archetypeSource: 'multi-headed-chimera',
    atkBonus: 20,
    lore: 'Paired frost-etched revolvers engineered for rapid multi-limb ricochets.',
  },
  'multi-eye-stalker': {
    id: 'wpn-prism-staff',
    name: 'Ocular Prism Resonator',
    forHero: 'julu',
    archetypeSource: 'multi-eye-stalker',
    atkBonus: 17,
    lore: 'Crystalline emitter that refracts flashlight beams into soothing wards.',
  },
  'multi-extremity-mutant': {
    id: 'wpn-chitin-cutter',
    name: 'Chitin-Edge Demolition Rig',
    forHero: 'yuka',
    archetypeSource: 'multi-extremity-mutant',
    atkBonus: 21,
    lore: 'Reinforced cryo-mine launcher built from harvested mutant marrow.',
  },
  'mutant-bird-dinosaur': {
    id: 'wpn-gale-lance',
    name: 'Sonic Gale Harpoon',
    forHero: 'julu',
    archetypeSource: 'mutant-bird-dinosaur',
    atkBonus: 23,
    lore: 'Acoustic frequency focus that shatters sonic screech sacs.',
  },
  'spire-walker': {
    id: 'wpn-spire-rail',
    name: 'Frosthold Spire Railgun',
    forHero: 'andree',
    archetypeSource: 'spire-walker',
    atkBonus: 28,
    lore: 'Classified electromagnetic prototype recovered from the upper fog.',
  },
};

/**
 * Confirmed Phase 1 Mapping:
 * Keeps existing RTS animal forms across BOTH RTS and RPG modes and adapts battle kits:
 * - Andree: Vanguard Marksman & White Dire Wolf
 * - Hanako: Agile Gunner & Purple Shadow Wolf
 * - Julu: Mystic Healer & Black Storm Crow
 * - Mika: Shadow Scavenger & Tide Dolphin
 * - Yuka: Combat Engineer & Tactical Architect
 * - Nuku: Reserve Operative (active in RTS, swappable reserve in RPG battle)
 */
export const HERO_KITS: Record<CharacterId, HeroKitProfile> = {
  andree: {
    id: 'andree',
    displayName: 'Andree',
    title: 'Vanguard Marksman & White Dire Wolf',
    animalSpecies: 'white-wolf',
    animalLabel: 'White Wolf',
    accentColor: '#38bdf8',
    accentHex: 0x38bdf8,
    isDefaultReserve: false,
    baseHp: 560,
    baseMp: 75,
    baseAtk: 56,
    baseDef: 32,
    baseSpd: 1.02,
    basicAttack: {
      id: 'andree-shot',
      name: 'Rifle Fire',
      category: 'basic',
      mpCost: 0,
      targetType: 'enemy-part',
      power: 1.0,
      staggerPower: 10,
      shortTag: 'PHYS',
      description: 'Standard tactical rifle burst on a selected part.',
    },
    humanSkills: [
      {
        id: 'andree-precision',
        name: 'Precision Rifle Shot',
        category: 'human',
        mpCost: 12,
        targetType: 'enemy-part',
        power: 1.85,
        staggerPower: 18,
        armorPierce: true,
        critBonus: 0.2,
        shortTag: 'PIERCE',
        description: 'High single-target armor-piercing round.',
      },
      {
        id: 'andree-suppressive',
        name: 'Suppressive Burst',
        category: 'human',
        mpCost: 14,
        targetType: 'enemy-part',
        power: 1.25,
        hits: 3,
        delayEnemyAtb: 28,
        staggerPower: 16,
        shortTag: 'DELAY',
        description: '3-round volley that delays enemy ATB by 28%.',
      },
      {
        id: 'andree-flare',
        name: 'Flare Round',
        category: 'human',
        mpCost: 16,
        targetType: 'enemy-part',
        power: 0.85,
        applyStatusToEnemy: 'weak-exposed',
        cleanseDread: 14,
        staggerPower: 12,
        shortTag: 'REVEAL',
        description: 'Illuminates hidden weak points (+30% dmg taken) and lowers Dread.',
      },
    ],
    animalSkills: [
      {
        id: 'andree-frostfang',
        name: 'Frostfang Lunge',
        category: 'animal',
        mpCost: 14,
        targetType: 'enemy-part',
        power: 1.65,
        staggerPower: 30,
        applyStatusToEnemy: 'bleed',
        usesAnimalForm: true,
        shortTag: 'BLEED',
        description: 'White Wolf dash causing bleed and heavy stagger.',
      },
      {
        id: 'andree-alpha-howl',
        name: 'Alpha Howl',
        category: 'animal',
        mpCost: 18,
        targetType: 'ally-all',
        power: 0,
        applyStatusToAlly: 'haste',
        cleanseDread: 12,
        usesAnimalForm: true,
        shortTag: 'HASTE+',
        description: 'Boosts party ATB speed and attack morale.',
      },
      {
        id: 'andree-pack-rend',
        name: 'Pack Rend',
        category: 'animal',
        mpCost: 22,
        targetType: 'enemy-part',
        power: 2.35,
        hits: 4,
        staggerPower: 28,
        usesAnimalForm: true,
        shortTag: '4-HIT',
        description: '4-hit feral White Wolf combo tearing limb integrity.',
      },
    ],
    limitBreak: {
      id: 'andree-limit',
      name: 'Winter Alpha Barrage',
      category: 'limit',
      mpCost: 0,
      targetType: 'enemy-part',
      power: 3.75,
      hits: 5,
      armorPierce: true,
      staggerPower: 48,
      usesAnimalForm: true,
      shortTag: 'LIMIT',
      description: 'Synchronized rifle blitz & White Wolf alpha finisher.',
    },
  },

  hanako: {
    id: 'hanako',
    displayName: 'Hanako',
    title: 'Agile Gunner & Purple Shadow Wolf',
    animalSpecies: 'purple-wolf',
    animalLabel: 'Purple Wolf',
    accentColor: '#c084fc',
    accentHex: 0xc084fc,
    isDefaultReserve: false,
    baseHp: 490,
    baseMp: 85,
    baseAtk: 52,
    baseDef: 26,
    baseSpd: 1.18,
    basicAttack: {
      id: 'hanako-shot',
      name: 'Twin Pistols',
      category: 'basic',
      mpCost: 0,
      targetType: 'enemy-part',
      power: 0.98,
      hits: 2,
      staggerPower: 10,
      shortTag: '2-HIT',
      description: 'Rapid twin-pistol double tap.',
    },
    humanSkills: [
      {
        id: 'hanako-ricochet',
        name: 'Twin-Pistol Ricochet',
        category: 'human',
        mpCost: 14,
        targetType: 'enemy-all',
        power: 1.15,
        hits: 2,
        staggerPower: 18,
        shortTag: 'MULTI',
        description: 'Ricochets across multiple limbs/heads simultaneously.',
      },
      {
        id: 'hanako-cryo',
        name: 'Cryo-Shot',
        category: 'human',
        mpCost: 12,
        targetType: 'enemy-part',
        power: 1.45,
        delayEnemyAtb: 20,
        applyStatusToEnemy: 'chill',
        staggerPower: 18,
        shortTag: 'SLOW',
        description: 'Chills target, slowing enemy ATB buildup.',
      },
      {
        id: 'hanako-execute',
        name: 'Trick-Shot Execute',
        category: 'human',
        mpCost: 18,
        targetType: 'enemy-part',
        power: 1.6,
        critBonus: 0.35,
        bonusVsStagger: 1.85,
        staggerPower: 14,
        shortTag: 'CRIT+',
        description: 'Massive bonus crit damage vs. staggered targets.',
      },
    ],
    animalSkills: [
      {
        id: 'hanako-phantom-pounce',
        name: 'Phantom Pounce',
        category: 'animal',
        mpCost: 14,
        targetType: 'enemy-part',
        power: 1.65,
        applyStatusToAlly: 'evade',
        staggerPower: 22,
        usesAnimalForm: true,
        shortTag: 'EVADE',
        description: 'Evasive Purple Wolf strike granting dodge against next hit.',
      },
      {
        id: 'hanako-umbral-howl',
        name: 'Umbral Howl',
        category: 'animal',
        mpCost: 15,
        targetType: 'enemy-all',
        power: 0.95,
        applyStatusToEnemy: 'blind',
        staggerPower: 16,
        usesAnimalForm: true,
        shortTag: 'BLIND',
        description: 'Shadow mist blinds multi-eye horrors, lowering accuracy.',
      },
      {
        id: 'hanako-amethyst-fang',
        name: 'Amethyst Fang',
        category: 'animal',
        mpCost: 18,
        targetType: 'enemy-part',
        power: 1.55,
        stripEnemyBuffs: true,
        applyStatusToEnemy: 'weak-exposed',
        staggerPower: 20,
        usesAnimalForm: true,
        shortTag: 'DISPEL',
        description: 'Strips enemy mutations/buffs and exposes weakness.',
      },
    ],
    limitBreak: {
      id: 'hanako-limit',
      name: 'Eclipse Twin-Fang',
      category: 'limit',
      mpCost: 0,
      targetType: 'enemy-all',
      power: 2.85,
      hits: 4,
      critBonus: 0.4,
      staggerPower: 42,
      usesAnimalForm: true,
      shortTag: 'LIMIT',
      description: 'Ricochets through every active limb in Purple Wolf form.',
    },
  },

  julu: {
    id: 'julu',
    displayName: 'Julu',
    title: 'Mystic Healer & Black Storm Crow',
    animalSpecies: 'black-crow',
    animalLabel: 'Black Crow',
    accentColor: '#a78bfa',
    accentHex: 0xa78bfa,
    isDefaultReserve: false,
    baseHp: 460,
    baseMp: 130,
    baseAtk: 46,
    baseDef: 28,
    baseSpd: 1.08,
    basicAttack: {
      id: 'julu-bolt',
      name: 'Frost Bolt',
      category: 'basic',
      mpCost: 0,
      targetType: 'enemy-part',
      power: 0.9,
      staggerPower: 9,
      shortTag: 'MAG',
      description: 'Focused frost shard strike.',
    },
    humanSkills: [
      {
        id: 'julu-mend',
        name: 'Aegis Mend',
        category: 'human',
        mpCost: 16,
        targetType: 'ally-all',
        power: 175,
        isHeal: true,
        shortTag: 'HEAL',
        description: 'Restores HP across the entire active squad.',
      },
      {
        id: 'julu-purify',
        name: 'Purify Dread',
        category: 'human',
        mpCost: 14,
        targetType: 'ally-all',
        power: 70,
        isHeal: true,
        cleanseStatuses: true,
        cleanseDread: 32,
        shortTag: 'CLEANSE',
        description: 'Cleanses Fear/Poison and cuts party Dread sharply.',
      },
      {
        id: 'julu-ward',
        name: 'Sanctuary Ward',
        category: 'human',
        mpCost: 18,
        targetType: 'ally-all',
        power: 0,
        applyStatusToAlly: 'ward',
        shortTag: 'WARD',
        description: 'Reduces incoming horror damage by 35% for the squad.',
      },
    ],
    animalSkills: [
      {
        id: 'julu-sonic-cry',
        name: 'Gale Sonic Cry',
        category: 'animal',
        mpCost: 16,
        targetType: 'enemy-part',
        power: 1.55,
        interruptCast: true,
        staggerPower: 32,
        usesAnimalForm: true,
        shortTag: 'CANCEL',
        description: 'Black Crow aerial screech interrupting boss cast bars.',
      },
      {
        id: 'julu-feather-storm',
        name: 'Glacial Feather Storm',
        category: 'animal',
        mpCost: 24,
        targetType: 'enemy-all',
        power: 1.5,
        applyStatusToEnemy: 'chill',
        staggerPower: 22,
        usesAnimalForm: true,
        shortTag: 'AOE ICE',
        description: 'Wide-area Black Crow ice & wind magic assault.',
      },
      {
        id: 'julu-updraft',
        name: 'Rejuvenating Updraft',
        category: 'animal',
        mpCost: 20,
        targetType: 'ally-all',
        power: 110,
        isHeal: true,
        healMp: 22,
        applyStatusToAlly: 'regen',
        usesAnimalForm: true,
        shortTag: 'REGEN+MP',
        description: 'Healing mist wave restoring HP, MP (+22), and Regen.',
      },
    ],
    limitBreak: {
      id: 'julu-limit',
      name: 'Sanctuary of Wings',
      category: 'limit',
      mpCost: 0,
      targetType: 'ally-all',
      power: 380,
      isHeal: true,
      healMp: 35,
      cleanseStatuses: true,
      cleanseDread: 55,
      applyStatusToAlly: 'ward',
      usesAnimalForm: true,
      shortTag: 'LIMIT',
      description: 'Massive party restore, full Dread purge, MP surge & Ward.',
    },
  },

  mika: {
    id: 'mika',
    displayName: 'Mika',
    title: 'Shadow Scavenger & Tide Dolphin',
    animalSpecies: 'dolphin',
    animalLabel: 'Dolphin',
    accentColor: '#2dd4bf',
    accentHex: 0x2dd4bf,
    isDefaultReserve: false,
    baseHp: 500,
    baseMp: 90,
    baseAtk: 50,
    baseDef: 27,
    baseSpd: 1.22,
    basicAttack: {
      id: 'mika-slash',
      name: 'Raider Strike',
      category: 'basic',
      mpCost: 0,
      targetType: 'enemy-part',
      power: 1.0,
      staggerPower: 11,
      shortTag: 'PHYS',
      description: 'Quick scavenging strike.',
    },
    humanSkills: [
      {
        id: 'mika-siphon',
        name: 'Siphon Strike',
        category: 'human',
        mpCost: 12,
        targetType: 'enemy-part',
        power: 1.45,
        stealKind: 'hp',
        staggerPower: 14,
        shortTag: 'DRAIN',
        description: 'Steals enemy HP (65% of dmg) to heal Mika.',
      },
      {
        id: 'mika-ransack',
        name: 'Ransack / Pilfer',
        category: 'human',
        mpCost: 10,
        targetType: 'enemy-part',
        power: 1.05,
        stealKind: 'scrap-core',
        staggerPower: 10,
        shortTag: 'STEAL',
        description: 'Pilfers Scrap & rare Mutagen Cores for outpost upgrades.',
      },
      {
        id: 'mika-blueprint',
        name: 'Extract Blueprint',
        category: 'human',
        mpCost: 22,
        targetType: 'enemy-part',
        power: 1.1,
        stealKind: 'blueprint',
        staggerPower: 12,
        shortTag: 'SECRET',
        description: 'Tactical steal unlocking a secret prototype weapon (2x when staggered).',
      },
    ],
    animalSkills: [
      {
        id: 'mika-tidal-pounce',
        name: 'Tidal Pounce',
        category: 'animal',
        mpCost: 15,
        targetType: 'enemy-part',
        power: 1.75,
        critBonus: 0.35,
        doubleStealSetup: true,
        staggerPower: 26,
        usesAnimalForm: true,
        shortTag: '2x STEAL',
        description: 'Dolphin surging lunge: high-crit + doubles next steal odds.',
      },
      {
        id: 'mika-sonar-pulse',
        name: 'Abyssal Sonar Pulse',
        category: 'animal',
        mpCost: 16,
        targetType: 'enemy-part',
        power: 1.4,
        interruptCast: true,
        staggerPower: 24,
        usesAnimalForm: true,
        shortTag: 'SONAR',
        description: 'High-frequency Dolphin pulse staggering & exposing limbs.',
      },
    ],
    limitBreak: {
      id: 'mika-limit',
      name: 'Abyssal Heist',
      category: 'limit',
      mpCost: 0,
      targetType: 'enemy-part',
      power: 3.1,
      hits: 3,
      stealKind: 'blueprint',
      doubleStealSetup: true,
      staggerPower: 36,
      usesAnimalForm: true,
      shortTag: 'LIMIT',
      description: 'Tidal strike with boosted guaranteed core + blueprint steal roll.',
    },
  },

  yuka: {
    id: 'yuka',
    displayName: 'Yuka',
    title: 'Combat Engineer & Tactical Architect',
    animalSpecies: null,
    animalLabel: null,
    accentColor: '#fb7185',
    accentHex: 0xfb7185,
    isDefaultReserve: false,
    baseHp: 580,
    baseMp: 95,
    baseAtk: 48,
    baseDef: 36,
    baseSpd: 0.96,
    basicAttack: {
      id: 'yuka-carbine',
      name: 'Rivet Carbine',
      category: 'basic',
      mpCost: 0,
      targetType: 'enemy-part',
      power: 1.0,
      staggerPower: 13,
      shortTag: 'PHYS',
      description: 'Armor-chipping engineer carbine shot.',
    },
    humanSkills: [
      {
        id: 'yuka-mine',
        name: 'Deploy Proximity Mine',
        category: 'human',
        mpCost: 14,
        targetType: 'field',
        power: 2.2,
        deployMine: true,
        staggerPower: 42,
        shortTag: 'TRAP 3D',
        description: 'Places a 3D explosive mine that auto-triggers on melee lunges.',
      },
      {
        id: 'yuka-cryo-bomb',
        name: 'Cluster Cryo-Bomb',
        category: 'human',
        mpCost: 20,
        targetType: 'enemy-all',
        power: 1.55,
        armorPierce: true,
        applyStatusToEnemy: 'chill',
        staggerPower: 28,
        shortTag: 'AOE SHATTER',
        description: 'AoE frost charge shattering armor & multiple extremities.',
      },
      {
        id: 'yuka-barrier',
        name: 'Erect Tactical Barrier',
        category: 'human',
        mpCost: 18,
        targetType: 'field',
        power: 0,
        erectBarrierHp: 280,
        shortTag: 'WALL 3D',
        description: 'Spawns a physical 3D snow/steel wall (280 HP) absorbing hits.',
      },
    ],
    animalSkills: [],
    limitBreak: {
      id: 'yuka-limit',
      name: 'Orbital Thermal Strike',
      category: 'limit',
      mpCost: 0,
      targetType: 'enemy-all',
      power: 2.95,
      armorPierce: true,
      erectBarrierHp: 240,
      cleanseDread: 25,
      staggerPower: 45,
      shortTag: 'LIMIT',
      description: 'Blasts all limbs, restores Dread, & fortifies the 3D barrier.',
    },
  },

  nuku: {
    id: 'nuku',
    displayName: 'Nuku',
    title: 'Reserve Recon & Overwatch',
    animalSpecies: null,
    animalLabel: null,
    accentColor: '#818cf8',
    accentHex: 0x818cf8,
    isDefaultReserve: true,
    baseHp: 510,
    baseMp: 90,
    baseAtk: 51,
    baseDef: 30,
    baseSpd: 1.12,
    basicAttack: {
      id: 'nuku-shot',
      name: 'Recon Burst',
      category: 'basic',
      mpCost: 0,
      targetType: 'enemy-part',
      power: 1.02,
      staggerPower: 11,
      shortTag: 'PHYS',
      description: 'Disciplined reserve rifle fire.',
    },
    humanSkills: [
      {
        id: 'nuku-covering',
        name: 'Covering Shot',
        category: 'human',
        mpCost: 12,
        targetType: 'enemy-part',
        power: 1.5,
        delayEnemyAtb: 24,
        staggerPower: 18,
        shortTag: 'DELAY',
        description: 'Suppressive sniper round pushing back enemy ATB.',
      },
      {
        id: 'nuku-triage',
        name: 'Field Triage',
        category: 'human',
        mpCost: 14,
        targetType: 'ally-all',
        power: 125,
        isHeal: true,
        cleanseDread: 16,
        shortTag: 'HEAL',
        description: 'Emergency combat stims restoring squad HP & calm.',
      },
      {
        id: 'nuku-flash',
        name: 'Flash Grenade',
        category: 'human',
        mpCost: 16,
        targetType: 'enemy-all',
        power: 1.1,
        applyStatusToEnemy: 'blind',
        interruptCast: true,
        staggerPower: 22,
        shortTag: 'STUN/BLIND',
        description: 'Blinds the horror and interrupts incoming screech casts.',
      },
    ],
    animalSkills: [],
    limitBreak: {
      id: 'nuku-limit',
      name: 'Overwatch Volley',
      category: 'limit',
      mpCost: 0,
      targetType: 'enemy-all',
      power: 2.75,
      hits: 4,
      delayEnemyAtb: 35,
      staggerPower: 38,
      shortTag: 'LIMIT',
      description: 'High-caliber overwatch sweep staggering every limb.',
    },
  },
};

export const ACTIVE_PARTY_IDS: CharacterId[] = ['andree', 'hanako', 'julu', 'mika', 'yuka'];
export const RESERVE_PARTY_ID: CharacterId = 'nuku';

export function getHeroWeaponBonus(heroId: CharacterId, inventory: SalvageInventory): number {
  let best = 0;
  for (const w of inventory.secretWeapons) {
    if (w.forHero === heroId && w.atkBonus > best) {
      best = w.atkBonus;
    }
  }
  return best;
}
