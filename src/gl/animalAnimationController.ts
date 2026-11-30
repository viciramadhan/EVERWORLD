import * as THREE from 'three';
import {
  AnimalAnimState,
  getAnimalAssetEntry,
} from '../assets/assetManifests';
import { WildlifeKind } from '../model/blueprintModels';
import { glbAssetManager } from './glbAssetManager';

export class AnimalAnimationController {
  public readonly mixer: THREE.AnimationMixer;
  public readonly clips: THREE.AnimationClip[];
  public readonly clipByState = new Map<AnimalAnimState, THREE.AnimationClip>();
  public currentState: AnimalAnimState = 'IDLE';
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipName: string | null = null;
  private entryId: string;
  private hasAnimated = false;

  constructor(
    modelRoot: THREE.Object3D,
    clips: THREE.AnimationClip[],
    kind: WildlifeKind,
    entryId: string
  ) {
    this.mixer = new THREE.AnimationMixer(modelRoot);
    this.clips = clips;
    this.entryId = entryId;

    const entry = getAnimalAssetEntry(kind);
    const states: AnimalAnimState[] = [
      'IDLE',
      'WALK',
      'RUN',
      'EAT',
      'REST',
      'ATTACK',
      'HIT',
      'DEATH',
      'FLEE',
    ];

    for (const st of states) {
      const candidates = entry?.defaultClips[st] ?? ['Idle'];
      const found = this.resolveClip(candidates);
      if (found) {
        this.clipByState.set(st, found);
      }
    }

    // Immediate frame-0 pose on IDLE
    this.setState('IDLE', true);
    this.mixer.update(0);
  }

  private resolveClip(candidates: string[]): THREE.AnimationClip | null {
    for (const name of candidates) {
      const exact = THREE.AnimationClip.findByName(this.clips, name);
      if (exact) return exact;
      const lower = name.toLowerCase();
      const fuzzy = this.clips.find(
        (c) =>
          c.name.toLowerCase() === lower ||
          c.name.toLowerCase().endsWith(`|${lower}`)
      );
      if (fuzzy) return fuzzy;
    }
    return this.clips[0] ?? null;
  }

  public getAvailableClipNames(): string[] {
    const unique: string[] = [];
    for (const c of this.clips) {
      if (!c.name.startsWith('AnimalArmature|')) {
        unique.push(c.name);
      }
    }
    return unique.length > 0 ? unique : this.clips.map((c) => c.name);
  }

  public playClipByName(clipName: string, speed = 1.0): void {
    const clip = THREE.AnimationClip.findByName(this.clips, clipName) ?? this.clips[0];
    if (!clip) return;
    if (this.activeClipName === clip.name && this.activeAction?.isRunning()) {
      this.activeAction.timeScale = speed;
      return;
    }

    const nextAction = this.mixer.clipAction(clip);
    const isOneShot =
      clip.name.toLowerCase().includes('death') ||
      clip.name.toLowerCase().includes('attack') ||
      clip.name.toLowerCase().includes('hitreact');

    nextAction.reset();
    nextAction.setLoop(
      isOneShot ? THREE.LoopOnce : THREE.LoopRepeat,
      isOneShot ? 1 : Infinity
    );
    nextAction.clampWhenFinished = clip.name.toLowerCase().includes('death');
    nextAction.timeScale = speed;

    if (this.activeAction && this.activeAction !== nextAction) {
      this.activeAction.fadeOut(0.22);
      nextAction.fadeIn(0.22).play();
    } else {
      nextAction.play();
    }

    this.activeAction = nextAction;
    this.activeClipName = clip.name;
    if (!this.hasAnimated) {
      this.hasAnimated = true;
      glbAssetManager.setStage(this.entryId, 'ANIMATED');
    }
  }

  public setState(state: AnimalAnimState, immediate = false): void {
    if (this.currentState === state && this.activeAction && !immediate) {
      return;
    }
    this.currentState = state;
    const clip =
      this.clipByState.get(state) ??
      this.clipByState.get('IDLE') ??
      this.clips[0];
    if (!clip) return;

    const speed =
      state === 'FLEE'
        ? 1.25
        : state === 'RUN'
          ? 1.1
          : state === 'REST'
            ? 0.65
            : 1.0;

    if (immediate) {
      this.mixer.stopAllAction();
      const action = this.mixer.clipAction(clip);
      action.reset();
      action.timeScale = speed;
      action.play();
      this.activeAction = action;
      this.activeClipName = clip.name;
    } else {
      this.playClipByName(clip.name, speed);
    }
  }

  public update(dt: number): void {
    this.mixer.update(dt);
  }

  public dispose(): void {
    this.mixer.stopAllAction();
  }
}
