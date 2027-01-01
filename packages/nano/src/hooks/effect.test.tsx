import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEffect, useLayoutEffect } from './hook';
import { render } from '../core/render';
import type { PropsWithKey } from '../api/key';

type Props = PropsWithKey<{ id: string }>;

// Components that render null never touch the DOM, so an event target is enough
function createContainer(): HTMLElement {
  return new EventTarget() as HTMLElement;
}

describe('effect.ts', () => {
  let log: string[];

  const Passive = ({ id }: Props): JSX.Element => {
    useEffect(() => {
      log.push(`create ${id}`);
      return (): void => void log.push(`destroy ${id}`);
    }, [id]);
    return null;
  };

  const Layout = ({ id }: Props): JSX.Element => {
    useLayoutEffect(() => {
      log.push(`create ${id}`);
      return (): void => void log.push(`destroy ${id}`);
    }, [id]);
    return null;
  };

  const Failing = (): JSX.Element => {
    throw new Error('Render failed');
  };

  beforeEach(() => {
    log = [];
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('useEffect', () => {
    it('runs asynchronously after the commit', () => {
      render(<Passive id="a" />, createContainer());
      expect(log).toEqual([]);

      vi.runAllTimers();
      expect(log).toEqual(['create a']);
    });

    it('replaces the effect only when its dependencies change', () => {
      const root = render(<Passive id="a" />, createContainer());
      root.render(<Passive id="a" />);
      vi.runAllTimers();
      expect(log).toEqual(['create a']);

      root.render(<Passive id="b" />);
      vi.runAllTimers();
      expect(log).toEqual(['create a', 'destroy a', 'create b']);
    });

    it('cleans up after unmount', () => {
      const root = render(<Passive id="a" />, createContainer());
      root.unmount();
      vi.runAllTimers();
      expect(log).toEqual(['create a', 'destroy a']);
    });

    it('flushes pending effects before the same root renders again', () => {
      const root = render(<Passive id="a" />, createContainer());
      root.render(null);
      expect(log).toEqual(['create a']);
    });

    it('does not flush pending effects when another root renders', () => {
      render(<Passive id="a" />, createContainer());
      render(<Passive id="b" />, createContainer());
      expect(log).toEqual([]);

      vi.runAllTimers();
      expect(log).toEqual(['create a', 'create b']);
    });

    it('does not run effects of a render that failed', () => {
      const element = [<Passive id="a" key="a" />, <Failing key="b" />];
      expect(() => render(element, createContainer())).toThrow('Render failed');

      render(null, createContainer());
      vi.runAllTimers();
      expect(log).toEqual([]);
    });

    it('keeps the committed effect when an update fails', () => {
      const root = render([<Passive id="a" key="a" />], createContainer());
      vi.runAllTimers();

      const update = [<Passive id="b" key="a" />, <Failing key="b" />];
      expect(() => root.render(update)).toThrow('Render failed');
      vi.runAllTimers();
      expect(log).toEqual(['create a']);

      root.render([<Passive id="c" key="a" />]);
      vi.runAllTimers();
      expect(log).toEqual(['create a', 'destroy a', 'create c']);
    });
  });

  describe('useLayoutEffect', () => {
    it('runs synchronously and cleans up after unmount', () => {
      const root = render(<Layout id="a" />, createContainer());
      expect(log).toEqual(['create a']);

      root.unmount();
      expect(log).toEqual(['create a', 'destroy a']);
    });

    it('cleans up the previous effect when its dependencies change', () => {
      const root = render(<Layout id="a" />, createContainer());
      root.render(<Layout id="b" />);
      expect(log).toEqual(['create a', 'destroy a', 'create b']);
    });

    it('can render another root without running passive effects early', () => {
      const Nested = (): JSX.Element => {
        useLayoutEffect(() => {
          render(null, createContainer());
        }, []);
        return null;
      };

      const element = [
        <Nested key="nested" />,
        <Passive id="passive" key="passive" />,
        <Layout id="layout" key="layout" />,
      ];
      render(element, createContainer());
      vi.runAllTimers();

      expect(log).toEqual(['create layout', 'create passive']);
    });
  });
});
