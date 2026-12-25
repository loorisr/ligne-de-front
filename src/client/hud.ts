import {
  AGES,
  AGE_UP,
  BASE_POWER,
  BUILDINGS,
  COMMS_SIGHT,
  FIBER_RANGE,
  HACK_TICKS,
  MAX_POP,
  MEN_CAP,
  SABOTAGE_TICKS,
  SATS,
  TECHS,
  TPS,
  TRADER_MAX,
  UNITS,
  type AgeId,
  type BuildingKind,
  type Cost,
  type TechId,
  type UnitKind,
} from '../sim/data';
import { F_DEPLOYED, F_FIBER, F_MENDING, F_TRENCH, F_UNMASKED, ORDER_LABELS, type Cargo, type Intel, type MyState, type OrbitView, type OwnBuilding, type SiloView } from '../sim/snapshot';
import { loadOf } from '../sim/supply';
import { armorFactor, damageFactor, extraSight, type TechLevels } from '../sim/tech';
import type { Loot } from '../sim/types';
import type { BuildingView, UnitView } from '../render/view';
import { GRID, keyLabel } from './keys';

export interface CommandButton {
  slot: number;
  title: string;
  desc: string;
  cost?: Cost;
  image?: string;
  icon?: string;
  /** Raison d'indisponibilité affichée dans l'infobulle. */
  locked?: string;
  active?: boolean;
  /** Secondes de recharge restantes, affichées sur le bouton. */
  wait?: number;
  /** Gain annoncé à la place du coût. */
  gain?: string;
  /** Niveau visé par une étude, affiché en coin. */
  level?: number;
  /** Plus rien à étudier. */
  done?: boolean;
  /** Second clic attendu pour confirmer. */
  alarm?: boolean;
  run: () => void;
}

export interface Selection {
  units: UnitView[];
  building: BuildingView | null;
  own: OwnBuilding | null;
  mine: boolean;
  /** Nom et relation du propriétaire, si ce n'est pas le joueur. */
  tag: string;
  /** Ce que voit notre espion depuis le bâtiment choisi, ou depuis sa cachette s'il est lui-même choisi. */
  intel: Intel | null;
  /** Satellite de la station choisie. */
  orbit: OrbitView | null;
  /** État du silo intercontinental choisi : il est public. */
  silo: SiloView | null;
  /** Passagers de nos transports. */
  cargo: Map<number, Cargo['crew']>;
}

export const ICONS = {
  attack: '<svg viewBox="0 0 24 24"><path d="M5 5l11 11M19 5L8 16" stroke="#1b2128" stroke-width="2.4"/><path d="M4 16l4 4M20 16l-4 4" stroke="#b22d25" stroke-width="3"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" fill="#b22d25"/><path d="M8 12h8" stroke="#fff" stroke-width="3"/></svg>',
  hold: '<svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="#5f7a8e"/><path d="M12 6v12" stroke="#fff" stroke-width="2"/></svg>',
  land: '<svg viewBox="0 0 24 24"><path d="M3 20h18" stroke="#1b2128" stroke-width="2.6"/><path d="M4 5l5 1 4 4 5 2c2 1 3 3 1 3L6 12z" fill="#5f7a8e"/><path d="M9 16l3 3 3-3" stroke="#b22d25" stroke-width="2.2" fill="none"/></svg>',
  wings: '<svg viewBox="0 0 24 24"><path d="M11 2h2l1 6 8 5v2l-8-2-.6 5 2.6 2v1.6h-8V20l2.6-2-.6-5-8 2v-2l8-5z" fill="#3f5563"/><circle cx="5" cy="13" r="1.6" fill="#b22d25"/><circle cx="19" cy="13" r="1.6" fill="#b22d25"/></svg>',
  age: '<svg viewBox="0 0 24 24"><path d="M12 2l1.5 2.6 3-.4.8 2.9 2.7 1.2-1 2.8 1.7 2.4-2.4 1.8.1 3-3 .4-1.5 2.6L12 20l-1.9 1.3-1.5-2.6-3-.4.1-3-2.4-1.8L5 11.1 4 8.3l2.7-1.2.8-2.9 3 .4z" fill="#8a6a2c"/><circle cx="12" cy="12" r="5.2" fill="#efe3c4"/><path d="M12 8.2v7M8.8 11.2L12 8l3.2 3.2" stroke="#b22d25" stroke-width="2.2" fill="none"/></svg>',
  drone: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="#3f5563" stroke-width="2"/><path d="M8.5 9h7v6h-7z" fill="#3f5563"/><circle cx="5.5" cy="5.5" r="3.2" fill="none" stroke="#1b2128" stroke-width="1.6"/><circle cx="18.5" cy="5.5" r="3.2" fill="none" stroke="#1b2128" stroke-width="1.6"/><circle cx="5.5" cy="18.5" r="3.2" fill="none" stroke="#1b2128" stroke-width="1.6"/><circle cx="18.5" cy="18.5" r="3.2" fill="none" stroke="#1b2128" stroke-width="1.6"/><path d="M10.5 11h3v2h-3z" fill="#b22d25"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M14 5l7 7-7 7v-4.5H4v-5h10z" fill="#5f7a8e"/><path d="M4 3h7v3H4zM4 18h7v3H4z" fill="#b22d25"/></svg>',
  rotor: '<svg viewBox="0 0 24 24"><path d="M2 5h20" stroke="#1b2128" stroke-width="1.8"/><path d="M12 5v3" stroke="#1b2128" stroke-width="2"/><path d="M6 13c0-3 3-5 7-5 4 0 6 3 6 6s-2 4-5 4H9c-2 0-3-2-3-5z" fill="#3f5563"/><path d="M1 10l6 2v3l-6-2z" fill="#3f5563"/><path d="M13 9.500c3 0 4.500 1.500 4.500 4H13z" fill="#efe3c4"/><path d="M7 21h12M9 18v3M15 18v3" stroke="#b22d25" stroke-width="1.8"/></svg>',
  satellite: '<svg viewBox="0 0 24 24"><path d="M9 9l6 6-3 3-6-6z" fill="#3f5563"/><path d="M3 5l4-3 4 4-4 4zM14 17l4-4 4 4-3 4z" fill="#5f7a8e"/><path d="M13 5a8 8 0 016 6M14 1.500a12 12 0 018.500 8.500" stroke="#b22d25" stroke-width="1.8" fill="none"/></svg>',
  cruise: '<svg viewBox="0 0 24 24"><path d="M3 18L15 6l5-2-2 5L6 21z" fill="#3f5563"/><path d="M8 9l3 3M12 13l4 4-3 .5-3-3z" stroke="#3f5563" stroke-width="2.4" fill="#5f7a8e"/><path d="M7 8l4 1-2 3z" fill="#5f7a8e"/><path d="M2 22l4-1.500-2.500-2.500z" fill="#b22d25"/></svg>',
  watch: '<svg viewBox="0 0 24 24"><path d="M9 3h6v5H9z" fill="#c79a3a"/><path d="M1 4h7v3H1zM16 4h7v3h-7z" fill="#3f6f9e"/><path d="M12 9L4 21h16z" fill="#8fb3a0"/><path d="M12 9L4 21M12 9l8 12" stroke="#1b2128" stroke-width="1.600"/><path d="M7 21c1.500-2.500 8.500-2.500 10 0-1.500 2.500-8.500 2.500-10 0z" fill="#efe3c4" stroke="#1b2128" stroke-width="1.200"/><circle cx="12" cy="21" r="1.500" fill="#b22d25"/></svg>',
  nav: '<svg viewBox="0 0 24 24"><path d="M9 2h6v5H9z" fill="#c79a3a"/><path d="M1 3h7v3H1zM16 3h7v3h-7z" fill="#3f6f9e"/><circle cx="12" cy="16" r="6" fill="#efe3c4" stroke="#1b2128" stroke-width="1.800"/><path d="M12 8.500v4M12 19.500v4M4.500 16h4M15.500 16h4" stroke="#b22d25" stroke-width="2.200"/><circle cx="12" cy="16" r="1.600" fill="#b22d25"/></svg>',
  comms: '<svg viewBox="0 0 24 24"><path d="M9 2h6v5H9z" fill="#c79a3a"/><path d="M1 3h7v3H1zM16 3h7v3h-7z" fill="#3f6f9e"/><path d="M9 11.500c1.800-1.500 4.200-1.500 6 0M6.500 14.500c3.200-3 7.800-3 11 0M4 17.500c4.600-4.400 11.400-4.400 16 0" stroke="#1b2128" stroke-width="2" fill="none"/><circle cx="12" cy="20.500" r="2.400" fill="#b22d25"/></svg>',
  asat: '<svg viewBox="0 0 24 24"><path d="M14 3h5v5h-5z" fill="#c79a3a" transform="rotate(18 16 5)"/><path d="M7 2.500l6 1.500-.8 3-6-1.500zM20 6.500l4 1-.8 3-4-1z" fill="#3f6f9e"/><path d="M4 21l8-9 2.500-1-.7 2.700L6 22z" fill="#3f5563"/><path d="M1.500 23.500l3-4 2 2z" fill="#e08a2c"/><path d="M16.500 9.500l.6 3 2.400-1.600-.4 3 3 .2-2.600 1.700 1.800 2.400-3-.4-.6 3-1.600-2.600-2.400 1.800.4-3-3-.2 2.600-1.700" fill="#b22d25"/></svg>',
  icbm: '<svg viewBox="0 0 24 24"><path d="M12 0c2.500 2 3.500 4.500 3.500 8v8h-7V8c0-3.500 1-6 3.500-8z" fill="#efe3c4" stroke="#1b2128" stroke-width="1.500"/><path d="M12 0c1.500 1.300 2.500 2.800 3 4.500H9C9.500 2.800 10.500 1.300 12 0z" fill="#b22d25"/><path d="M8.500 11L5 15v4l3.500-2zM15.500 11l3.500 4v4l-3.500-2z" fill="#3f5563"/><path d="M8.500 10h7v2.500h-7z" fill="#3f5563"/><path d="M9.500 17h5l-1 4-1.500 3-1.500-3z" fill="#e08a2c"/></svg>',
  cyber: '<svg viewBox="0 0 24 24"><path d="M2 3h20v13H2z" fill="#3f5563"/><path d="M4 5h16v9H4z" fill="#1b2730"/><path d="M8 20h8v2H8zM10.500 16h3v4h-3z" fill="#3f5563"/><path d="M13.500 5.500l-5 5h3l-1.500 4 5.500-5.500h-3l2-3.500z" fill="#7fe0ff"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M10 5l-7 7 7 7v-4.5h10v-5H10z" fill="#5f7a8e"/></svg>',
  fiber: '<svg viewBox="0 0 24 24"><circle cx="8" cy="12" r="6" fill="#5f7a8e"/><circle cx="8" cy="12" r="2.2" fill="#efe3c4"/><path d="M8 6h6c6 0 1 9 8 9" stroke="#b22d25" stroke-width="2" fill="none"/></svg>',
  radio: '<svg viewBox="0 0 24 24"><path d="M12 11l4 10H8z" fill="#3f5563"/><circle cx="12" cy="9" r="2" fill="#b22d25"/><path d="M7.5 13a6 6 0 010-8M16.5 13a6 6 0 000-8M4.5 15.5a10 10 0 010-13M19.5 15.5a10 10 0 000-13" stroke="#1b2128" stroke-width="1.7" fill="none"/></svg>',
  fuel: '<svg viewBox="0 0 24 24"><path d="M4 3h9v18H4z" fill="#b22d25"/><path d="M6 5h5v5H6z" fill="#efe3c4"/><path d="M3 21h11v1.500H3z" fill="#1b2128"/><path d="M13 12h2.500v5.500a1.6 1.6 0 003.2 0V9L16 6" stroke="#1b2128" stroke-width="1.7" fill="none"/><path d="M8.5 13c1.3 1.9 2 2.8 2 3.900a2 2 0 01-4 0c0-1.1.7-2 2-3.900z" fill="#f0c65a"/></svg>',
  oilOut: '<svg viewBox="0 0 24 24"><path d="M3 5h9v15H3z" fill="#2f5d73"/><path d="M2 8h11v2H2zM2 15h11v2H2z" fill="#1b2128"/><path d="M14 12.500h8M18.500 8.500l4 4-4 4" stroke="#3f8a4c" stroke-width="2.800" fill="none"/></svg>',
  oilIn: '<svg viewBox="0 0 24 24"><path d="M12 5h9v15h-9z" fill="#2f5d73"/><path d="M11 8h11v2H11zM11 15h11v2H11z" fill="#1b2128"/><path d="M0.500 12.500h8M5 8.500l4 4-4 4" stroke="#b22d25" stroke-width="2.800" fill="none"/></svg>',
  recruit: '<svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="4" fill="#d8a57f"/><path d="M4.500 6c.5-3.500 2.500-4.500 4.500-4.500s4 1 4.500 4.500z" fill="#5f7a8e"/><path d="M1.500 22c0-6 3-9 7.500-9s7.500 3 7.500 9z" fill="#3f5563"/><path d="M19 6v8M15 10h8" stroke="#3f8a4c" stroke-width="2.800"/></svg>',
  route: '<svg viewBox="0 0 24 24"><path d="M5 20C5 12 19 15 19 6" stroke="#1b2128" stroke-width="2.200" stroke-dasharray="3.500 2.200" fill="none"/><circle cx="5" cy="20" r="3" fill="#3f8a4c"/><path d="M19 0c-2.800 0-4.500 2-4.500 4.500C14.500 7.500 19 11 19 11s4.500-3.500 4.500-6.500C23.500 2 21.800 0 19 0z" fill="#b22d25"/><circle cx="19" cy="4.300" r="1.700" fill="#efe3c4"/></svg>',
  tanker: '<svg viewBox="0 0 24 24"><rect x="1" y="6" width="14" height="8.5" rx="3.5" fill="#efe3c4" stroke="#3f5563" stroke-width="1.6"/><path d="M16 8h3.500l3 3.500v4H16z" fill="#3f5563"/><path d="M1 15.500h21.500v2H1z" fill="#3f5563"/><circle cx="5" cy="18.5" r="2.3" fill="#1b2128"/><circle cx="10" cy="18.5" r="2.3" fill="#1b2128"/><circle cx="19" cy="18.5" r="2.3" fill="#1b2128"/><path d="M8 7.500c1.2 1.7 1.8 2.5 1.8 3.500a1.8 1.8 0 01-3.6 0c0-1 .6-1.8 1.8-3.500z" fill="#b22d25"/></svg>',
  crate: '<svg viewBox="0 0 24 24"><path d="M2 9h20v12H2z" fill="#4d5f6b"/><path d="M2 13h20v3H2z" fill="#e08a2c"/><path d="M9.500 9V5.500h5V9" stroke="#1b2128" stroke-width="2.200" fill="none"/></svg>',
  give: '<svg viewBox="0 0 24 24"><path d="M9 11h13v10H9z" fill="#4d5f6b"/><path d="M9 14.500h13v2.500H9z" fill="#e08a2c"/><path d="M2 6h11M9 1.500L13.500 6 9 10.500" stroke="#3f8a4c" stroke-width="2.800" fill="none"/></svg>',
  take: '<svg viewBox="0 0 24 24"><path d="M9 11h13v10H9z" fill="#4d5f6b"/><path d="M9 14.500h13v2.500H9z" fill="#e08a2c"/><path d="M14 6H3M7 1.500L2.500 6 7 10.500" stroke="#b22d25" stroke-width="2.800" fill="none"/></svg>',
  wrench: '<svg viewBox="0 0 24 24"><path d="M21.500 6.500a5.500 5.500 0 01-7.300 5.200L6.500 19.900a2.300 2.300 0 01-3.300-3.300l8.200-7.700a5.500 5.500 0 016.900-7.100l-3.300 3.300.6 2.700 2.700.6 3.200-1.900z" fill="#3f5563"/><circle cx="4.900" cy="18.300" r="1" fill="#efe3c4"/></svg>',
  infiltrate: '<svg viewBox="0 0 24 24"><path d="M12 3h9v18h-9z" fill="#5f7a8e"/><path d="M14 5h5v14h-5z" fill="#1b2128"/><path d="M2 14h9M7.500 9.500L12 14l-4.500 4.500" stroke="#b22d25" stroke-width="2.6" fill="none"/></svg>',
  board: '<svg viewBox="0 0 24 24"><path d="M1 13h15l4 4v3H1z" fill="#5f7a8e"/><circle cx="5" cy="20.5" r="2.2" fill="#1b2128"/><circle cx="11" cy="20.5" r="2.2" fill="#1b2128"/><circle cx="17" cy="20.5" r="2.2" fill="#1b2128"/><path d="M8.5 1.500v8M4.500 6l4 4 4-4" stroke="#3f8a4c" stroke-width="2.6" fill="none"/><circle cx="17.5" cy="4" r="2.300" fill="#b22d25"/><path d="M14 12c0-3 1.500-5 3.500-5s3.500 2 3.500 5z" fill="#b22d25"/></svg>',
  drop: '<svg viewBox="0 0 24 24"><path d="M1 3h9l3 3v4H1z" fill="#5f7a8e"/><circle cx="4" cy="11" r="1.900" fill="#1b2128"/><circle cx="9.500" cy="11" r="1.900" fill="#1b2128"/><path d="M4 15.500c.5 4 3.500 5.500 7 5.500" stroke="#3f8a4c" stroke-width="2.200" stroke-dasharray="2.600 1.800" fill="none"/><path d="M17.500 23s-5-5-5-8.500a5 5 0 0110 0c0 3.500-5 8.500-5 8.500z" fill="#b22d25"/><circle cx="17.500" cy="14.500" r="1.900" fill="#efe3c4"/></svg>',
  leave: '<svg viewBox="0 0 24 24"><path d="M3 3h9v18H3z" fill="#5f7a8e"/><path d="M5 5h5v14H5z" fill="#1b2128"/><path d="M11 12h10M16.500 7.500L21 12l-4.500 4.500" stroke="#3f8a4c" stroke-width="2.6" fill="none"/></svg>',
  sabotage: '<svg viewBox="0 0 24 24"><path d="M4 10h4v11H4zM9 10h4v11H9zM14 10h4v11h-4z" fill="#b22d25"/><path d="M3 13h16v3H3z" fill="#efe3c4"/><path d="M11 10V7c0-3 4-4 7-3" stroke="#1b2128" stroke-width="1.8" fill="none"/><path d="M20 0l.8 2.400L23.300 2l-1.500 2 1.500 2-2.500-.4L20 8l-.8-2.400L16.700 6l1.500-2-1.500-2 2.500.4z" fill="#f0c65a"/></svg>',
  steal: '<svg viewBox="0 0 24 24"><path d="M2 6h7l2 2.500h11V20H2z" fill="#8a6a2c"/><path d="M4 10.500h16l-1.500 8h-13z" fill="#efe3c4"/><path d="M12 11v5M9 14l3 3 3-3" stroke="#b22d25" stroke-width="2.2" fill="none"/></svg>',
  hat: '<svg viewBox="0 0 24 24"><path d="M6 14l1.500-8.500c1.500-2 3 0 4.500 0s3-2 4.500 0L18 14z" fill="#3f5563"/><path d="M6.300 11.500h11.400L18 14H6z" fill="#b22d25"/><path d="M1.500 14.500c6 3 15 3 21 0-1 4-6 5-10.500 5s-9.500-1-10.500-5z" fill="#1b2128"/></svg>',
  mining: '<svg viewBox="0 0 24 24"><path d="M3 20l6-7 4 3 3-4 5 8z" fill="#5f7a8e"/><path d="M12 13L5 6" stroke="#8a6440" stroke-width="2.6"/><path d="M1.500 9.500C3 5 7 1.500 12 2 8.500 3.500 5 7 3.500 11z" fill="#1b2128"/><path d="M15 14l1 3 3 .5-2.500 1.500" stroke="#f0c65a" stroke-width="1.6" fill="none"/></svg>',
  optics: '<svg viewBox="0 0 24 24"><path d="M2 8h8v10H2zM14 8h8v10h-8z" fill="#3f5563"/><path d="M4 5h4v3H4zM16 5h4v3h-4zM10 10h4v4h-4z" fill="#1b2128"/><circle cx="6" cy="14" r="2.800" fill="#efe3c4"/><circle cx="18" cy="14" r="2.800" fill="#efe3c4"/><circle cx="6" cy="14" r="1.200" fill="#b22d25"/><circle cx="18" cy="14" r="1.200" fill="#b22d25"/></svg>',
  concrete: '<svg viewBox="0 0 24 24"><path d="M2 20V11l4-6h12l4 6v9z" fill="#a7a496"/><path d="M2 20V11h20v9z" fill="#8d8a7d"/><path d="M6 13h12v3H6z" fill="#1b2128"/><path d="M1 20h22v2H1z" fill="#3f5563"/><path d="M9 5v3M15 5v3" stroke="#b22d25" stroke-width="1.800"/></svg>',
  arms: '<svg viewBox="0 0 24 24"><path d="M3 21V11c0-3 1-6 2.500-8C7 5 8 8 8 11v10zM9.500 21V11c0-3 1-6 2.500-8 1.500 2 2.500 5 2.500 8v10zM16 21V11c0-3 1-6 2.500-8C20 5 21 8 21 11v10z" fill="#c79a3a"/><path d="M3 11c0-3 1-6 2.500-8C7 5 8 8 8 11zM9.500 11c0-3 1-6 2.500-8 1.500 2 2.500 5 2.500 8zM16 11c0-3 1-6 2.500-8C20 5 21 8 21 11z" fill="#b22d25"/><path d="M3 18.500h5M9.500 18.500h5M16 18.500h5" stroke="#6d5320" stroke-width="1.500"/></svg>',
  vest: '<svg viewBox="0 0 24 24"><path d="M4 12c0-6 4-9 8-9s8 3 8 9l2 2.500H2z" fill="#5f7a8e"/><path d="M10.500 2.500h3l1 9h-5z" fill="#3f5563"/><path d="M6 16h12l-1.500 6h-9z" fill="#3f5563"/><path d="M6 16h12v2H6z" fill="#b22d25"/></svg>',
  armor: '<svg viewBox="0 0 24 24"><path d="M3 5l13-2 5 9-5 9-13-2z" fill="#5f7a8e"/><path d="M3 5l13-2 1.700 3L4.500 8zM3 19l13 2 1.700-3L4.500 16z" fill="#3f5563"/><circle cx="7" cy="12" r="1.200" fill="#1b2128"/><circle cx="12" cy="12" r="1.200" fill="#1b2128"/><path d="M23 12h-5M20 9l-2.500 3L20 15" stroke="#b22d25" stroke-width="2" fill="none"/></svg>',
  shells: '<svg viewBox="0 0 24 24"><path d="M7 21V11c0-4 2-7 5-10 3 3 5 6 5 10v10z" fill="#3f5563"/><path d="M7 11c0-4 2-7 5-10 3 3 5 6 5 10z" fill="#b22d25"/><path d="M6.500 16h11v2.500h-11z" fill="#c79a3a"/><path d="M6 21h12v1.500H6z" fill="#1b2128"/></svg>',
  engines: '<svg viewBox="0 0 24 24"><path d="M12 2l1.500 3 3.200-1 .3 3.300 3.300.7-1.300 3 2.500 2-2.500 2.200 1.300 3-3.300.8-.3 3.200-3.200-.9L12 24l-1.500-2.700-3.200.9L7 19l-3.300-.8 1.300-3L2.500 13 5 11l-1.300-3L7 7.300 7.300 4l3.200 1z" fill="#3f5563"/><circle cx="12" cy="13" r="4.600" fill="#efe3c4"/><path d="M12 13l2.500-3" stroke="#b22d25" stroke-width="2"/><circle cx="12" cy="13" r="1.300" fill="#1b2128"/></svg>',
  demolish: '<svg viewBox="0 0 24 24"><path d="M4 20h16v-6l-4 2-2-5-3 3-3-4-4 4z" fill="#47525b"/><path d="M12 2l1 4 4-2-2 4 4 1-4 2" stroke="#b22d25" stroke-width="1.8" fill="none"/></svg>',
};

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Espaces insécables : un nombre et son unité, un signe double et son mot restent sur la même ligne. */
const tidy = (s: string): string => s.replace(/(\d) (?=(s|%|acier|pétrole)(?![\p{L}]))/gu, '$1\u00a0').replace(/ (?=[!?»])/g, '\u00a0');

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function costText(c: Cost): string {
  const parts: string[] = [];
  if (c.steel) parts.push(`${c.steel} acier`);
  if (c.oil) parts.push(`${c.oil} pétrole`);
  if (c.men) parts.push(`${c.men} homme${c.men > 1 ? 's' : ''}`);
  return parts.join(', ');
}

/** « 120 acier », « le procédé Blindage incliné ». */
export function lootText(l: Loot, mine: TechLevels): string {
  if (l.tech) return `le procédé « ${TECHS[l.tech].levels[mine[l.tech] ?? 0]?.name ?? TECHS[l.tech].name} »`;
  return costText({ steel: l.steel, oil: l.oil, men: 0 });
}

/** « Au quartier général, passe à la Guerre froide (600 acier, 170 pétrole). » */
const advance = (age: AgeId): string => `Au quartier général, passe à la ${AGES[age - 1].name} (${costText(AGE_UP[age]!.cost)}).`;

const STEPS: { text: string; done: (h: Progress) => boolean; skip?: (h: Progress) => boolean }[] = [
  { text: 'Clique sur ton quartier général et forme des sapeurs.', done: (h) => h.workers >= 8 },
  { text: 'Choisis des sapeurs et construis une caserne.', done: (h) => h.barracks },
  { text: 'Ouvre la diplomatie (N) et propose une trêve ou une alliance.', done: (h) => h.talks === true, skip: (h) => h.talks === null },
  { text: 'Bâtis un derrick sur la flaque de pétrole.', done: (h) => h.derrick },
  { text: 'Forme au moins 6 combattants à la caserne.', done: (h) => h.army >= 6 },
  { text: 'Creuse une tranchée entre ta base et le centre de la carte et envoie-y ton infanterie.', done: (h) => h.trench >= 3 },
  { text: 'Construis un arsenal pour les canons et les chars.', done: (h) => h.arsenal },
  { text: "Construis un marché et forme un camion marchand : il part seul charger au poste frontière et rapporte de l'acier. La pastille verte et blanche de la mini-carte t'indique où.", done: (h) => h.traders >= 1 },
  { text: "Étudie une amélioration : les boutons marqués I au quartier général, à la caserne et à l'arsenal.", done: (h) => h.techs >= 1 },
  { text: advance(2), done: (h) => h.age >= 2, skip: (h) => h.last < 2 },
  { text: "Bâtis un aérodrome, ou une batterie antiaérienne si l'ennemi a des avions.", done: (h) => h.airfield, skip: (h) => h.last < 2 },
  { text: 'Forme un espion à la caserne et glisse-le dans un bâtiment ennemi, par les côtés de la carte.', done: (h) => h.hidden },
  { text: "Dès cet âge, les véhicules brûlent du carburant : forme un camion-citerne à l'arsenal, il les sert tout seul.", done: (h) => h.trucks >= 1, skip: (h) => h.last < 2 },
  { text: "Charge six soldats dans un blindé de transport (semi-chenillé, puis véhicule blindé) et lance une marche d'attaque : ils descendent seuls au contact.", done: (h) => h.rode, skip: (h) => h.last < 2 },
  { text: "Bâtis une centrale électrique avant de multiplier radars et missiles : sans courant, ils s'éteignent.", done: (h) => h.powerplant, skip: (h) => h.last < 2 },
  { text: 'Bâtis une raffinerie : trois derricks y donnent moitié plus de pétrole.', done: (h) => h.refinery, skip: (h) => h.last < 2 },
  { text: "Bâtis une base avancée derrière le front : elle fait le plein et répare les véhicules. Forme-lui un camion de pièces : il la garnit tout seul, comme les camions-citernes.", done: (h) => h.fob, skip: (h) => h.last < 2 },
  { text: advance(3), done: (h) => h.age >= 3, skip: (h) => h.last < 3 },
  { text: 'Bâtis un héliport. Surveille ton pétrole : chaque plein en consomme, et sans pétrole les appareils restent au sol.', done: (h) => h.heliport, skip: (h) => h.last < 3 || h.first > 4 },
  { text: advance(4), done: (h) => h.age >= 4, skip: (h) => h.last < 4 },
  { text: "Bâtis une station satellite et photographie la base ennemie. La station peut aussi guider tes obus ou tes drones.", done: (h) => h.satellite, skip: (h) => h.last < 4 || h.first > 4 },
  { text: advance(5), done: (h) => h.age === 5, skip: (h) => h.last < 5 },
  { text: "Forme des pilotes de drones à la caserne. Un drone de reconnaissance leur montre l'ennemi de loin.", done: (h) => h.pilots >= 2, skip: (h) => h.last < 5 },
  { text: 'Protège-toi des drones ennemis avec un brouilleur mobile ou une station de brouillage.', done: (h) => h.jammer, skip: (h) => h.last < 5 },
  { text: "Bâtis un datacenter : recherches et drones avancent plus vite, et une cyberattaque éteint la défense ennemie au moment de l'assaut.", done: (h) => h.datacenter, skip: (h) => h.last < 5 },
  { text: "Bâtis une batterie antimissile près de ton quartier général : elle arrête un missile intercontinental qui vise à moins de 13 cases.", done: (h) => h.abm, skip: (h) => !h.doom || h.last < 3 },
  { text: 'Détruis le QG, les casernes et les arsenaux ennemis.', done: () => false },
];

export interface Progress {
  /** Null quand il n'y a rien à négocier. */
  talks: boolean | null;
  workers: number;
  army: number;
  barracks: boolean;
  derrick: boolean;
  trench: number;
  arsenal: boolean;
  age: AgeId;
  /** Premier et dernier âges de cette partie. */
  first: AgeId;
  last: AgeId;
  airfield: boolean;
  heliport: boolean;
  satellite: boolean;
  datacenter: boolean;
  /** Missiles intercontinentaux autorisés, et batterie antimissile bâtie. */
  doom: boolean;
  abm: boolean;
  pilots: number;
  jammer: boolean;
  trucks: number;
  /** Camions marchands. */
  traders: number;
  powerplant: boolean;
  refinery: boolean;
  fob: boolean;
  /** Niveaux d'amélioration étudiés, et espion déjà entré quelque part. */
  techs: number;
  hidden: boolean;
  /** Des soldats ont déjà embarqué. */
  rode: boolean;
}

/** Leurre ennemi que nous avons reconnu. */
const FAKE = 'Une maquette : nos troupes ne gâchent plus rien dessus, sauf sur ton ordre.';

/** Met à jour sans recréer les éléments : un clic en cours n'est jamais perdu. */
export function morph(old: Element, next: Element): void {
  if (old.childNodes.length !== next.childNodes.length) {
    old.replaceChildren(...next.childNodes);
    return;
  }
  const pairs = [...old.childNodes].map((a, i) => [a, next.childNodes[i]] as const);
  for (const [a, b] of pairs) {
    if (a.nodeName !== b.nodeName) {
      a.replaceWith(b);
    } else if (a instanceof Element && b instanceof Element) {
      for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
      for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
      morph(a, b);
    } else if (a.nodeValue !== b.nodeValue) {
      a.nodeValue = b.nodeValue;
    }
  }
}

/** Panneaux de l'interface. Ne connaît ni la simulation ni la 3D. */
export class Hud {
  portraits = new Map<string, string>();
  /** Notre satellite de communications est en service. */
  comms = false;
  /** Vignette aux couleurs d'un autre camp. */
  portraitOf: (kind: UnitKind | BuildingKind, owner: number) => string = (k) => this.portrait(k);
  onQueueCancel: (building: number, index: number) => void = () => {};
  onNarrow: (kind: UnitKind, remove: boolean) => void = () => {};
  /** Mode test : les réserves sont sans limite. */
  free = false;
  /** Le courant existe à partir du deuxième âge. */
  electric = false;
  /** Camp du joueur, -1 pour un spectateur. */
  viewer = -1;
  /** Cours du pétrole et camions marchands du joueur. */
  private trade = { price: 0, trucks: 0 };
  /** Améliorations du joueur. */
  tech: TechLevels = {};
  private commandKey = '';
  private infoKey = '';
  private buttons: (CommandButton | null)[] = [];
  private tipFor: HTMLElement | null = null;
  private tipTimer = 0;
  private stepsDone = new Set<number>();

  constructor() {
    const grid = $('commands');
    for (let i = 0; i < GRID.length; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cmd empty';
      b.dataset.slot = String(i);
      b.addEventListener('click', () => this.press(i));
      grid.append(b);
    }
    grid.addEventListener('contextmenu', (e) => e.preventDefault());
    $('steps').innerHTML = STEPS.map((s) => `<li>${esc(s.text)}</li>`).join('');
    document.addEventListener('pointerover', (e) => {
      const over = (e.target as HTMLElement).closest?.<HTMLElement>('[data-tip],.cmd');
      // Au doigt, l'infobulle d'un bouton du haut couvrirait le panneau qu'il vient d'ouvrir.
      const t = e.pointerType === 'touch' && over?.closest('#status') ? null : over;
      if (t === this.tipFor) return;
      this.tipFor = t ?? null;
      this.showTip();
      // Au doigt, l'infobulle s'efface seule : rien ne la quitte.
      clearTimeout(this.tipTimer);
      if (e.pointerType === 'touch') this.tipTimer = window.setTimeout(() => ($('tip').hidden = true), 2500);
    });
    $('info').addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-queue],[data-kind]');
      if (!t) return;
      if (t.dataset.queue) this.onQueueCancel(Number(t.dataset.building), Number(t.dataset.queue));
      else this.onNarrow(t.dataset.kind as UnitKind, e.ctrlKey || e.shiftKey);
    });
  }

  press(slot: number): boolean {
    const b = this.buttons[slot];
    if (!b) return false;
    b.run();
    return true;
  }

  private showTip(): void {
    const tip = $('tip');
    const t = this.tipFor;
    // La consigne en cours remplace l'infobulle du bouton qui l'a lancée.
    if (!t || !t.isConnected || (t.classList.contains('on') && !$('mode').hidden)) {
      tip.hidden = true;
      return;
    }
    if (t.dataset.tip) {
      tip.innerHTML = `<p>${esc(tidy(t.dataset.tip))}</p>`;
    } else {
      const b = this.buttons[Number(t.dataset.slot)];
      if (!b) {
        tip.hidden = true;
        return;
      }
      tip.innerHTML =
        `<h3>${esc(b.title)}<span class="key"> (${esc(keyLabel(GRID[b.slot]))})</span></h3>` +
        (b.cost ? `<p class="cost">${esc(costText(b.cost))}${this.free ? ' (offert en mode test)' : ''}</p>` : '') +
        `<p>${esc(tidy(b.desc))}</p>` +
        (b.locked ? `<p class="no">${esc(b.locked)}</p>` : '');
    }
    tip.hidden = false;
    const r = t.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    // Au-dessus du panneau, pour ne jamais cacher les autres boutons.
    const above = t.dataset.slot || innerWidth <= 620 ? Math.min(r.top, $('bottom').offsetTop) : r.top;
    tip.style.top = `${r.top > innerHeight / 2 ? above - h - 10 : r.bottom + 8}px`;
  }

  stocks(me: MyState): void {
    this.tech = me.tech;
    this.trade = { price: me.oilPrice, trucks: me.traders };
    $('steel').textContent = this.free ? '∞' : String(me.steel);
    $('oil').textContent = this.free ? '∞' : String(me.oil);
    $('men').textContent = this.free ? '∞' : `${me.men}/${MEN_CAP}`;
    $('pop').textContent = `${me.pop}/${MAX_POP}`;
    // Le courant ne compte qu'à partir de la Guerre mécanisée.
    const grid = $('grid');
    this.electric = me.age >= 2;
    grid.hidden = !this.electric;
    grid.classList.toggle('short', me.load > me.power && !this.free);
    $('power').textContent = `${me.load}/${me.power}`;
  }

  flashLack(id: 'steel' | 'oil' | 'men' | 'pop'): void {
    const el = $(id).parentElement!;
    el.classList.add('lack');
    setTimeout(() => el.classList.remove('lack'), 500);
  }

  clock(tick: number): void {
    const s = Math.floor(tick / TPS);
    const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if ($('clock').textContent !== text) $('clock').textContent = text;
  }

  idle(n: number): void {
    const b = $('idle');
    b.hidden = n === 0;
    const text = n > 1 ? `${n} sapeurs inactifs` : '1 sapeur inactif';
    if (b.textContent !== text) b.textContent = text;
  }

  mode(text: string | null): void {
    $('mode').hidden = text === null;
    if (text) $('tip').hidden = true;
    if (text) $('mode').textContent = text;
  }

  toast(text: string, bad = false, ms = 3400): void {
    text = tidy(text);
    const box = $('toasts');
    for (const t of box.children) if (t.textContent === text) t.remove();
    while (box.children.length >= 4) box.firstElementChild!.remove();
    const t = document.createElement('div');
    t.className = bad ? 'toast bad' : 'toast';
    t.textContent = text;
    box.append(t);
    setTimeout(() => t.remove(), ms);
  }

  resetSteps(done: number[] = []): void {
    this.stepsDone = new Set(done);
  }

  get stepsSoFar(): number[] {
    return [...this.stepsDone];
  }

  steps(p: Progress): void {
    const items = [...$('steps').children];
    let next = -1;
    STEPS.forEach((s, i) => {
      if (s.done(p) || s.skip?.(p)) this.stepsDone.add(i);
      if (next < 0 && !this.stepsDone.has(i)) next = i;
    });
    // Seules les dernières étapes franchies restent affichées, pour ne pas couvrir la carte.
    const recent = STEPS.map((_, i) => i).filter((i) => i < next && this.stepsDone.has(i) && !STEPS[i].skip?.(p)).slice(-3);
    items.forEach((li, i) => {
      li.className = recent.includes(i) ? 'done' : i === next ? 'next' : '';
    });
  }

  commands(list: CommandButton[], me: MyState | null): void {
    const short = (c?: Cost): boolean => !!c && !!me && !this.free && (me.steel < c.steel || me.oil < c.oil || me.men < c.men);
    const key = list
      .map((b) => `${b.slot}${b.title}${b.active ? 1 : 0}${b.locked ? 1 : 0}${b.wait ?? 0}${b.alarm ? 1 : 0}${b.level ?? ''}${b.gain ?? ''}${b.cost?.steel ?? ''}${b.done ? 1 : 0}${short(b.cost) ? 1 : 0}${keyLabel(GRID[b.slot])}`)
      .join('|');
    this.buttons = GRID.map((_, i) => list.find((b) => b.slot === i) ?? null);
    if (key === this.commandKey) return;
    this.commandKey = key;
    [...$('commands').children].forEach((el, i) => {
      const b = this.buttons[i];
      const node = el as HTMLButtonElement;
      node.disabled = !b;
      if (!b) {
        node.className = 'cmd empty';
        node.innerHTML = '';
        node.removeAttribute('aria-label');
        return;
      }
      node.className = `cmd${b.active ? ' on' : ''}${b.alarm ? ' sure' : ''}${b.locked ? ' locked' : ''}${b.done ? ' done' : ''}${short(b.cost) ? ' short' : ''}`;
      node.setAttribute('aria-label', b.title);
      node.innerHTML =
        (b.image ? `<img src="${b.image}" alt="">` : (b.icon ?? '')) +
        `<kbd>${esc(keyLabel(GRID[i]))}</kbd>` +
        (b.level ? `<u>${'I'.repeat(b.level)}</u>` : b.done ? '<u>✓</u>' : '') +
        (b.wait ? `<em>${b.wait} s</em>` : b.gain ? `<em class="gain">${esc(b.gain)}</em>` : b.cost ? `<em>${b.cost.steel || b.cost.oil}</em>` : '');
    });
    this.showTip();
  }

  /** Barre de vie, ou de réserve : carburant, pièces. */
  private gauge(frac: number, stock: 'fuel' | 'spares' | null = null): string {
    const cls = stock ? (frac > 0.25 ? stock : 'bad') : frac > 0.6 ? '' : frac > 0.3 ? 'low' : 'bad';
    return `<div class="gauge${stock ? ' reserve' : ''}"><i class="${cls}" style="width:${Math.round(frac * 100)}%"></i></div>`;
  }

  info(sel: Selection, empty: string): void {
    let html: string;
    if (sel.building) html = this.buildingSheet(sel);
    else if (sel.units.length === 1) html = this.unitSheet(sel.units[0], sel);
    else if (sel.units.length > 1) html = this.troopSheet(sel.units, sel.cargo);
    else html = empty;
    if (html === this.infoKey) return;
    this.infoKey = html;
    const next = document.createElement('div');
    next.innerHTML = tidy(html);
    morph($('info'), next);
  }

  private unitSheet(u: UnitView, { mine, tag, intel, cargo }: Selection): string {
    const d = UNITS[u.kind];
    const crew = cargo.get(u.id) ?? [];
    const w = d.weapon;
    const f = d.flight;
    const load = loadOf(d);
    const decimal = (n: number): string => String(n).replace('.', ',');
    const state = [mine ? ORDER_LABELS[u.order] : tag];
    if (mine && u.flags & F_UNMASKED && u.order !== 20) state.push(d.mask ? "l'ennemi l'a reconnu" : 'démasqué !');
    // Bonus des améliorations étudiées.
    const me = { tech: this.tech };
    const plus = (k: number): string => (mine && k > 1 ? ` <em>+${Math.round((k - 1) * 100)} %</em>` : '');
    const shield = mine && !d.mask ? Math.round((1 - armorFactor(me, d.armor)) * 100) : 0;
    if (mine && w?.launch) state.push(u.flags & F_FIBER ? 'fibre optique' : 'liaison radio');
    if (mine && u.flags & F_MENDING) state.push('en réparation');
    if (u.flags & F_TRENCH) state.push('à couvert');
    if (w && w.setup > 0) state.push(u.flags & F_DEPLOYED ? 'en batterie' : 'à mettre en batterie');
    const seconds = (ticks: number): string => decimal(Number((ticks / TPS).toFixed(1)));
    const pace = !w ? '' : w.reload >= 2 * TPS ? `<span>Recharge <b>${seconds(w.reload)} s</b></span>` : `<span>Cadence <b>${decimal(Number((TPS / w.reload).toFixed(1)))}/s</b></span>`;
    const reach = w && u.flags & F_FIBER ? FIBER_RANGE : (w?.range ?? 0);
    return (
      `<div class="sheet${crew.length > 0 ? ' loaded' : ''}"><div><img class="portrait" src="${this.portraitOf(u.kind, u.owner)}" alt="">${this.gauge(u.hp)}${mine && (f || d.engine) ? this.gauge(u.fuel, 'fuel') : ''}${mine && load ? this.gauge(u.ammo, d.tanker ? 'fuel' : 'spares') : ''}</div>` +
      `<div><h2>${esc(d.name)}</h2><p${intel || crew.length > 0 ? ' class="report"' : ''}>${esc(state.join(', '))}</p>${intel ? this.intelBlock(intel) : crew.length > 0 ? this.crewBlock(crew, u.owner) : `<p class="desc">${esc(d.mask && !mine ? FAKE : d.desc)}</p>`}` +
      // Caché : la jauge suffit, la place va au rapport.
      (intel ? '<div class="facts">' : `<div class="facts"><span>Santé <b>${Math.ceil(u.hp * d.hp)}/${d.hp}</b></span>`) +
      (d.engine && mine ? `<span class="${u.fuel > 0.25 ? '' : 'dry'}">Carburant <b>${Math.round(u.fuel * 100)} %</b></span>` : '') +
      (d.seats ? `<span>${mine ? 'À bord' : 'Places'} <b>${mine ? `${crew.length}/` : ''}${d.seats}</b></span>` : '') +
      (load && mine ? `<span class="${u.ammo > 0.1 ? '' : 'dry'}">${d.tanker ? 'Citerne' : 'Chargement'} <b>${Math.round(u.ammo * load)}/${load} ${d.tanker ? 'pétrole' : 'pièces'}</b></span>` : '') +
      (f && mine ? `<span class="${u.fuel > 0.25 ? '' : 'dry'}">${f.tank > 0 ? 'Carburant' : f.oneWay ? 'Autonomie' : 'Batterie'} <b>${Math.round(u.fuel * 100)} %</b></span>` : '') +
      (w
        ? `<span>Dégâts <b>${w.damage}</b>${plus(damageFactor(me, w.type))}</span>` +
          ((f && !mine) || f?.oneWay ? '' : f ? `<span>${w.type === 'bomb' ? 'Bombes' : w.guided ? 'Missiles' : 'Munitions'} <b>${Math.round(u.ammo * f.ammo)}/${f.ammo}</b></span>` : `${pace}<span>Portée <b>${decimal(reach)}</b></span>`)
        : intel ? '' : `<span>Vue <b>${d.sight + (mine ? extraSight(me) + (this.comms ? COMMS_SIGHT : 0) : 0)}</b></span>`) +
      (f && mine && f.tank > 0 ? `<span>Plein <b>${f.tank} pétrole</b></span>` : '') +
      (shield > 0 && !intel ? `<span>Dégâts subis <em>-${shield} %</em></span>` : '') +
      (d.jam ? `<span>Brouillage <b>${d.jam}</b></span>` : '') +
      (d.aps && mine ? `<span>Protection active <b>${u.ammo >= 1 ? 'prête' : `${Math.ceil(((1 - u.ammo) * d.aps) / TPS)} s`}</b></span>` : '') +
      `</div></div></div>`
    );
  }

  /** Passagers d'un transport, chacun avec sa santé. */
  private crewBlock(crew: Cargo['crew'], owner: number): string {
    return `<div class="queue crew">${crew
      .map((p) => `<span class="seen" data-tip="${esc(UNITS[p.kind].name)} à bord, santé ${Math.round(p.hp * 100)} %"><img src="${this.portraitOf(p.kind, owner)}" alt="${esc(UNITS[p.kind].name)}"><i style="width:${Math.round(p.hp * 100)}%"></i></span>`)
      .join('')}</div>`;
  }

  /** Rapport de l'espion : ce que le bâtiment forme, étudie et garde en réserve. */
  private intelBlock(i: Intel): string {
    const lines: string[] = [];
    if (i.prep > 0) lines.push(`<p class="study">Prêt à agir dans ${Math.ceil(i.prep / TPS)} s</p>`);
    if (i.study) lines.push(this.studyLine(i.study));
    if (i.research > 0) lines.push(`<p class="study">Passage à l'âge suivant, ${Math.floor(i.research * 100)} %${this.meter(i.research)}</p>`);
    if (i.queue.length) {
      const cards = i.queue.map((q, k) => `<span class="seen" data-tip="${esc(UNITS[q.kind].name)}, en formation chez l'ennemi"><img src="${this.portraitOf(q.kind, i.owner)}" alt="${esc(UNITS[q.kind].name)}">${k === 0 ? `<i style="width:${Math.round(q.frac * 100)}%"></i>` : ''}</span>`);
      lines.push(`<div class="queue">${cards.join('')}</div>`);
    }
    if (i.stock) lines.push(`<p>En réserve : ${i.stock.steel} acier, ${i.stock.oil} pétrole</p>`);
    if (lines.length === 0) lines.push("<p>Rien en préparation ici pour l'instant.</p>");
    return lines.join('');
  }

  /** Satellite que cette station a en orbite. Le ciel est public : on le lit aussi chez l'ennemi. */
  private orbitLine(o: OrbitView, mine: boolean): string {
    const name = SATS[o.sat].name;
    return `<p class="study">${esc(o.down > 0 ? (mine ? `${name} dans ${Math.ceil(o.down / TPS)} s` : `${name}, pas encore en orbite`) : `${name} en orbite`)}</p>`;
  }

  /** Silo intercontinental, à qui qu'il soit, ou notre batterie antimissile : prêt, ou dans combien de temps. */
  private rocketLine({ silo, own, building: b, mine }: Selection): string {
    const line = (ready: string, wait: number): string => `<p class="study">${wait > 0 ? `Prêt dans ${Math.ceil(wait / TPS)} s` : ready}</p>`;
    // Notre silo a déjà sa ligne « État ».
    if (silo && !mine && silo.built >= 1) return line('Missile armé', silo.wait);
    return b && mine && own && b.built >= 1 && BUILDINGS[b.kind].shield ? line('Prête à intercepter', own.charge) : '';
  }

  private meter(frac: number): string {
    return `<span><i style="width:${Math.round(frac * 100)}%"></i></span>`;
  }

  private studyLine(s: { tech: TechId; frac: number }): string {
    return `<p class="study">Étude : ${esc(TECHS[s.tech].name.toLowerCase())}, ${Math.floor(s.frac * 100)} %${this.meter(s.frac)}</p>`;
  }

  private troopSheet(units: UnitView[], cargo: Selection['cargo']): string {
    const inside = units.reduce((n, u) => n + (cargo.get(u.id)?.length ?? 0), 0);
    const by = new Map<UnitKind, UnitView[]>();
    for (const u of units) by.set(u.kind, [...(by.get(u.kind) ?? []), u]);
    const cards = [...by.entries()]
      .map(([k, list]) => {
        const hp = list.reduce((n, u) => n + u.hp, 0) / list.length;
        // Réservoir, ou citerne, le plus bas du groupe.
        const { flight, engine } = UNITS[k];
        const low = loadOf(UNITS[k]) > 0 ? list.reduce((n, u) => Math.min(n, u.ammo), 1) : (flight || engine) && list[0].owner === this.viewer ? list.reduce((n, u) => Math.min(n, u.fuel), 1) : 1;
        return `<button type="button" class="troop" data-kind="${k}" data-tip="${esc(UNITS[k].plural)} : cliquer pour ne garder qu'eux, Maj + clic pour les retirer"><img src="${this.portraits.get(k)}" alt="${esc(UNITS[k].plural)}"><b>${list.length}</b>${low < 1 ? `<s style="width:${Math.round(low * 100)}%"></s>` : ''}<i style="width:${Math.round(hp * 100)}%"></i></button>`;
      })
      .join('');
    return `<h2>${units.length} unités${inside > 0 ? `, ${inside} soldat${inside > 1 ? 's' : ''} à bord` : ''}</h2><div class="troops">${cards}</div>`;
  }

  private buildingSheet(sel: Selection): string {
    const b = sel.building!;
    const d = BUILDINGS[b.kind];
    const site = b.built < 1;
    const dark = !site && !b.on;
    const broken = b.sab > 0 ? `Saboté, à l'arrêt ${Math.ceil((b.sab * SABOTAGE_TICKS) / TPS)} s` : '';
    const cut = b.hack > 0 ? `Piraté, sans courant ${Math.ceil((b.hack * HACK_TICKS) / TPS)} s` : '';
    const sky = sel.orbit && b.built >= 1 && !broken && !cut ? this.orbitLine(sel.orbit, sel.mine) : this.rocketLine(sel);
    const state = !sel.mine ? (b.live ? sel.tag : `${sel.tag}, dernière position connue`) + (broken ? ', saboté' : cut ? ', piraté' : dark ? ', sans courant' : '') : broken ? broken : cut ? cut : site ? `En chantier, ${Math.floor(b.built * 100)} %` : dark ? 'À l’arrêt : pas assez de courant' : b.found ? "L'ennemi a reconnu ce leurre" : '';
    const q = sel.own?.queue ?? [];
    const stocked = !site && b.fuel >= 0;
    const aging = sel.own?.research ?? 0;
    const works = sel.own?.study ?? null;
    const queue = q.length
      ? `<div class="queue">${q
          .map(
            (it, i) =>
              `<button type="button" data-queue="${i}" data-building="${b.id}" data-tip="${esc(UNITS[it.kind].name)} en formation : cliquer pour annuler et être remboursé" aria-label="Annuler ${esc(UNITS[it.kind].name)}"><img src="${this.portraits.get(it.kind)}" alt="">${i === 0 ? `<i style="width:${Math.round(it.frac * 100)}%"></i>` : ''}</button>`,
          )
          .join('')}</div>`
      : aging > 0 || works
        ? ''
        : sel.intel
        ? this.intelBlock(sel.intel)
        : `<p class="desc">${esc(d.mask && !sel.mine ? FAKE : d.desc)}</p>`;
    const research = (aging > 0 ? `<p class="study">Passage à l'âge suivant, ${Math.floor(aging * 100)} %${this.meter(aging)}</p>` : '') + (works ? this.studyLine(works) : '');
    return (
      `<div class="sheet${stocked ? ' stocked' : ''}"><div><img class="portrait" src="${this.portraitOf(b.kind, b.owner)}" alt="">${this.gauge(site ? b.built : b.hp)}${stocked ? this.gauge(b.fuel / d.tank!, 'fuel') : ''}${stocked && d.parts ? this.gauge(b.parts / d.parts, 'spares') : ''}</div>` +
      `<div><h2>${esc(d.name)}</h2>${state ? `<p>${esc(state)}</p>` : ''}${sky}${research}${queue}` +
      `<div class="facts"><span class="hull">Structure <b>${Math.ceil(b.hp * d.hp)}/${d.hp}</b></span>${stocked ? this.stockFacts(b) : ''}${d.weapon ? `<span>Portée <b>${String(d.weapon.range).replace('.', ',')}</b></span>` : ''}${d.jam ? `<span>Brouillage <b>${d.jam}</b></span>` : ''}${d.shield ? `<span>Protège à <b>${d.shield} cases</b></span>` : ''}${b.kind === 'market' && sel.mine && !site ? `<span>Camions <b>${this.trade.trucks}/${TRADER_MAX}</b></span><span>Cours <b>100 pétrole = ${Math.round(this.trade.price * 100)} acier</b></span>` : ''}${d.supply ? `<span>Courant fourni <b>${d.supply}</b></span>` : ''}${b.kind === 'hq' && sel.mine && this.electric ? `<span>Courant fourni <b>${BASE_POWER}</b></span>` : ''}${d.draw && (!d.boost || this.electric) ? `<span class="${dark ? 'dry' : ''}">${d.boost ? 'Courant en option' : 'Courant demandé'} <b>${d.draw}${d.boost ? ` (vitesse +${d.boost * 100} %)` : ''}</b></span>` : ''}${d.power && !sel.orbit && sel.mine && !site && !dark ? `<span>État <b>${sel.own && sel.own.charge > 0 ? `prêt dans ${Math.ceil(sel.own.charge / TPS)} s` : 'prêt'}</b></span>` : ''}</div></div></div>`
    );
  }

  /** Réservoir et pièces d'une base, et ce qui les remplit. */
  private stockFacts(b: BuildingView): string {
    const d = BUILDINGS[b.kind];
    const line = (name: string, n: number, cap: number): string => `<span class="${n > cap * 0.25 ? '' : 'dry'}">${name} <b>${Math.floor(n)}/${cap}</b></span>`;
    return `${line('Carburant', b.fuel, d.tank!)}${d.parts ? line('Pièces', b.parts, d.parts) : ''}<span>${b.piped ? 'Tuyau depuis un <b>derrick</b>' : 'Carburant livré par <b>camions-citernes</b>'}</span>`;
  }

  portrait(kind: UnitKind | BuildingKind): string {
    return this.portraits.get(kind) ?? '';
  }
}
