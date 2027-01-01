import { describe, expect, it } from 'vitest';
import {
  MountHookContext,
  UpdateHookContext,
  useRef,
  useState,
  withHooks,
} from './hook';
import { VNodeKind } from '../api/vnode';
import { createFiber, createWorkInProgress } from '../reconciler/fiber';
import { WorkContext } from '../reconciler/work-context';
import { render } from '../core/render';

// Components that render null never touch the DOM, so an event target is enough
function createContainer(): HTMLElement {
  return new EventTarget() as HTMLElement;
}

describe('hook.ts', () => {
  describe('withHooks', () => {
    it('runs hooks against a fiber without a root', () => {
      const current = createFiber(VNodeKind.Component, {}, null);
      const ref = withHooks(
        new MountHookContext(current, new WorkContext()),
        () => useRef(1),
      );

      const workInProgress = createWorkInProgress(current, {});
      const context = new UpdateHookContext(workInProgress, new WorkContext());

      expect(withHooks(context, () => useRef(2))).toBe(ref);
      expect(ref.current).toBe(1);
    });

    it('rejects a different hook order on update', () => {
      const current = createFiber(VNodeKind.Component, {}, null);
      withHooks(new MountHookContext(current, new WorkContext()), () =>
        useRef(1),
      );

      const workInProgress = createWorkInProgress(current, {});
      const context = new UpdateHookContext(workInProgress, new WorkContext());

      expect(() => withHooks(context, () => useState(1))).toThrow(
        'Hook type mismatch',
      );
    });

    it('rejects hooks called outside of a render', () => {
      expect(() => useState(0)).toThrow(
        'Hooks can only be called while rendering a component',
      );
    });
  });

  describe('rendering', () => {
    it('does not leak hook state from a component that throws', () => {
      const Failing = (): JSX.Element => {
        useState(0);
        throw new Error('Render failed');
      };
      const values: string[] = [];
      const Healthy = ({ label }: { label: string }): JSX.Element => {
        const [value] = useState('state');
        values.push(`${label}: ${value}`);
        return null;
      };

      expect(() => render(<Failing />, createContainer())).toThrow(
        'Render failed',
      );
      const root = render(<Healthy label="mount" />, createContainer());
      root.render(<Healthy label="update" />);

      expect(values).toEqual(['mount: state', 'update: state']);
    });

    it('restores the outer component after a nested render', () => {
      const Inner = (): JSX.Element => {
        useState('inner');
        return null;
      };
      const values: string[][] = [];
      const Outer = ({ label }: { label: string }): JSX.Element => {
        const [first] = useState('first');
        render(<Inner />, createContainer());
        const [second] = useState('second');
        values.push([label, first, second]);
        return null;
      };

      const root = render(<Outer label="mount" />, createContainer());
      root.render(<Outer label="update" />);

      expect(values).toEqual([
        ['mount', 'first', 'second'],
        ['update', 'first', 'second'],
      ]);
    });
  });
});
