// app/components/LocalDate.jsx
//
// Shows a date in the merchant's own time zone and locale. The server doesn't
// know either, so formatting during server render made the text differ from
// the browser's (React hydration warnings). This renders the text only after
// the page has loaded in the browser; the server sends `fallback` (empty).
import { useEffect, useState } from "react";

export default function LocalDate({ value, locale, options, fallback = "" }) {
  const [text, setText] = useState(fallback);
  const optionsKey = JSON.stringify(options || null);
  useEffect(() => {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return;
    setText(date.toLocaleString(locale, options));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, locale, optionsKey]);
  return text;
}
