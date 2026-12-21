---
name: nano-ui
description: Build and debug browser apps using Nano UI (@nano-ui/nano). Use for Nano JSX setup, TypeScript components, hooks, DOM events, and CSS-in-JS in projects that use or request this library.
---

# Nano UI

Nano is a small, React-like UI library for the browser. It provides function
components, hooks, a typed JSX runtime, a virtual DOM, and built-in CSS-in-JS.

Import public APIs and types from `@nano-ui/nano`. Check the installed package's
declarations when a familiar React API or prop looks plausible. Follow the
app's existing entry point and styling conventions.

## Set up JSX and mount

For a new TypeScript app, install `@nano-ui/nano` with the project's package
manager. Use `.tsx` files and set `"jsx": "react-jsx"` and
`"jsxImportSource": "@nano-ui/nano"` in the app's compiler options. The automatic
runtime comes from Nano.

Once the container exists, call `const root = render(<App />, container)` with
an `HTMLElement`. Reuse `root.render(node)` for external updates and call
`root.unmount()` for teardown. Component state updates schedule their own renders.

## Write components

- Use `JSX.Element` for components returning JSX or `null`. For optional content,
  use `visible ? <Panel /> : null`. Booleans and `undefined` are outside Nano's
  `Renderable` type.
- Use `PropsWithChildren<P>` for optional children. For keyed custom components,
  declare `PropsWithKey<P>` and pass stable keys. Pass the ID separately if the
  component needs to read it.
- Keep hooks in the same order across renders. `useState(initialValue)` stores
  its argument directly, and the setter takes the next value. A function passed
  to either is stored as data. Use `useReducer(reducer, initialState)` when
  several updates need to build on pending state.
- Supply dependency arrays to `useEffect`, `useLayoutEffect`, `useMemo`, and
  `useCallback`. Return cleanup functions from effects that subscribe to events.
- Define `const Theme = createContext<string>('Theme')` at module scope. The
  argument names the context. Render `<Theme value="dark"><App /></Theme>` and
  read `useContext(Theme)` in a descendant. A missing provider throws.

## Handle input and events

Use `onInput` for each edit and `onChange` for the browser's change event.
Read the input's value from `event.target`. For extracted handlers, import
types such as `InputEvent<HTMLInputElement>` from Nano. For direct DOM access,
pass `useRef<HTMLInputElement | null>(null)` to `ref` and guard `.current`.

Use `useEventDispatcher()` to register global handlers scoped to the current
Nano root. Call `dispatcher.addFilter` inside `useEffect` and return the cleanup
function it provides to remove the handlers when the effect ends.

```ts
import { useEffect, useEventDispatcher } from '@nano-ui/nano';

export function useEscape(onEscape: () => void): void {
  const dispatcher = useEventDispatcher();

  useEffect(() => {
    return dispatcher.addFilter({
      onKeyDown(event) {
        if (event.key === 'Escape') onEscape();
      },
    });
  }, [dispatcher, onEscape]);
}
```

## Style components

Define reusable sheets at module scope. Call `useStyleSheet` inside the component
to register the rules and obtain class names. Nano uses the JSX prop `class`
where React uses `className`. Use inline `style` for values that change with state.

Use Nano's `css` tagged template to create a class rule and `keyframes` to
create an `@keyframes` rule. Include both rules in the sheet. Interpolate the
keyframes rule directly in `animation` or `animation-name`. Nano expands
`${fadeIn}` to the generated animation name.

`createStyleSheet` accepts a style object or a callback that returns one. The
callback runs once when the sheet is created. Use it when one rule references
another. Here, `${greeting}` expands to the generated class selector, including
the leading dot.

```tsx
import {
  createStyleSheet,
  css,
  keyframes,
  useState,
  useStyleSheet,
} from '@nano-ui/nano';

const styles = createStyleSheet(() => {
  const fadeIn = keyframes`
    from {
      opacity: 0;
    }
  `;
  const greeting = css`
    color: dimgray;
    animation: ${fadeIn} 200ms ease-in;
  `;

  return {
    fadeIn,
    greeting,
    field: css`
      display: grid;
      gap: 0.5rem;

      &:focus-within ${greeting} {
        color: royalblue;
      }
    `,
  };
});

export function NameField(): JSX.Element {
  const classes = useStyleSheet(styles);
  const [name, setName] = useState('');

  return (
    <label class={classes.field}>
      Name
      <input value={name} onInput={(event) => setName(event.target.value)} />
      {name ? <span class={classes.greeting}>Hello, {name}!</span> : null}
    </label>
  );
}
```

## Verify the change

Run the app's type check and exercise the changed interaction. Nano schedules
hook updates with `requestAnimationFrame`, so wait for the DOM change or advance
the frame in tests before asserting the result.
