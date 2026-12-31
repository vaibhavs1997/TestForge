# Current design language

The frontend uses Tailwind CSS with semantic CSS variables in `frontend/src/styles/index.css` and aliases in `frontend/tailwind.config.js`. The workspace uses solid slate surfaces, teal actions and subtle borders in both themes.

## Tokens and typography

- Primary accent is #08776F in light mode and #5DD6C8 in dark mode. Use on-primary text on filled actions.
- Bundled Inter at 14px for body and controls, 13px supporting text, 12px timestamps. Semibold titles are 24/18/16px. Use JetBrains Mono at 13px for code.
- Tailwind spacing aliases are `xs` 4px, `sm` 8px, `md` 16px, `lg` 24px, `xl` 32px, `xxl` 48px. Radius aliases are 4/8px and full.
- Sidebar 220px or 64px collapsed, header 56px, page insets 24–32px, card insets 20–24px, standard controls 40px, table rows 48px. Reserve shadows for floating elements.

## Components and states

Use the shared components in `frontend/src/components/ui`: `Button`, `Card`, `Alert`, `Badge`, `EmptyState`, `Spinner`, `Skeleton`, `SelectField`, and `IconButton`. `Button` variants include default, destructive, outline, secondary, ghost, and link; it supports loading and visible-label accessibility. Cards use `theme-glass-card`, rounded-lg, semantic border/surface/text classes. Alerts communicate info/success/warning/error and use `role="alert"`.

Forms use labeled controls, rounded borders, semantic surfaces, inline validation, and password fields where credentials are entered. Tables use shared table components, toolbars, pagination, and virtualization for large data. Dialogs/drawers use the app modal backdrop and focus/ARIA conventions present in existing modules. Loading uses spinners/skeletons; empty and error states use shared components and retry actions.

The shell in `frontend/src/layouts` groups existing project routes under Overview, APIs, Tests, Runs, Reports and Resources. Keep navigation and search destinations in `navigation.ts`. Use `PageHeader` for titles, primary actions and tools, `ActionMenu` for secondary actions and `RightDrawer` for modal settings and mobile navigation. Ctrl/Command + K searches projects and pages. Theme selection and sign out live in User preferences. The landing page has a more decorative variant with teal gradients, floating/shimmer animations, and glass panels. Dark mode is class-based and managed by the theme store. Layouts are mobile-first with responsive Tailwind breakpoints; inspect neighboring pages before adding a new responsive pattern.

Use `lucide-react` icons, `aria-hidden` for decorative icons, semantic HTML, labels, keyboard focus rings, and reduced-motion media-query behavior. Prefer `cn` and existing semantic tokens over raw colors.

## Projects and onboarding

Projects defaults to a searchable list with optional grid view and user-scoped favorites stored in the browser. Keep project lifecycle changes in the action menu and confirmation dialogs. Overview highlights the next setup step until the first run. After that, show recent results and one priority action, with the checklist available under Project setup. Match reports to execution IDs.

## API workspace

Use the collapsible explorer to filter collections and session requests. Keep the selected environment, method, URL, Save and Send in view. Request controls group scripts, tests and runtime settings under More. Keep the test data toggle accessible when editor details are hidden. Inspect responses separately and offer secondary actions in the response menu. Bulk API deletion must retain its confirmation.

## Avoid

- New raw color, spacing, radius, or shadow systems that bypass CSS variables/Tailwind aliases.
- Heavy opaque panels, unrelated gradients, or a separate visual language inside the authenticated app.
- Icon-only controls without an accessible name, missing form labels, or removed focus-visible states.
- New global state for server data that belongs in TanStack Query, or duplicated UI primitives.
- Assuming light and dark modes are identical: existing glass, modal, select, and button styling has explicit mode-specific rules.

The repository is not perfectly uniform: some feature pages use compact one-off Tailwind classes and the landing page intentionally differs from the application shell. Follow the nearest established component and the dominant semantic-token/glass pattern rather than claiming every screen is governed by a complete component system.
