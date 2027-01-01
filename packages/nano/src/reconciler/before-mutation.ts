import { Fiber } from './fiber';
import {
  cleanupEffects,
  destroyReplacedLayoutEffects,
  type PassiveEffectQueue,
} from '../hooks/effect';
import { visitFibersDepthFirst } from '../core/traversal';
import { VNodeKind } from '../api/vnode';

export function commitBeforeMutation(
  current: Fiber | null,
  finishedWork: Fiber,
): void {
  if (current !== null) {
    destroyReplacedLayoutEffects(current, finishedWork);
  }
}

export function commitBeforeDeletion(
  current: Fiber,
  passiveEffects: PassiveEffectQueue,
): void {
  visitFibersDepthFirst(
    current,
    (fiber) => commitBeforeUnmount(fiber, passiveEffects),
    null,
  );
}

function commitBeforeUnmount(
  current: Fiber,
  passiveEffects: PassiveEffectQueue,
): void {
  switch (current.kind) {
    case VNodeKind.Component:
      cleanupEffects(current, passiveEffects);
      return;
  }
}
