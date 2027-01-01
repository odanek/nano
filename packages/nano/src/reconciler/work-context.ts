import type { PassiveEffectQueue } from '../hooks/effect';
import type { EffectHookPayload } from '../hooks/payload';

/**
 * State of a single pass of work on a root. Nothing in it reaches the root
 * until the commit, so a failed render can simply be abandoned.
 */
export class WorkContext {
  private readonly passiveEffects: EffectHookPayload[] = [];

  public pushPassiveEffect(effect: EffectHookPayload): void {
    this.passiveEffects.push(effect);
  }

  public commitPassiveEffects(queue: PassiveEffectQueue): void {
    for (const effect of this.passiveEffects) {
      queue.push(effect);
    }
  }
}
