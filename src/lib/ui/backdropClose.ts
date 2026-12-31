import type { MouseEvent } from 'react';

/**
 * Props for a dialog backdrop: closes only when the mouse is pressed on the backdrop itself.
 * With `onClick`, selecting text in a form and releasing the mouse outside it closed the form.
 */
export function backdropClose(onClose: () => void) {
  return {
    onMouseDown: (e: MouseEvent<HTMLElement>) => {
      if (e.button === 0 && e.target === e.currentTarget) onClose();
    },
  };
}
