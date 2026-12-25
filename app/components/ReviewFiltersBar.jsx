// app/components/ReviewFiltersBar.jsx
// Extra filters for the dashboard review list: rating, source, media, date
// and reply. Polaris web components. Values live in the URL (see app._index).
import PolarisSelect from "./PolarisSelect";
import { FILTER_KEYS, FILTER_OPTIONS, countActiveFilters } from "../utils/reviewFilters";

const LABELS = { rating: "Rating", source: "Source", media: "Media", date: "Date", replied: "Reply" };

export default function ReviewFiltersBar({ filters, total, onChange, onClear }) {
  const active = countActiveFilters(filters);
  return (
    <s-box padding="base">
      <s-stack gap="small">
        <s-grid gridTemplateColumns="repeat(auto-fit, minmax(150px, 1fr))" gap="small">
          {FILTER_KEYS.map((key) => (
            <PolarisSelect
              key={key}
              label={LABELS[key]}
              value={filters[key] || ""}
              options={FILTER_OPTIONS[key]}
              onChange={(value) => onChange(key, value)}
            />
          ))}
        </s-grid>
        {active > 0 && (
          <s-stack direction="inline" alignItems="center" gap="small">
            <s-text color="subdued">{`${total} review${total === 1 ? "" : "s"} match ${active} filter${active === 1 ? "" : "s"}`}</s-text>
            <s-button variant="tertiary" onClick={onClear}>Clear filters</s-button>
          </s-stack>
        )}
      </s-stack>
    </s-box>
  );
}
