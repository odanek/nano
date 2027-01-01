import { createWorkInProgress, Fiber } from './fiber';
import { WorkContext } from './work-context';
import { RootImpl, type RootProps } from '../core/root';
import { beginWork } from './begin-work';
import { completeWork } from './complete-work';
import { commitBeforeDeletion, commitBeforeMutation } from './before-mutation';
import {
  commitDeletion,
  commitDetachRef,
  commitMutation,
  commitPlacement,
  commitResetTextContent,
  commitStyleMutation,
} from './mutation';
import { commitAfterMutation, commitAttachRef } from './after-mutation';
import { visitFibersDepthFirst } from '../core/traversal';
import { EffectTag, type PassiveEffectQueue } from '../hooks/effect';
import { isFlag } from '../shared/flags';

export function performSyncWorkOnRoot(root: RootImpl): void {
  // console.time('Virtual dom update');

  root.passiveEffects.flush();

  const workInProgress = createWorkInProgress(root.current, null);
  root.workInProgress = workInProgress;

  const workContext = new WorkContext();
  workLoopSync(workInProgress as Fiber<unknown>, workContext);
  commitRoot(root, workContext);

  root.passiveEffects.scheduleFlush();

  // console.timeEnd('Virtual dom update');
}

function workLoopSync(
  workInProgress: Fiber | null,
  workContext: WorkContext,
): void {
  while (workInProgress !== null) {
    const unitOfWork = workInProgress;
    workInProgress = performUnitOfWork(workInProgress, workContext);

    if (workInProgress === null) {
      workInProgress = completeUnitOfWork(unitOfWork);
    }
  }
}

function performUnitOfWork(
  unitOfWork: Fiber,
  workContext: WorkContext,
): Fiber | null {
  const current = unitOfWork.alternate;
  const next = beginWork(current, unitOfWork, workContext);
  unitOfWork.memoizedProps = unitOfWork.pendingProps;
  return next;
}

function completeUnitOfWork(unitOfWork: Fiber): Fiber | null {
  let completedWork: Fiber | null = unitOfWork;
  while (completedWork !== null) {
    const current: Fiber | null = completedWork.alternate;
    const returnFiber: Fiber | null = completedWork.return;

    completeWork(current, completedWork);

    const siblingFiber = completedWork.sibling;
    if (siblingFiber !== null) {
      return siblingFiber;
    }

    completedWork = returnFiber;
  }

  return null;
}

function commitRoot(root: RootImpl, workContext: WorkContext): void {
  workContext.commitPassiveEffects(root.passiveEffects);

  const finishedWork = root.workInProgress as Fiber;
  visitFibersDepthFirst(
    finishedWork,
    (fiber) => fiberBeforeMutation(fiber, root.passiveEffects),
    null,
  );
  visitFibersDepthFirst(
    finishedWork,
    commitDeletionEffects,
    commitMutationEffects,
  );
  root.current = finishedWork as Fiber<RootProps>;
  root.workInProgress = null;
  visitFibersDepthFirst(finishedWork, null, fiberAfterMutation);
}

function fiberBeforeMutation(
  fiber: Fiber,
  passiveEffects: PassiveEffectQueue,
): void {
  const current = fiber.alternate;
  const effectTag = fiber.effectTag;

  if (isFlag(effectTag, EffectTag.Effect)) {
    commitBeforeMutation(current, fiber);
  }

  const deletions = fiber.deletions;
  if (deletions !== null) {
    for (const childToDelete of deletions) {
      commitBeforeDeletion(childToDelete, passiveEffects);
    }
  }
}

function commitDeletionEffects(fiber: Fiber): void {
  const deletions = fiber.deletions;
  if (deletions !== null) {
    for (const childToDelete of deletions) {
      commitDeletion(childToDelete);
    }
    fiber.deletions = null;
  }
}

function commitMutationEffects(fiber: Fiber): void {
  const current = fiber.alternate;
  const effectTag = fiber.effectTag;

  if (isFlag(effectTag, EffectTag.ContentReset)) {
    commitResetTextContent(fiber);
  }
  if (isFlag(effectTag, EffectTag.Ref)) {
    commitDetachRef(current);
  }
  if (isFlag(effectTag, EffectTag.Placement)) {
    commitPlacement(fiber);
  }
  if (isFlag(effectTag, EffectTag.Style)) {
    commitStyleMutation(current, fiber);
  }
  if (isFlag(effectTag, EffectTag.Update)) {
    commitMutation(current, fiber);
  }
}

function fiberAfterMutation(fiber: Fiber): void {
  const effectTag = fiber.effectTag;

  if (isFlag(effectTag, EffectTag.Effect)) {
    commitAfterMutation(fiber);
  }

  if (isFlag(effectTag, EffectTag.Ref)) {
    commitAttachRef(fiber);
  }
}
