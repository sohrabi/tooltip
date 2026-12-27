import { afterEach, describe, expect, it, vi } from 'vitest';
import { initTooltip } from '../src/index';

const createTarget = (content = 'Helpful text'): HTMLButtonElement => {
  const target = document.createElement('button');
  target.dataset.tooltip = content;
  document.body.appendChild(target);
  vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 40, 20));
  return target;
};

const getTooltip = (): HTMLElement => {
  const tooltip = document.querySelector('.sohrabi-tooltip');
  if (!(tooltip instanceof HTMLElement)) throw new Error('Tooltip element was not created.');

  vi.spyOn(tooltip, 'offsetWidth', 'get').mockReturnValue(80);
  vi.spyOn(tooltip, 'offsetHeight', 'get').mockReturnValue(30);
  return tooltip;
};

const hover = (target: HTMLElement): void => {
  target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
};

interface AnimationFrameRequest {
  callback: FrameRequestCallback;
  id: number;
}

const mockAnimationFrames = (): {
  cancel: ReturnType<typeof vi.spyOn>;
  requests: AnimationFrameRequest[];
} => {
  const requests: AnimationFrameRequest[] = [];
  let nextId = 1;

  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
    const id = nextId++;
    requests.push({ callback, id });
    return id;
  });
  const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

  return { cancel, requests };
};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('initTooltip', () => {
  it('creates one hidden and accessible tooltip element', () => {
    const instance = initTooltip();
    const tooltip = getTooltip();

    expect(tooltip.getAttribute('role')).toBe('tooltip');
    expect(tooltip.getAttribute('aria-hidden')).toBe('true');
    expect(tooltip.style.display).toBe('none');

    instance.destroy();
  });

  it('returns the existing instance when initialized more than once', () => {
    const firstInstance = initTooltip();
    const secondInstance = initTooltip({ color: 'red' });

    expect(secondInstance).toBe(firstInstance);
    expect(document.querySelectorAll('.sohrabi-tooltip')).toHaveLength(1);
    firstInstance.destroy();
  });

  it('shows plain text on hover and links it to the target', () => {
    const target = createTarget('<strong>Safe content</strong>');
    const instance = initTooltip();
    const tooltip = getTooltip();

    hover(target);

    expect(tooltip.textContent).toBe('<strong>Safe content</strong>');
    expect(tooltip.querySelector('strong')).toBeNull();
    expect(tooltip.style.visibility).toBe('visible');
    expect(tooltip.getAttribute('aria-hidden')).toBe('false');
    expect(target.getAttribute('aria-describedby')).toContain(tooltip.id);

    instance.destroy();
  });

  it('wraps long unbroken content within the tooltip', () => {
    const target = createTarget('a'.repeat(500));
    const instance = initTooltip();
    const tooltip = getTooltip();

    hover(target);

    expect(tooltip.style.overflowWrap).toBe('anywhere');
    instance.destroy();
  });

  it('renders HTML only when it is explicitly enabled', () => {
    const target = createTarget('<strong>Trusted content</strong>');
    const instance = initTooltip({ allowHTML: true });
    const tooltip = getTooltip();

    hover(target);

    expect(tooltip.querySelector('strong')?.textContent).toBe('Trusted content');
    instance.destroy();
  });

  it('uses valid requested positions and ignores invalid values', () => {
    const target = createTarget();
    target.dataset.positions = 'invalid, right';
    const instance = initTooltip({ offset: 8 });
    const tooltip = getTooltip();

    hover(target);

    expect(tooltip.dataset.position).toBe('right');
    expect(tooltip.style.left).toBe('148px');
    instance.destroy();
  });

  it('falls back to a position that fits inside the viewport', () => {
    const target = createTarget();
    target.dataset.positions = 'right';
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(980, 100, 40, 20));
    const instance = initTooltip();
    const tooltip = getTooltip();

    hover(target);

    expect(tooltip.dataset.position).toBe('left');
    expect(tooltip.style.visibility).toBe('visible');
    instance.destroy();
  });

  it('keeps the tooltip visible while the target remains focused', () => {
    const target = createTarget();
    const instance = initTooltip();
    const tooltip = getTooltip();

    hover(target);
    target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    target.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));

    expect(tooltip.style.display).toBe('block');
    target.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(tooltip.style.display).toBe('none');

    instance.destroy();
  });

  it('restores an existing aria-describedby value when hidden', () => {
    const target = createTarget();
    target.setAttribute('aria-describedby', 'existing-description');
    const instance = initTooltip();
    getTooltip();

    hover(target);
    instance.hide();

    expect(target.getAttribute('aria-describedby')).toBe('existing-description');
    instance.destroy();
  });

  it('preserves aria-describedby values added while the tooltip is visible', () => {
    const target = createTarget();
    target.setAttribute('aria-describedby', 'existing-description');
    const instance = initTooltip();
    const tooltip = getTooltip();

    hover(target);
    target.setAttribute('aria-describedby', `existing-description dynamic-description ${tooltip.id}`);
    instance.hide();

    expect(target.getAttribute('aria-describedby')).toBe('existing-description dynamic-description');
    instance.destroy();
  });

  it('refreshes changed content without creating another tooltip', () => {
    const target = createTarget('Before');
    const instance = initTooltip();
    const tooltip = getTooltip();

    hover(target);
    target.dataset.tooltip = 'After';
    instance.refresh();

    expect(tooltip.textContent).toBe('After');
    expect(document.querySelectorAll('.sohrabi-tooltip')).toHaveLength(1);
    instance.destroy();
  });

  it('hides on Escape', () => {
    const target = createTarget();
    const instance = initTooltip();
    const tooltip = getTooltip();

    hover(target);
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));

    expect(tooltip.style.display).toBe('none');
    instance.destroy();
  });

  it('removes the element and all behavior when destroyed', () => {
    const target = createTarget();
    const instance = initTooltip();
    getTooltip();

    instance.destroy();
    instance.destroy();
    hover(target);

    expect(document.querySelector('.sohrabi-tooltip')).toBeNull();
    expect(target.hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('zoom animation', () => {
  it('finishes the zoom on the next animation frame', () => {
    const target = createTarget();
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const { requests } = mockAnimationFrames();

      hover(target);

      expect(requests).toHaveLength(1);
      expect(tooltip.style.transition).toContain('transform');
      expect(tooltip.style.opacity).toBe('0');
      expect(tooltip.style.transform).toBe('scale(0)');

      requests[0]!.callback(0);

      expect(tooltip.style.opacity).toBe('1');
      expect(tooltip.style.transform).toBe('scale(1)');
    } finally {
      instance.destroy();
    }
  });

  it('updates content and position without restarting the zoom on repeated activation', () => {
    const target = createTarget('Before');
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const { requests } = mockAnimationFrames();

      hover(target);
      const firstRequest = requests[0]!;

      target.dataset.tooltip = 'After';
      vi.mocked(target.getBoundingClientRect).mockReturnValue(new DOMRect(140, 100, 40, 20));
      hover(target);
      target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

      expect(tooltip.textContent).toBe('After');
      expect(requests).toHaveLength(1);
      expect(requests[0]).toBe(firstRequest);
      expect(tooltip.style.transform).toBe('scale(0)');
      expect(tooltip.style.left).toBe('120px');

      firstRequest.callback(0);

      expect(tooltip.style.transform).toBe('scale(1)');
    } finally {
      instance.destroy();
    }
  });

  it('cancels a pending zoom frame when hidden', () => {
    const target = createTarget();
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const { cancel, requests } = mockAnimationFrames();

      hover(target);
      const pending = requests[0]!;
      instance.hide();

      expect(cancel).toHaveBeenCalledWith(pending.id);
      expect(tooltip.style.display).toBe('none');
      expect(tooltip.style.opacity).toBe('0');
      expect(tooltip.style.transform).toBe('scale(0)');
    } finally {
      instance.destroy();
    }
  });

  it('cancels a pending zoom frame when destroyed', () => {
    const target = createTarget();
    const instance = initTooltip();
    try {
      getTooltip();
      const { cancel, requests } = mockAnimationFrames();

      hover(target);
      const pending = requests[0]!;
      instance.destroy();

      expect(cancel).toHaveBeenCalledWith(pending.id);
      expect(document.querySelector('.sohrabi-tooltip')).toBeNull();
    } finally {
      instance.destroy();
    }
  });

  it('cancels the old zoom and starts a new one when the target changes', () => {
    const first = createTarget('First');
    const second = createTarget('Second');
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const { cancel, requests } = mockAnimationFrames();

      hover(first);
      const firstRequest = requests[0]!;
      hover(second);

      expect(cancel).toHaveBeenCalledWith(firstRequest.id);
      expect(requests).toHaveLength(2);
      expect(tooltip.textContent).toBe('Second');
      expect(first.hasAttribute('aria-describedby')).toBe(false);
      expect(second.getAttribute('aria-describedby')).toContain(tooltip.id);

      requests[1]!.callback(0);
      expect(tooltip.style.transform).toBe('scale(1)');
    } finally {
      instance.destroy();
    }
  });

  it('uses unscaled layout dimensions during scroll and refresh while animating', () => {
    const target = createTarget();
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const tooltipRect = vi
        .spyOn(tooltip, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, 0, 16, 6));
      const { requests } = mockAnimationFrames();

      hover(target);

      expect(tooltipRect).not.toHaveBeenCalled();
      expect(tooltip.style.left).toBe('80px');
      expect(tooltip.style.top).toBe('126px');

      vi.mocked(target.getBoundingClientRect).mockReturnValue(new DOMRect(120, 100, 40, 20));
      window.dispatchEvent(new Event('scroll'));

      expect(requests).toHaveLength(2);
      requests[1]!.callback(0);

      expect(tooltip.style.left).toBe('100px');
      expect(tooltip.style.top).toBe('126px');

      instance.refresh();

      expect(tooltip.style.left).toBe('100px');
      expect(tooltip.style.top).toBe('126px');
      expect(requests).toHaveLength(2);
      expect(tooltip.style.transform).toBe('scale(0)');
    } finally {
      instance.destroy();
    }
  });

  it('shows immediately with no transition when reduced motion is preferred', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query
    }) as unknown as MediaQueryList);

    const target = createTarget();
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const { requests } = mockAnimationFrames();

      hover(target);

      expect(requests).toHaveLength(0);
      expect(tooltip.style.transition).toBe('none');
      expect(tooltip.style.opacity).toBe('1');
      expect(tooltip.style.transform).toBe('scale(1)');
      expect(tooltip.style.visibility).toBe('visible');
    } finally {
      instance.destroy();
    }
  });

  it('does not schedule a zoom frame for an offscreen target', () => {
    const target = createTarget();
    vi.mocked(target.getBoundingClientRect).mockReturnValue(new DOMRect(-200, -200, 40, 20));
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const { requests } = mockAnimationFrames();

      hover(target);

      expect(requests).toHaveLength(0);
      expect(tooltip.style.display).toBe('none');
      expect(target.hasAttribute('aria-describedby')).toBe(false);
    } finally {
      instance.destroy();
    }
  });

  it('does not show a tooltip for a zero-area target', () => {
    const target = createTarget();
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 0, 0));
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const { requests } = mockAnimationFrames();

      hover(target);

      expect(requests).toHaveLength(0);
      expect(tooltip.style.display).toBe('none');
      expect(target.hasAttribute('aria-describedby')).toBe(false);
    } finally {
      instance.destroy();
    }
  });

  it('does not schedule a zoom frame for a disconnected target', () => {
    const target = createTarget();
    Object.defineProperty(target, 'isConnected', { configurable: true, get: () => false });
    const instance = initTooltip();
    try {
      const tooltip = getTooltip();
      const { requests } = mockAnimationFrames();

      hover(target);

      expect(requests).toHaveLength(0);
      expect(tooltip.style.display).toBe('none');
    } finally {
      instance.destroy();
    }
  });
});
