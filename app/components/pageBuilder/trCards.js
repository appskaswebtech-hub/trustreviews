// The storefront card designs (extensions/product-review/assets/tr-cards.js),
// loaded from the same file so the builder shows exactly what shoppers see.
import src from "../../../extensions/product-review/assets/tr-cards.js?raw";

const holder = {};
// The asset is a plain script that sets window.TrCards; run it against a
// stand-in object instead of the real window.
new Function("window", src)(holder); // eslint-disable-line no-new-func

export const TrCards = holder.TrCards;
