import { Hook, HookTag } from './hook';
import { Fiber } from '../reconciler/fiber';
import { isFunction, isValue } from '../shared/predicate';
import type { ValueOf } from '../shared/type';
import { isFlag } from '../shared/flags';
import type { EffectHookPayload, StyleSheetHookPayload } from './payload';
import { connectBundle, disconnectBundle } from '../style/manager';
import type { StyleBundle } from '../api/style';

export const EffectTag = {
  None: 0x00,
  Placement: 0x01,
  Update: 0x02,
  Effect: 0x04,
  Style: 0x08,
  Deletion: 0x10,
  ContentReset: 0x20,
  Ref: 0x40,
};
export type EffectTagValue = ValueOf<typeof EffectTag>;

export const EffectFlag = {
  None: 0x00,
  Create: 0x01,
  Destroy: 0x02,
  Passive: 0x04,
};

/** Effects of a single root that run asynchronously after its commits. */
export class PassiveEffectQueue {
  private effects: EffectHookPayload[] = [];
  private flushHandle: ReturnType<typeof setTimeout> | null = null;

  public push(effect: EffectHookPayload): void {
    this.effects.push(effect);
  }

  public scheduleFlush(): void {
    if (this.effects.length > 0 && this.flushHandle === null) {
      this.flushHandle = setTimeout(() => this.flush(), 0);
    }
  }

  public flush(): void {
    if (this.flushHandle !== null) {
      clearTimeout(this.flushHandle);
      this.flushHandle = null;
    }

    const effects = this.effects;
    this.effects = [];

    for (const effect of effects) {
      if (isFlag(effect.flags, EffectFlag.Create)) {
        createEffect(effect);
      } else if (isFlag(effect.flags, EffectFlag.Destroy)) {
        destroyEffect(effect);
      }
    }
  }
}

export function createLayoutEffects(finishedWork: Fiber): void {
  for (
    let hook = finishedWork.memoizedState as Hook | null;
    hook !== null;
    hook = hook.next
  ) {
    if (isLayoutEffect(hook) && isFlag(hook.payload.flags, EffectFlag.Create)) {
      createEffect(hook.payload);
    }
  }
}

export function destroyReplacedLayoutEffects(
  current: Fiber,
  finishedWork: Fiber,
): void {
  let hook = current.memoizedState as Hook | null;
  let finishedHook = finishedWork.memoizedState as Hook | null;

  while (hook !== null && finishedHook !== null) {
    if (isLayoutEffect(hook) && hook.payload !== finishedHook.payload) {
      destroyEffect(hook.payload);
    }
    hook = hook.next;
    finishedHook = finishedHook.next;
  }
}

export function cleanupEffects(
  fiber: Fiber,
  passiveEffects: PassiveEffectQueue,
): void {
  for (
    let hook = fiber.memoizedState as Hook | null;
    hook !== null;
    hook = hook.next
  ) {
    if (hook.tag === HookTag.Effect) {
      const effect = hook.payload as EffectHookPayload;
      const passive = isFlag(effect.flags, EffectFlag.Passive);
      if (passive) {
        effect.flags |= EffectFlag.Destroy;
        passiveEffects.push(effect);
      } else {
        destroyEffect(effect);
      }
    }
  }
}

function isLayoutEffect(
  hook: Hook,
): hook is Hook & { payload: EffectHookPayload } {
  return (
    hook.tag === HookTag.Effect &&
    !isFlag((hook.payload as EffectHookPayload).flags, EffectFlag.Passive)
  );
}

function createEffect(effect: EffectHookPayload): void {
  effect.flags &= ~EffectFlag.Create;
  const destroy = effect.create();
  effect.destroy = destroy;
  if (isValue(destroy) && !isFunction(destroy)) {
    throw new Error(
      'The return value of useEffect and useLayoutEffect must be a function or undefined',
    );
  }
}

function destroyEffect(effect: EffectHookPayload): void {
  effect.flags &= ~EffectFlag.Destroy;
  effect.destroy?.();
}

export function runStyleEffects(
  current: Fiber | null,
  finishedWork: Fiber | null,
): void {
  let currentHook = (current?.memoizedState ?? null) as Hook | null;
  let finishedWorkHook = (finishedWork?.memoizedState ?? null) as Hook | null;

  while (currentHook !== null || finishedWorkHook !== null) {
    if (currentHook?.tag === HookTag.Style) {
      const payload = currentHook.payload as StyleSheetHookPayload<StyleBundle>;
      if (finishedWorkHook === null) {
        disconnectBundle(payload.bundle);
      } else {
        const finishedWorkPayload =
          finishedWorkHook.payload as StyleSheetHookPayload<StyleBundle>;
        if (finishedWorkPayload.bundle !== payload.bundle) {
          disconnectBundle(payload.bundle);
          connectBundle(finishedWorkPayload.bundle);
        }
      }
    } else if (finishedWorkHook?.tag === HookTag.Style) {
      const payload =
        finishedWorkHook.payload as StyleSheetHookPayload<StyleBundle>;
      connectBundle(payload.bundle);
    }

    currentHook = currentHook?.next ?? null;
    finishedWorkHook = finishedWorkHook?.next ?? null;
  }
}
