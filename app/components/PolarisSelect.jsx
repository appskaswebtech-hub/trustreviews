// app/components/PolarisSelect.jsx
// <s-select> for React 18: React doesn't wire events or the `value` property
// of web components, so both are handled through a ref here.
import { useEffect, useRef } from "react";

export default function PolarisSelect({ label, value, options, onChange, hideLabel = false, details }) {
  const ref = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const handle = (e) => onChangeRef.current?.(String(e.currentTarget.value ?? e.target.value ?? ""));
    node.addEventListener("change", handle);
    return () => node.removeEventListener("change", handle);
  }, []);

  useEffect(() => {
    if (ref.current && ref.current.value !== value) ref.current.value = value;
  }, [value]);

  return (
    <s-select
      ref={ref}
      label={label}
      value={value}
      details={details}
      labelAccessibilityVisibility={hideLabel ? "exclusive" : undefined}
    >
      {options.map((o) => (
        <s-option key={o.value || "any"} value={o.value} selected={o.value === value ? "" : undefined}>{o.label}</s-option>
      ))}
    </s-select>
  );
}
