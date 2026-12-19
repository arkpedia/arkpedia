# Components

Feature folders own their UI and colocated `.module.css` files. `ui/` contains reusable controls; `layout/` owns the site shell and navigation. Pages compose these components; calculations and data access belong in `lib/`.

Import private layout modules from the components that render them. See the
[Schedule and Stronghold examples](../styles/README.md).

Keep controls independent of the panels that render them. In `events/`,
`RewardTriggers.tsx` owns the context, ticket and pack buttons. `RewardDetails.tsx`
owns the provider, dialog and focus return. Reward cards import their triggers
directly so the dialog can render cards without a circular import.

See the [feature map](../docs/repository-map.md#find-a-feature).
