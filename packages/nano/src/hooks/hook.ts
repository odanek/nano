import type {
  CallbackHook,
  ContextHook,
  EffectCreator,
  EffectHook,
  EventDispatcherHook,
  MemoHook,
  Reducer,
  ReducerHook,
  RefHook,
  StateHook,
  StyleSheetHook,
} from '../api/hook';
import type { ValueOf } from '../shared/type';
import type { StyleBundle, StyleSheet } from '../api/style';
import type { Context } from '../api/context';
import type { Ref } from '../api/ref';
import { Fiber } from '../reconciler/fiber';
import type { WorkContext } from '../reconciler/work-context';
import { RootImpl } from '../core/root';
import {
  type EffectHookPayload,
  type ReducerHookPayload,
  type CallbackHookPayload,
  type MemoHookPayload,
  type StyleSheetHookPayload,
  createEffectPayload,
  createReducerPayload,
  createCallbackPayload,
  createMemoPayload,
} from '../hooks/payload';
import { EffectFlag, EffectTag } from '../hooks/effect';
import { objectHasOwnProperty } from '../shared/object';
import { arrayEquals } from '../shared/array';
import type { AnyFunction } from '../shared/type';
import type { EventDispatcher } from '../dom/dispatcher';
import {
  getContextKey,
  getContextName,
  type ContextKey,
} from '../core/context';
import { createRef } from '../core/ref';
import { findFiberRoot } from '../core/traversal';

export class Hook<P = unknown> {
  public tag: HookTagValue;
  public next: Hook | null;
  public payload: P | null;

  constructor(tag: HookTagValue) {
    this.tag = tag;
    this.next = null;
    this.payload = null;
  }
}

export const HookTag = {
  Effect: 1,
  Context: 2,
  Style: 3,
  Reducer: 4,
  Ref: 5,
  Callback: 6,
  Memo: 7,
};

export type HookTagValue = ValueOf<typeof HookTag>;

export type HookDispatcher = {
  useState: StateHook;
  useEffect: EffectHook;
  useLayoutEffect: EffectHook;
  useContext: ContextHook;
  useStyleSheet: StyleSheetHook;
  useReducer: ReducerHook;
  useRef: RefHook;
  useCallback: CallbackHook;
  useMemo: MemoHook;
  useEventDispatcher: EventDispatcherHook;
};

let activeContext: HookDispatcher | null = null;

/**
 * Runs `render` with `context` serving all hook calls. The previous context is
 * always restored, so renders can be nested and a failed render leaks no state.
 */
export function withHooks<T>(context: HookDispatcher, render: () => T): T {
  const previousContext = activeContext;
  activeContext = context;
  try {
    return render();
  } finally {
    activeContext = previousContext;
  }
}

function getActiveContext(): HookDispatcher {
  if (activeContext === null) {
    throw new Error('Hooks can only be called while rendering a component');
  }
  return activeContext;
}

/** Hook state of a single component render. */
abstract class HookContext {
  protected readonly fiber: Fiber;
  protected readonly workContext: WorkContext;
  private workInProgressHook: Hook | null;

  constructor(fiber: Fiber, workContext: WorkContext) {
    this.fiber = fiber;
    this.workContext = workContext;
    this.workInProgressHook = null;
  }

  public useEventDispatcher(): EventDispatcher {
    const rootFiber = findFiberRoot(this.fiber);
    const root = rootFiber!.stateNode as RootImpl;
    return root.dispatcher;
  }

  protected appendHook(tag: HookTagValue): Hook {
    const hook = new Hook(tag);

    if (this.workInProgressHook === null) {
      this.fiber.memoizedState = hook;
    } else {
      this.workInProgressHook.next = hook;
    }
    this.workInProgressHook = hook;

    return hook;
  }
}

/** Serves the first render of a component. */
export class MountHookContext extends HookContext implements HookDispatcher {
  public useState<T>(initialState: T): [T, (value: T) => void] {
    return this.useReducer(stateReducer, initialState);
  }

  public useEffect(create: EffectCreator, deps: readonly unknown[]): void {
    const hook = this.appendHook(HookTag.Effect);
    const payload = createEffectPayload(
      create,
      deps,
      EffectFlag.Create | EffectFlag.Passive,
    );
    hook.payload = payload;
    this.workContext.pushPassiveEffect(payload);
  }

  public useLayoutEffect(
    create: EffectCreator,
    deps: readonly unknown[],
  ): void {
    const hook = this.appendHook(HookTag.Effect);
    hook.payload = createEffectPayload(create, deps, EffectFlag.Create);
    this.fiber.effectTag |= EffectTag.Effect;
  }

  public useContext<T>(context: Context<T>): T {
    this.appendHook(HookTag.Context);
    const key = getContextKey(context);
    addContextType(this.fiber, key);
    const fullContext = this.fiber.fullContext;
    if (!objectHasOwnProperty(fullContext, key)) {
      throw new Error(
        `Context value for context '${getContextName(context)}' not defined`,
      );
    }
    return fullContext[key] as T;
  }

  public useStyleSheet<S extends StyleBundle>(
    styleSheet: StyleSheet<S>,
  ): Record<keyof S, string> {
    const hook = this.appendHook(HookTag.Style);
    const payload = styleSheet;
    hook.payload = payload;
    this.fiber.effectTag |= EffectTag.Style;
    return payload.classNames;
  }

  public useReducer<T, A>(
    reducer: Reducer<T, A>,
    initialState: T,
  ): [T, (action: A) => void] {
    const hook = this.appendHook(HookTag.Reducer);
    const payload = createReducerPayload(this.fiber, reducer, initialState);
    hook.payload = payload;
    return [initialState, payload.dispatch];
  }

  public useRef<T>(initialValue: T): Ref<T> {
    const hook = this.appendHook(HookTag.Ref);
    const ref = createRef(initialValue);
    hook.payload = ref;
    return ref;
  }

  public useCallback<T extends AnyFunction>(
    callback: T,
    deps: readonly unknown[],
  ): T {
    const hook = this.appendHook(HookTag.Callback);
    const payload = createCallbackPayload(callback, deps);
    hook.payload = payload;
    return payload.callback;
  }

  public useMemo<T>(create: () => T, deps: readonly unknown[]): T {
    const hook = this.appendHook(HookTag.Memo);
    const payload = createMemoPayload(create, deps);
    hook.payload = payload;
    return payload.value;
  }
}

/** Serves re-renders, carrying hook payloads over from the previous render. */
export class UpdateHookContext extends HookContext implements HookDispatcher {
  private currentHook: Hook | null = null;

  public useState<T>(initialState: T): [T, (value: T) => void] {
    return this.useReducer(stateReducer, initialState);
  }

  public useEffect(create: EffectCreator, deps: readonly unknown[]): void {
    const hook = this.updateHook(HookTag.Effect);
    const payload = hook.payload as EffectHookPayload;
    if (!arrayEquals(payload.deps, deps)) {
      payload.flags |= EffectFlag.Destroy;
      this.workContext.pushPassiveEffect(payload);
      const updatedPayload = createEffectPayload(
        create,
        deps,
        EffectFlag.Create | EffectFlag.Passive,
      );
      hook.payload = updatedPayload;
      this.workContext.pushPassiveEffect(updatedPayload);
    }
  }

  public useLayoutEffect(
    create: EffectCreator,
    deps: readonly unknown[],
  ): void {
    const hook = this.updateHook(HookTag.Effect);
    const payload = hook.payload as EffectHookPayload;
    if (!arrayEquals(payload.deps, deps)) {
      hook.payload = createEffectPayload(create, deps, EffectFlag.Create);
      this.fiber.effectTag |= EffectTag.Effect;
    }
  }

  public useContext<T>(context: Context<T>): T {
    this.updateHook(HookTag.Context);
    const key = getContextKey(context);
    const fullContext = this.fiber.fullContext;
    if (!objectHasOwnProperty(fullContext, key)) {
      throw new Error('Context value not defined');
    }
    return fullContext[key] as T;
  }

  public useStyleSheet<S extends StyleBundle>(
    styleSheet: StyleSheet<S>,
  ): Record<keyof S, string> {
    const hook = this.updateHook(HookTag.Style);
    let payload = hook.payload as StyleSheetHookPayload<S>;
    if (payload !== styleSheet) {
      payload = styleSheet;
      hook.payload = payload;
      this.fiber.effectTag |= EffectTag.Style;
    }
    return payload.classNames;
  }

  public useReducer<T, A>(
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    reducer: Reducer<T, A>,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    initialState: T,
  ): [T, (action: A) => void] {
    const hook = this.updateHook(HookTag.Reducer);
    const payload = hook.payload as ReducerHookPayload;
    if (payload.dirty) {
      payload.memoizedState = payload.nextState;
      payload.nextState = null;
      payload.dirty = false;
    }
    payload.fiber = this.fiber;
    return [payload.memoizedState as T, payload.dispatch];
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  public useRef<T>(initialValue: T): Ref<T> {
    const hook = this.updateHook(HookTag.Ref);
    return hook.payload as Ref<T>;
  }

  public useCallback<T extends AnyFunction>(
    callback: T,
    deps: readonly unknown[],
  ): T {
    const hook = this.updateHook(HookTag.Callback);
    const payload = hook.payload as CallbackHookPayload<T>;
    if (!arrayEquals(payload.deps, deps)) {
      const updatedPayload = (hook.payload = createCallbackPayload(
        callback,
        deps,
      ));
      return updatedPayload.callback;
    } else {
      return payload.callback;
    }
  }

  public useMemo<T>(create: () => T, deps: readonly unknown[]): T {
    const hook = this.updateHook(HookTag.Memo);
    const payload = hook.payload as MemoHookPayload<T>;
    if (!arrayEquals(payload.deps, deps)) {
      const newPayload = createMemoPayload(create, deps);
      hook.payload = newPayload;
      return newPayload.value;
    } else {
      return payload.value;
    }
  }

  private updateHook(tag: HookTagValue): Hook {
    if (this.currentHook === null) {
      const current = this.fiber.alternate as Fiber;
      this.currentHook = current.memoizedState as Hook | null;
    } else {
      this.currentHook = this.currentHook.next;
    }

    if (this.currentHook === null) {
      throw new Error('Rendered more hooks than during the previous render');
    } else if (this.currentHook.tag !== tag) {
      throw new Error(
        'Hook type mismatch. Always render hooks in the same order.',
      );
    }

    const hook = this.appendHook(tag);
    hook.payload = this.currentHook.payload;
    return hook;
  }
}

function stateReducer<T>(currentState: T, value: T): T {
  return value;
}

function addContextType(fiber: Fiber, key: ContextKey): void {
  if (!fiber.contextTypes.includes(key)) {
    fiber.contextTypes = [...fiber.contextTypes, key];
  }
}

export function useState<T>(initialState: T): [T, (value: T) => void] {
  return getActiveContext().useState(initialState);
}

export function useEffect(
  create: EffectCreator,
  deps: readonly unknown[],
): void {
  getActiveContext().useEffect(create, deps);
}

export function useLayoutEffect(
  create: EffectCreator,
  deps: readonly unknown[],
): void {
  getActiveContext().useLayoutEffect(create, deps);
}

export function useContext<T>(context: Context<T>): T {
  return getActiveContext().useContext(context);
}

export function useStyleSheet<S extends StyleBundle>(
  styleSheet: StyleSheet<S>,
): Record<keyof S, string> {
  return getActiveContext().useStyleSheet(styleSheet);
}

export function useReducer<T, A>(
  reducer: Reducer<T, A>,
  initialState: T,
): [T, (action: A) => void] {
  return getActiveContext().useReducer(reducer, initialState);
}

export function useRef<T>(initialValue: T): Ref<T> {
  return getActiveContext().useRef(initialValue);
}

export function useCallback<T extends AnyFunction>(
  callback: T,
  deps: readonly unknown[],
): T {
  return getActiveContext().useCallback(callback, deps);
}

export function useMemo<T>(create: () => T, deps: readonly unknown[]): T {
  return getActiveContext().useMemo(create, deps);
}

export function useEventDispatcher(): EventDispatcher {
  return getActiveContext().useEventDispatcher();
}
