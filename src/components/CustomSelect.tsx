import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export interface CustomSelectOption<T extends string = string> {
  value: T;
  label: ReactNode;
  /** Optional second line inside the menu. Hidden when space is tight. */
  description?: string;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface CustomSelectProps<T extends string = string> {
  value: T;
  options: Array<CustomSelectOption<T>>;
  onChange: (value: T) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  /** sm = 36px trigger for dense rows, md = 44px for forms. */
  size?: 'sm' | 'md';
  /** Preferred menu width. The trigger width is used when it is wider. */
  menuWidth?: number;
}

interface MenuBox {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  placement: 'top' | 'bottom';
}

/**
 * CustomSelect — the only dropdown used by the app.
 *
 * • never renders a native <select>
 * • renders through createPortal on document.body so a drawer, modal or
 *   `overflow: hidden` ancestor can never clip it
 * • sits above every layer through `--z-select`
 * • reads every colour from the theme variables (dark + light)
 * • keyboard: ↑ ↓ Home End Enter Space Esc Tab + type-ahead
 * • motion: transform / opacity only
 */
export function CustomSelect<T extends string = string>({
  value,
  options,
  onChange,
  placeholder = '请选择',
  className,
  ariaLabel,
  disabled,
  size = 'md',
  menuWidth = 260,
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [box, setBox] = useState<MenuBox | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const reduced = useReducedMotion();

  const selectedIndex = useMemo(
    () => options.findIndex((option) => option.value === value),
    [options, value],
  );
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const measure = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportW = window.visualViewport?.width ?? window.innerWidth;
    const viewportH = window.visualViewport?.height ?? window.innerHeight;
    const width = Math.min(
      Math.max(rect.width, menuWidth, size === 'sm' ? 196 : 224),
      Math.max(200, viewportW - 24),
    );
    const spaceBelow = viewportH - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const placement: 'top' | 'bottom' = spaceBelow < 272 && spaceAbove > spaceBelow ? 'top' : 'bottom';
    const maxHeight = Math.min(340, Math.max(132, placement === 'top' ? spaceAbove : spaceBelow));
    const left = Math.min(Math.max(10, rect.left), Math.max(10, viewportW - width - 10));
    setBox({
      left,
      width,
      top: placement === 'bottom' ? Math.round(rect.bottom + 8) : undefined,
      bottom: placement === 'top' ? Math.round(viewportH - rect.top + 8) : undefined,
      maxHeight,
      placement,
    });
  }, [menuWidth, size]);

  const close = useCallback((focusTrigger = false) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }, []);

  const openMenu = useCallback(
    (index?: number) => {
      if (disabled || !options.length) return;
      const nextIndex = index ?? (selectedIndex >= 0 ? selectedIndex : 0);
      setActiveIndex(nextIndex);
      measure();
      setOpen(true);
    },
    [disabled, measure, options.length, selectedIndex],
  );

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    menuRef.current?.focus({ preventScroll: true });
    menuRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex, measure]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      close();
    };
    const onResize = () => close();
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [close, open]);

  const move = (direction: 1 | -1) => {
    setActiveIndex((current) => {
      if (!options.length) return 0;
      let next = current;
      for (let step = 0; step < options.length; step += 1) {
        next = (next + direction + options.length) % options.length;
        if (!options[next]?.disabled) return next;
      }
      return current;
    });
  };

  const commit = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    if (option.value !== value) onChange(option.value);
    close(true);
  };

  const typeahead = (key: string) => {
    const lower = key.toLowerCase();
    const index = options.findIndex((option) => {
      const label = typeof option.label === 'string' ? option.label : option.value;
      return label.toLowerCase().startsWith(lower) && !option.disabled;
    });
    if (index < 0) return;
    if (open) setActiveIndex(index);
    else openMenu(index);
  };

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (open) move(event.key === 'ArrowDown' ? 1 : -1);
      else openMenu();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) commit(activeIndex);
      else openMenu();
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Tab' && open) close();
    if (event.key.length === 1 && /\S/.test(event.key)) typeahead(event.key);
  };

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      commit(activeIndex);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Tab') {
      close();
      return;
    }
    if (event.key.length === 1 && /\S/.test(event.key)) typeahead(event.key);
  };

  const menu =
    open && box
      ? createPortal(
          <AnimatePresence>
            <motion.div
              key="custom-select-menu"
              ref={menuRef}
              id={listId}
              role="listbox"
              aria-label={ariaLabel}
              tabIndex={-1}
              className={cn('custom-select-menu', `is-${box.placement}`)}
              style={{
                left: box.left,
                width: box.width,
                top: box.top,
                bottom: box.bottom,
                maxHeight: box.maxHeight,
                transformOrigin: box.placement === 'top' ? 'bottom center' : 'top center',
              }}
              initial={{ opacity: 0, scale: 0.97, y: box.placement === 'top' ? 6 : -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: box.placement === 'top' ? 6 : -6 }}
              transition={{ duration: reduced ? 0 : 0.16, ease: [0.16, 1, 0.3, 1] }}
              onKeyDown={onMenuKeyDown}
            >
              {options.map((option, index) => {
                const isSelected = option.value === value;
                return (
                  <button
                    key={option.value}
                    id={`${listId}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-index={index}
                    data-active={index === activeIndex}
                    data-selected={isSelected}
                    disabled={option.disabled}
                    className="custom-select-option"
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => commit(index)}
                  >
                    {option.icon ? <span className="custom-select-option-icon">{option.icon}</span> : null}
                    <span className="custom-select-option-text">
                      <span className="custom-select-option-label">{option.label}</span>
                      {option.description ? (
                        <span className="custom-select-option-desc">{option.description}</span>
                      ) : null}
                    </span>
                    {isSelected ? <Check size={17} className="custom-select-check" /> : null}
                  </button>
                );
              })}
            </motion.div>
          </AnimatePresence>,
          document.body,
        )
      : null;

  return (
    <div className={cn('custom-select', `is-${size}`, className)}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        className="custom-select-trigger"
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        <span className={cn('custom-select-value', !selected && 'is-placeholder')}>
          {selected?.icon ? <span className="custom-select-option-icon">{selected.icon}</span> : null}
          <span className="custom-select-value-text">{selected ? selected.label : placeholder}</span>
        </span>
        <motion.span
          className="custom-select-chevron"
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: reduced ? 0 : 0.18, ease: 'easeOut' }}
        >
          <ChevronDown size={17} />
        </motion.span>
      </button>
      {menu}
    </div>
  );
}
