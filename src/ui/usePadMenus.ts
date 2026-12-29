import { useEffect } from 'react';

/** D-pad / stick moves focus between visible menu buttons, A presses, so a pad never needs a mouse. */
export function usePadMenus(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    // start with everything "held" so the press that opened this menu is not replayed
    let prev = { next: true, back: true, ok: true };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const gp = navigator.getGamepads?.().find((g) => g);
      if (!gp) return;
      const on = (i: number) => !!gp.buttons[i]?.pressed;
      const [x = 0, y = 0] = gp.axes;
      const now = { next: on(13) || on(15) || x > 0.6 || y > 0.6, back: on(12) || on(14) || x < -0.6 || y < -0.6, ok: on(0) };
      const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.screen button'));
      // the top-most layer (e.g. the help dialog) wins
      const top = buttons.filter((b) => b.closest('.screen.top'));
      const list = top.length ? top : buttons;
      const at = list.indexOf(document.activeElement as HTMLButtonElement);
      if (list.length) {
        if (now.next && !prev.next) list[(at + 1) % list.length].focus();
        if (now.back && !prev.back) list[(at <= 0 ? list.length : at) - 1].focus();
        if (now.ok && !prev.ok) (list[at] ?? list.find((b) => b.classList.contains('primary')) ?? list[0]).click();
      }
      prev = now;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}
