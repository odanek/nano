import { describe, expect, it } from 'vitest';
import { css, keyframes } from './style';

describe('style.ts', () => {
  describe('css', () => {
    it('interpolates keyframes as bare IDs and styles as class selectors', () => {
      const fadeIn = keyframes`
        from {
          opacity: 0;
        }
      `;
      const label = css`
        color: dimgray;
      `;

      const field = css`
        & ${label} {
          animation: ${fadeIn} 200ms ease-in;
        }
      `;

      expect(field.rule).toContain(`& .${label.id}`);
      expect(field.rule).toContain(`animation: ${fadeIn.id} 200ms ease-in;`);
    });
  });
});
