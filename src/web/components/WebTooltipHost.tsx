import { useEffect } from 'react';
import { Platform } from 'react-native';

const SHOW_DELAY_MS = 320;
const EDGE_MARGIN = 8;
const VERTICAL_GAP = 8;
const MAX_WALK_DEPTH = 8;
const MAX_TOOLTIP_WIDTH = 260;

const INTERACTIVE_ROLES = new Set([
  'button',
  'tab',
  'link',
  'menuitem',
  'switch',
  'checkbox',
  'radio',
]);

function normalizeLabel(raw: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/,\s*tab,\s*\d+\s+of\s+\d+$/i, '')
    .trim();
}

function readTooltipText(el: HTMLElement): string {
  const custom = el.getAttribute('data-tooltip');
  if (custom && custom.trim()) return custom.trim();
  return normalizeLabel(el.getAttribute('aria-label'));
}

function isEligibleTarget(el: HTMLElement, text: string): boolean {
  if (!text) return false;
  if (el.getAttribute('title')?.trim()) return false;

  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  // Skip oversized scrims, overlays, and full-stage tap surfaces.
  if (rect.width > window.innerWidth * 0.6 && rect.height > window.innerHeight * 0.5) {
    return false;
  }

  const tag = el.tagName;
  const role = (el.getAttribute('role') || '').toLowerCase();
  if (tag === 'BUTTON' || tag === 'A' || INTERACTIVE_ROLES.has(role)) {
    return true;
  }

  // Allow small labeled status indicators and resize handles (e.g., default star, anchor dots).
  if (
    tag !== 'IMG' &&
    role !== 'img' &&
    role !== 'dialog' &&
    role !== 'alert' &&
    rect.width <= 64 &&
    rect.height <= 64
  ) {
    return true;
  }

  return false;
}

function resolveTooltipTarget(target: EventTarget | null): HTMLElement | null {
  if (typeof HTMLElement === 'undefined' || !(target instanceof Element)) {
    return null;
  }
  let current: Element | null = target;
  let depth = 0;
  while (current && current !== document.body && depth < MAX_WALK_DEPTH) {
    if (current instanceof HTMLElement) {
      const text = readTooltipText(current);
      if (isEligibleTarget(current, text)) {
        return current;
      }
    }
    current = current.parentElement;
    depth += 1;
  }
  return null;
}

function createTooltipElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('role', 'tooltip');
  Object.assign(el.style, {
    position: 'fixed',
    display: 'none',
    visibility: 'hidden',
    zIndex: '2147483647',
    pointerEvents: 'none',
    backgroundColor: '#101D17',
    color: '#FFFFFF',
    fontSize: '12px',
    lineHeight: '16px',
    fontWeight: '500',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    padding: '5px 9px',
    borderRadius: '6px',
    border: '1px solid rgba(255, 255, 255, 0.14)',
    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
    maxWidth: `${MAX_TOOLTIP_WIDTH}px`,
    whiteSpace: 'normal',
    textAlign: 'center',
  });
  return el;
}

/**
 * Web-only global hover tooltip layer that surfaces existing `accessibilityLabel` (`aria-label`)
 * and `data-tooltip` attributes as floating hints across all tabs, screens, and modals.
 */
export function WebTooltipHost() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof window === 'undefined' || !document.body) {
      return undefined;
    }

    const tipEl = createTooltipElement();
    document.body.appendChild(tipEl);

    let activeEl: HTMLElement | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const hide = () => {
      clearTimer();
      activeEl = null;
      tipEl.style.display = 'none';
      tipEl.style.visibility = 'hidden';
    };

    const showFor = (target: HTMLElement, text: string) => {
      const rect = target.getBoundingClientRect();
      tipEl.textContent = text;
      tipEl.style.visibility = 'hidden';
      tipEl.style.display = 'block';
      // Ensure tooltip sits above any recently appended modal portal.
      if (document.body.lastElementChild !== tipEl) {
        document.body.appendChild(tipEl);
      }

      const tipWidth = tipEl.offsetWidth;
      const tipHeight = tipEl.offsetHeight;
      const maxLeft = Math.max(EDGE_MARGIN, window.innerWidth - tipWidth - EDGE_MARGIN);
      const left = Math.max(EDGE_MARGIN, Math.min(maxLeft, Math.round(rect.left + rect.width / 2 - tipWidth / 2)));
      const placeBelow = rect.top < tipHeight + VERTICAL_GAP + EDGE_MARGIN;
      const rawTop = placeBelow
        ? rect.bottom + VERTICAL_GAP
        : rect.top - tipHeight - VERTICAL_GAP;
      const maxTop = Math.max(EDGE_MARGIN, window.innerHeight - tipHeight - EDGE_MARGIN);
      const top = Math.max(EDGE_MARGIN, Math.min(maxTop, Math.round(rawTop)));

      tipEl.style.left = `${left}px`;
      tipEl.style.top = `${top}px`;
      tipEl.style.visibility = 'visible';
    };

    const handleMouseOver = (event: MouseEvent) => {
      const target = resolveTooltipTarget(event.target);
      if (!target) {
        if (activeEl) hide();
        return;
      }
      if (target === activeEl) return;

      clearTimer();
      activeEl = target;
      tipEl.style.display = 'none';
      tipEl.style.visibility = 'hidden';

      timer = setTimeout(() => {
        timer = null;
        if (activeEl !== target || !target.isConnected) return;
        const freshText = readTooltipText(target);
        if (!isEligibleTarget(target, freshText)) return;
        showFor(target, freshText);
      }, SHOW_DELAY_MS);
    };

    const handleMouseOut = (event: MouseEvent) => {
      if (!activeEl) return;
      const related = event.relatedTarget;
      if (related instanceof Node && activeEl.contains(related)) return;
      hide();
    };

    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('mouseout', handleMouseOut, true);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('mousedown', hide, true);
    document.addEventListener('keydown', hide, true);
    document.addEventListener('scroll', hide, true);
    document.addEventListener('wheel', hide, true);
    window.addEventListener('blur', hide);

    return () => {
      clearTimer();
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('mouseout', handleMouseOut, true);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('mousedown', hide, true);
      document.removeEventListener('keydown', hide, true);
      document.removeEventListener('scroll', hide, true);
      document.removeEventListener('wheel', hide, true);
      window.removeEventListener('blur', hide);
      tipEl.remove();
    };
  }, []);

  return null;
}
