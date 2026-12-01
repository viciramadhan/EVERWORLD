import * as THREE from 'three';
import {
  CHARACTER_ANIMATION_STATE_CLIPS,
  CharacterAnimState,
} from '../assets/assetManifests';
import {
  NpcEntity,
  Occupation,
  PlayerAnimState,
  ResourceItem,
} from '../model/worldModels';

const ONE_SHOT_STATES = new Set<CharacterAnimState>([
  'JUMP',
  'LAND',
  'ATTACK',
  'PICKUP',
  'CONSUME',
]);

const FAST_FADE_STATES = new Set<CharacterAnimState>([
  'JUMP',
  'FALL',
  'LAND',
  'ATTACK',
  'RUN',
]);

export function resolveCharacterClipName(
  state: CharacterAnimState,
  availableClipNames: ReadonlySet<string>
): string | null {
  const candidates = CHARACTER_ANIMATION_STATE_CLIPS[state] ?? CHARACTER_ANIMATION_STATE_CLIPS.IDLE;
  for (const name of candidates) {
    if (availableClipNames.has(name)) return name;
  }
  if (availableClipNames.has('Idle_Loop')) return 'Idle_Loop';
  for (const first of availableClipNames) return first;
  return null;
}

export function mapPlayerAnimStateToCharacterAnim(
  animState: PlayerAnimState,
  equippedTool: ResourceItem | null,
  isMovingHorizontally = false
): CharacterAnimState {
  switch (animState) {
    case PlayerAnimState.IDLE:
      return 'IDLE';
    case PlayerAnimState.WALK:
      return 'WALK';
    case PlayerAnimState.RUN:
      return 'RUN';
    case PlayerAnimState.CROUCH:
      return isMovingHorizontally ? 'CROUCH_WALK' : 'CROUCH_IDLE';
    case PlayerAnimState.JUMP:
      return 'JUMP';
    case PlayerAnimState.FALL:
      return 'FALL';
    case PlayerAnimState.LAND:
      return 'LAND';
    case PlayerAnimState.SWIM:
      return isMovingHorizontally ? 'JOG' : 'IDLE';
    case PlayerAnimState.GATHER:
      if (equippedTool === ResourceItem.WOOD_AXE) return 'CHOP';
      if (equippedTool === ResourceItem.STONE_PICK || equippedTool === ResourceItem.IRON_TOOLS) {
        return 'ATTACK';
      }
      return 'GATHER';
    default:
      return 'IDLE';
  }
}

export function mapNpcStateToCharacterAnim(
  npc: Pick<NpcEntity, 'occupation' | 'currentAction' | 'isCaravan' | 'lifeStage'>,
  isMoving: boolean,
  isNight: boolean
): CharacterAnimState {
  const action = (npc.currentAction || '').toLowerCase();

  if (isMoving) {
    if (npc.isCaravan || action.includes('angkut') || action.includes('kirim') || action.includes('bawa')) {
      return 'WALK_CARRY';
    }
    if (action.includes('lari') || action.includes('kejar') || action.includes('darurat')) {
      return 'JOG';
    }
    return 'WALK';
  }

  if (action.includes('tidur') || action.includes('istirahat') || action.includes('duduk')) {
    return 'SIT';
  }
  if (action.includes('makan') || action.includes('minum') || action.includes('sarapan')) {
    return 'CONSUME';
  }
  if (action.includes('rayakan') || action.includes('festival') || action.includes('pesta') || action.includes('musik')) {
    return 'DANCE';
  }
  if (
    action.includes('bicara') ||
    action.includes('ngobrol') ||
    action.includes('sosial') ||
    action.includes('dagang') ||
    action.includes('jual') ||
    action.includes('pasar') ||
    action.includes('belajar')
  ) {
    return 'TALK';
  }
  if (
    action.includes('tebang') ||
    action.includes('nebang') ||
    (npc.occupation === Occupation.WOODCUTTER && (action.includes('kerja') || action.includes('kayu')))
  ) {
    return 'CHOP';
  }
  if (action.includes('siram') || action.includes('nyiram')) {
    return 'FARM_WATER';
  }
  if (
    action.includes('panen') ||
    action.includes('manen') ||
    action.includes('tanam') ||
    action.includes('nanam') ||
    action.includes('ladang') ||
    action.includes('tani')
  ) {
    return 'FARM_HARVEST';
  }
  if (
    action.includes('bangun') ||
    action.includes('perbaiki') ||
    action.includes('konstruksi') ||
    action.includes('tambang') ||
    action.includes('nambang') ||
    action.includes('gali')
  ) {
    return 'WORK_KNEEL';
  }
  if (
    action.includes('tempa') ||
    action.includes('nempa') ||
    action.includes('besi') ||
    action.includes('latih')
  ) {
    return 'ATTACK';
  }
  if (npc.occupation === Occupation.GUARD || action.includes('jaga') || action.includes('patroli')) {
    return isNight ? 'IDLE_TORCH' : 'IDLE_GUARD';
  }
  if (isNight) {
    return 'IDLE_LANTERN';
  }
  return 'IDLE';
}

export class CharacterAnimationController {
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly availableClipNames = new Set<string>();
  private currentState: CharacterAnimState | null = null;
  private currentAction: THREE.AnimationAction | null = null;
  private currentClipName: string | null = null;
  private disposed = false;

  constructor(
    private readonly modelRoot: THREE.Object3D,
    clips: THREE.AnimationClip[],
    initialState: CharacterAnimState = 'IDLE',
    phaseOffsetSec = 0
  ) {
    this.mixer = new THREE.AnimationMixer(modelRoot);

    for (const clip of clips) {
      if (!clip || !clip.name) continue;
      this.availableClipNames.add(clip.name);
      const action = this.mixer.clipAction(clip);
      this.actions.set(clip.name, action);
    }

    this.setState(initialState, 1.0, true);
    if (phaseOffsetSec > 0 && this.currentAction) {
      const dur = this.currentAction.getClip().duration;
      if (dur > 0.05) {
        this.currentAction.time = phaseOffsetSec % dur;
        this.mixer.update(0);
      }
    }
  }

  public getState(): CharacterAnimState | null {
    return this.currentState;
  }

  public getCurrentClipName(): string | null {
    return this.currentClipName;
  }

  public getAvailableClipCount(): number {
    return this.availableClipNames.size;
  }

  public setState(state: CharacterAnimState, speedMultiplier = 1.0, immediate = false): void {
    if (this.disposed) return;

    const targetClipName = resolveCharacterClipName(state, this.availableClipNames);
    if (!targetClipName) return;

    const targetAction = this.actions.get(targetClipName);
    if (!targetAction) return;

    if (this.currentState === state && this.currentClipName === targetClipName && this.currentAction) {
      this.currentAction.setEffectiveTimeScale(speedMultiplier);
      return;
    }

    const isOneShot = ONE_SHOT_STATES.has(state);
    targetAction.reset();
    targetAction.enabled = true;
    targetAction.setEffectiveWeight(1);
    targetAction.setEffectiveTimeScale(speedMultiplier);
    if (isOneShot) {
      targetAction.setLoop(THREE.LoopOnce, 1);
      targetAction.clampWhenFinished = true;
    } else {
      targetAction.setLoop(THREE.LoopRepeat, Infinity);
      targetAction.clampWhenFinished = false;
    }
    targetAction.play();

    if (this.currentAction && this.currentAction !== targetAction) {
      if (immediate) {
        this.currentAction.stop();
      } else {
        const fadeSec = FAST_FADE_STATES.has(state) ? 0.14 : 0.24;
        this.currentAction.crossFadeTo(targetAction, fadeSec, false);
      }
    }

    this.currentState = state;
    this.currentAction = targetAction;
    this.currentClipName = targetClipName;
  }

  public update(dt: number): void {
    if (this.disposed || dt <= 0) return;
    this.mixer.update(Math.min(dt, 0.15));
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.modelRoot);
    this.actions.clear();
    this.currentAction = null;
  }
}
