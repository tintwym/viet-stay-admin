"use client";

import {
  Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState,
  type ComponentProps, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { fold } from "@/lib/ws/core";

type Item = { value: string; label: string; hint?: string; disabled?: boolean };

const SEARCH_AFTER = 10;
const GAP = 6;
const EDGE = 8;
const MAX_HEIGHT = 320;

const norm = (s: string) => fold(s).replace(/đ/g, "d");

function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

function itemsOf(children: ReactNode, out: Item[] = []): Item[] {
  Children.forEach(children, (child) => {
    if (!isValidElement<ComponentProps<"option">>(child)) return;
    const { value, label, disabled, children: inner } = child.props;
    if (child.type !== "option") { itemsOf(inner, out); return; }
    const text = textOf(inner).replace(/\s+/g, " ").trim();
    out.push({ value: value === undefined ? text : String(value), label: label ?? text, disabled });
  });
  return out;
}

/** Finds the visible label of a control, including labels placed beside it without htmlFor. */
function labelOf(el: HTMLInputElement | HTMLButtonElement | null) {
  if (!el) return undefined;
  const prev = el.parentElement?.previousElementSibling;
  const label = el.labels?.[0] ?? (prev instanceof HTMLLabelElement ? prev : null);
  if (!label) return undefined;
  const text = label.contains(el) ? (label.querySelector("span")?.textContent ?? "") : (label.textContent ?? "");
  return text.replace(/\s*\*\s*$/, "").trim() || undefined;
}

/** Next enabled index from `from` in direction `step`, or `from` when there is none. */
function move(items: Item[], from: number, step: 1 | -1) {
  for (let i = from + step; i >= 0 && i < items.length; i += step) if (!items[i].disabled) return i;
  return from;
}

/** Keeps a floating menu attached to its anchor and closes it on outside presses or Escape. */
function useFloating(anchor: RefObject<HTMLElement | null>, close: (escaped: boolean) => void) {
  const menu = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  useLayoutEffect(() => { closeRef.current = close; });

  useLayoutEffect(() => {
    const a = anchor.current, m = menu.current;
    if (!a || !m) return;
    // Embedded workspace tools stay light in dark mode.
    m.dataset.theme = a.closest(".dark") && !a.closest(".ws-root, .ws-overlay") ? "dark" : "light";
    const place = () => {
      const r = a.getBoundingClientRect();
      const vw = document.documentElement.clientWidth, vh = window.innerHeight;
      if (!r.width || r.bottom < 0 || r.top > vh) { closeRef.current(false); return; }
      const below = vh - r.bottom - GAP - EDGE, above = r.top - GAP - EDGE;
      m.style.minWidth = `${Math.min(Math.max(r.width, 160), vw - EDGE * 2)}px`;
      m.style.maxWidth = `${Math.min(Math.max(r.width, 420), vw - EDGE * 2)}px`;
      m.style.maxHeight = `${MAX_HEIGHT}px`;
      const up = below < Math.min(m.offsetHeight, 220) && above > below;
      m.style.maxHeight = `${Math.max(120, Math.min(MAX_HEIGHT, up ? above : below))}px`;
      const flip = r.left + m.offsetWidth > vw - EDGE && r.right - m.offsetWidth >= EDGE;
      const left = flip ? r.right - m.offsetWidth : r.left;
      m.style.left = `${Math.max(EDGE, Math.min(left, vw - m.offsetWidth - EDGE))}px`;
      m.style.top = up ? "auto" : `${r.bottom + GAP}px`;
      m.style.bottom = up ? `${vh - r.top + GAP}px` : "auto";
      m.dataset.side = up ? "top" : "bottom";
    };
    place();
    const onScroll = (e: Event) => { if (!m.contains(e.target as Node)) place(); };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!m.contains(t) && !a.contains(t)) closeRef.current(false);
    };
    // Captured on window so Escape closes only the menu and leaves any dialog behind it open.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      closeRef.current(true);
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [anchor]);
  return menu;
}

function Menu({ id, anchor, items, active, selected, label, onActive, onPick, onClose, header }: {
  id: string; anchor: RefObject<HTMLElement | null>; onClose: (escaped: boolean) => void; items: Item[]; active: number; selected: string; label?: string;
  onActive: (i: number) => void; onPick: (item: Item) => void; header?: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const pointer = useRef(false);
  const menuRef = useFloating(anchor, onClose);
  useLayoutEffect(() => {
    const box = list.current;
    const el = box?.children[active] as HTMLElement | undefined;
    if (pointer.current) { pointer.current = false; return; }
    if (!box || !el) return;
    if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop - 6;
    else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight + 6;
  }, [active, items.length]);

  // React events bubble through portals, so keep them away from rows and dialogs around the anchor.
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return createPortal(
    <div ref={menuRef} className="dd-menu" onClick={stop} onPointerDown={stop} onMouseDown={(e) => {
      e.stopPropagation();
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    }}>
      {header}
      <div ref={list} id={id} role="listbox" aria-label={label} className="dd-list">
        {items.map((item, i) => (
          <div key={`${i}:${item.value}`} id={`${id}-${i}`} role="option" aria-selected={item.value === selected} aria-disabled={item.disabled || undefined}
            data-active={i === active || undefined} className="dd-item"
            onMouseMove={() => { if (i !== active && !item.disabled) { pointer.current = true; onActive(i); } }}
            onClick={() => { if (!item.disabled) onPick(item); }}>
            <span className="dd-item-text">
              {item.label}
              {item.hint ? <span className="dd-hint">{item.hint}</span> : null}
            </span>
            {item.value === selected ? <Check className="dd-check" aria-hidden /> : null}
          </div>
        ))}
        {!items.length ? <div className="dd-empty">No matches</div> : null}
      </div>
    </div>,
    document.body,
  );
}

/** Drop-in replacement for a native <select>. A hidden select keeps form validation and change events. */
export function Dropdown({ id, className = "", children, value, defaultValue, disabled, onChange, "aria-label": ariaLabel, ...rest }: ComponentProps<"select">) {
  const auto = useId();
  const listId = `${auto}-list`;
  const items = itemsOf(children);
  const [inner, setInner] = useState(defaultValue === undefined ? undefined : String(defaultValue));
  const current = value === undefined ? inner : String(value);
  // Like a native select, an unknown value shows the first option.
  const chosen = items.find((x) => x.value === current) ?? items.find((x) => !x.disabled);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [query, setQuery] = useState("");
  const [name, setName] = useState<string>();
  const [invalid, setInvalid] = useState("");
  const wrap = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const native = useRef<HTMLSelectElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const searchable = items.length > SEARCH_AFTER;
  const q = norm(query.trim());
  const shown = q ? items.filter((x) => norm(x.label).includes(q)) : items;
  const full = /(^|\s)w-full(\s|$)/.test(className) || (className.includes("ws-input") && !className.includes("w-auto"));
  const longest = full ? "" : items.reduce((a, x) => (x.label.length > a.length ? x.label : a), "");

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) trigger.current?.focus({ preventScroll: true });
  };
  const show = () => {
    if (trigger.current?.matches(":disabled") || !items.length) return;
    setQuery("");
    setName(ariaLabel ?? labelOf(trigger.current));
    setActive(chosen ? items.indexOf(chosen) : move(items, -1, 1));
    trigger.current?.focus({ preventScroll: true });
    setOpen(true);
  };
  const pick = (item: Item) => {
    close(true);
    setInvalid("");
    const el = native.current;
    if (!el || el.value === item.value) return;
    el.value = item.value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };

  useEffect(() => { if (open) search.current?.focus({ preventScroll: true }); }, [open]);

  const filter = (text: string) => {
    const next = norm(text.trim());
    setQuery(text);
    setActive(move(next ? items.filter((x) => norm(x.label).includes(next)) : items, -1, 1));
  };

  const typeAhead = (key: string, now: number) => {
    const t = typed.current;
    t.text = now - t.at > 700 ? key : t.text + key;
    t.at = now;
    const i = items.findIndex((x) => !x.disabled && norm(x.label).startsWith(norm(t.text)));
    if (i >= 0) setActive(i);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    const printable = e.key.length === 1 && e.key !== " " && !e.metaKey && !e.ctrlKey && !e.altKey;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); show(); }
      else if (printable) {
        e.preventDefault();
        show();
        if (searchable) filter(e.key);
        else typeAhead(e.key, e.timeStamp);
      }
      return;
    }
    const inSearch = e.target === search.current;
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setActive(move(shown, active, 1)); break;
      case "ArrowUp": e.preventDefault(); setActive(move(shown, active, -1)); break;
      case "Home": if (!inSearch) { e.preventDefault(); setActive(move(shown, -1, 1)); } break;
      case "End": if (!inSearch) { e.preventDefault(); setActive(move(shown, shown.length, -1)); } break;
      case "Tab": if (inSearch) e.preventDefault(); close(inSearch); break;
      case "Enter":
      case " ":
        if (e.key === " " && inSearch) break;
        e.preventDefault();
        if (shown[active] && !shown[active].disabled) pick(shown[active]);
        break;
      default: if (printable && !inSearch) typeAhead(e.key, e.timeStamp);
    }
  };

  const activeId = open && shown[active] ? `${listId}-${active}` : undefined;
  return (
    <span ref={wrap} className={full ? "dd dd-full" : "dd"}>
      <button ref={trigger} id={id} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? listId : undefined} aria-activedescendant={searchable ? undefined : activeId}
        aria-label={ariaLabel} aria-required={rest.required || undefined} aria-invalid={invalid && !chosen?.value ? true : undefined} disabled={disabled}
        className={`dd-trigger ${className}`} data-open={open || undefined}
        onClick={() => (open ? close(true) : show())} onKeyDown={onKeyDown}
        onKeyUp={(e) => { if (e.key === " ") e.preventDefault(); }}
        onBlur={(e) => { if (open && !(e.relatedTarget as Element | null)?.closest(".dd-menu")) setOpen(false); }}>
        <span className="dd-value" data-sizer={longest || undefined}><span>{chosen?.label || "\u00a0"}</span></span>
        <ChevronDown className="dd-chevron" aria-hidden />
      </button>
      <select ref={native} {...rest} value={value} defaultValue={defaultValue} disabled={disabled} tabIndex={-1} aria-hidden className="dd-native"
        onChange={(e) => { if (value === undefined) setInner(e.target.value); onChange?.(e); }}
        onFocus={() => trigger.current?.focus({ preventScroll: true })}
        onInvalid={(e) => {
          // The browser cannot anchor its own message to a hidden control.
          e.preventDefault();
          const el = e.currentTarget;
          setInvalid(el.validationMessage);
          if (el.form?.querySelector(":invalid:not(fieldset)") === el) {
            // Runs after the browser has moved focus to a later invalid field.
            setTimeout(() => {
              trigger.current?.scrollIntoView({ block: "center" });
              trigger.current?.focus({ preventScroll: true });
            });
          }
        }}>
        {children}
      </select>
      {invalid && !chosen?.value ? <span role="alert" className="dd-error">{invalid}</span> : null}
      {open ? (
        <Menu id={listId} anchor={wrap} onClose={close} items={shown} active={active} selected={chosen?.value ?? ""} label={name} onActive={setActive} onPick={pick}
          header={searchable ? (
            <div className="dd-search">
              <Search aria-hidden />
              <input ref={search} value={query} placeholder="Search…" aria-label="Search options" role="combobox" aria-expanded aria-controls={listId}
                aria-activedescendant={activeId} autoComplete="off" onKeyDown={onKeyDown}
                onChange={(e) => filter(e.target.value)} />
            </div>
          ) : null} />
      ) : null}
    </span>
  );
}

function suggestions(listId: string): Item[] {
  const list = document.getElementById(listId);
  if (!(list instanceof HTMLDataListElement)) return [];
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const o of Array.from(list.options)) {
    if (!o.value || seen.has(o.value)) continue;
    seen.add(o.value);
    const hint = (o.textContent ?? "").replace(/\s+/g, " ").trim();
    out.push({ value: o.value, label: o.value, hint: hint && hint !== o.value ? hint : undefined });
  }
  return out;
}

/** Text input with styled suggestions. `list` names a <datalist> that holds the options. */
export function ComboInput({ list = "", className = "", onChange, ...rest }: ComponentProps<"input">) {
  const listId = `${useId()}-list`;
  const [all, setAll] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [name, setName] = useState<string>();
  const [active, setActive] = useState(-1);
  const wrap = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const current = String(rest.value ?? "");
  const q = filtering ? norm(current.trim()) : "";
  const shown = q ? all.filter((x) => norm(`${x.label} ${x.hint ?? ""}`).includes(q)) : all;
  const visible = open && shown.length > 0;
  const close = () => setOpen(false);
  const show = (filter: boolean) => {
    if (input.current?.matches(":disabled")) return;
    setAll(suggestions(list));
    setName(labelOf(input.current));
    setFiltering(filter);
    setActive(-1);
    setOpen(true);
  };
  const pick = (item: Item) => {
    const el = input.current;
    close();
    if (!el) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, item.value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    close();
  };

  return (
    <span ref={wrap} className="dd dd-full">
      <input {...rest} ref={input} className={`dd-combo ${className}`} autoComplete="off" role="combobox" aria-autocomplete="list"
        aria-expanded={visible} aria-controls={visible ? listId : undefined} aria-activedescendant={visible && shown[active] ? `${listId}-${active}` : undefined}
        onChange={(e) => { onChange?.(e); show(true); }}
        onClick={() => { if (!open) show(false); }}
        onBlur={close}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!visible) show(false);
            else setActive(move(shown, active < 0 && e.key === "ArrowUp" ? shown.length : active, e.key === "ArrowDown" ? 1 : -1));
          } else if (e.key === "Enter" && visible && shown[active]) {
            e.preventDefault();
            pick(shown[active]);
          } else if (e.key === "Enter" || e.key === "Tab") close();
        }} />
      <button type="button" tabIndex={-1} aria-label="Show suggestions" className="dd-toggle" disabled={rest.disabled} data-open={visible || undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => { if (visible) close(); else { input.current?.focus(); show(false); } }}>
        <ChevronDown className="dd-chevron" aria-hidden />
      </button>
      {visible ? <Menu id={listId} anchor={wrap} onClose={close} items={shown} active={active} selected={current} label={name} onActive={setActive} onPick={pick} /> : null}
    </span>
  );
}
