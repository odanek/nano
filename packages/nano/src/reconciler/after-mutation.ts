import { Fiber } from './fiber';
import { createLayoutEffects } from '../hooks/effect';

export function commitAfterMutation(finishedWork: Fiber): void {
  createLayoutEffects(finishedWork);
}

export function commitAttachRef(finishedWork: Fiber): void {
  const ref = finishedWork.ref;
  if (ref !== null) {
    ref.current = finishedWork.stateNode;
  }
}
