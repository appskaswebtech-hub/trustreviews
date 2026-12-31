// app/components/PolarisFields.jsx
// Polaris web components for React 18. React 18 neither listens to the
// components' own events (change, input, remove) nor sets properties such as
// `checked` (it would write checked="false", which still reads as on), so
// both go through a ref here. Same idea as PolarisSelect.
import { useEffect, useRef } from "react";

// Listens to DOM events on ref.current; handlers can change between renders.
function useEvents(ref, handlers) {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const bound = Object.keys(latest.current).map((name) => {
      const fn = (e) => latest.current[name]?.(e);
      node.addEventListener(name, fn);
      return [name, fn];
    });
    return () => bound.forEach(([name, fn]) => node.removeEventListener(name, fn));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

// Keeps a DOM property in step with React state.
function useProp(ref, name, value) {
  useEffect(() => {
    if (ref.current && ref.current[name] !== value) ref.current[name] = value;
  }, [ref, name, value]);
}

const flag = (v) => (v ? "" : undefined);
const valueOf = (e) => String(e.currentTarget?.value ?? e.target?.value ?? "");

export function PCheckbox({ label, details, accessibilityLabel, checked = false, indeterminate = false, disabled, onChange }) {
  const ref = useRef(null);
  useEvents(ref, { change: (e) => onChange?.(Boolean(e.currentTarget.checked)) });
  useProp(ref, "checked", Boolean(checked));
  useProp(ref, "indeterminate", Boolean(indeterminate));
  return (
    <s-checkbox
      ref={ref}
      label={label}
      details={details}
      accessibilityLabel={accessibilityLabel}
      checked={flag(checked)}
      indeterminate={flag(indeterminate)}
      disabled={flag(disabled)}
    />
  );
}

export function PSwitch({ label, details, checked = false, disabled, onChange, hideLabel }) {
  const ref = useRef(null);
  useEvents(ref, { change: (e) => onChange?.(Boolean(e.currentTarget.checked)) });
  useProp(ref, "checked", Boolean(checked));
  return (
    <s-switch ref={ref} label={label} details={details} checked={flag(checked)} disabled={flag(disabled)}
      labelAccessibilityVisibility={hideLabel ? "exclusive" : undefined} />
  );
}

export function PSearchField({ label, placeholder, value = "", onInput, onEnter }) {
  const ref = useRef(null);
  useEvents(ref, {
    input: (e) => onInput?.(valueOf(e)),
    keydown: (e) => { if (e.key === "Enter") onEnter?.(valueOf(e)); },
  });
  useProp(ref, "value", value);
  return (
    <s-search-field
      ref={ref}
      label={label}
      labelAccessibilityVisibility="exclusive"
      placeholder={placeholder}
      value={value}
    />
  );
}

export function PTextField({ as: Tag = "s-text-field", label, details, hideLabel, placeholder, prefix, autocomplete, readOnly, value = "", onInput, onEnter, onBlur, focusOnMount, ...rest }) {
  const ref = useRef(null);
  useEvents(ref, {
    input: (e) => onInput?.(valueOf(e)),
    keydown: (e) => { if (e.key === "Enter") { e.preventDefault(); onEnter?.(valueOf(e)); } },
    blur: (e) => onBlur?.(valueOf(e)),
  });
  useProp(ref, "value", value);
  useEffect(() => { if (focusOnMount) ref.current?.focus?.(); }, [focusOnMount]);
  return (
    <Tag
      ref={ref}
      label={label}
      labelAccessibilityVisibility={hideLabel ? "exclusive" : undefined}
      details={details}
      placeholder={placeholder}
      prefix={prefix}
      autocomplete={autocomplete}
      readOnly={flag(readOnly)}
      value={value}
      {...rest}
    />
  );
}

export function PTextArea({ label, details, placeholder, value = "", rows = 3, onInput }) {
  const ref = useRef(null);
  useEvents(ref, { input: (e) => onInput?.(valueOf(e)) });
  useProp(ref, "value", value);
  return <s-text-area ref={ref} label={label} details={details} placeholder={placeholder} value={value} rows={rows} />;
}

// <s-clickable-chip removable>: "remove" fires when its x is pressed.
// `removable` must be set as a property (React 18 only writes the attribute,
// and the chip then draws no x). The chip hides itself after "remove";
// "afterhide" is a fallback, and `fired` keeps it to one call per press.
export function PChip({ children, accessibilityLabel, removable, onRemove, onClick }) {
  const ref = useRef(null);
  const fired = useRef(false);
  const handle = () => {
    if (fired.current) return;
    fired.current = true;
    setTimeout(() => { fired.current = false; }, 500);
    onRemove?.();
  };
  useEvents(ref, { remove: handle, afterhide: handle });
  useProp(ref, "removable", Boolean(removable));
  return (
    <s-clickable-chip ref={ref} accessibilityLabel={accessibilityLabel} removable={flag(removable)} onClick={onClick}>
      {children}
    </s-clickable-chip>
  );
}
