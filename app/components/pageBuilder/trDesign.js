// The storefront design helpers (extensions/product-review/assets/tr-design.js):
// screen-size styles, hover styles and scoped CSS. Loaded from the same file
// so the builder and the store follow the same rules.
import src from "../../../extensions/product-review/assets/tr-design.js?raw";

const holder = {};
new Function("window", src)(holder); // eslint-disable-line no-new-func

export const TrDesign = holder.TrDesign;
