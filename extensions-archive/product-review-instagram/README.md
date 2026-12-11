# Instagram / social widgets (switched off)

Taken out of the `product-review` theme app extension for the Built for Shopify
review (December 2026): they need an Instagram connection, and the Theme Editor
lists every block in the extension even when the app hides the widget.

To bring them back: move `blocks/*` and `assets/*` back into
`extensions/product-review/`, turn on AppSetting `widgets.instagram_facebook`,
and run `shopify app deploy`. Mind the 30-blocks-per-extension limit
(the showcase-*.liquid blocks use the free slots).
