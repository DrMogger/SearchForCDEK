# Brand logos

This folder contains the approved brand marks used by the brandbook skill:

- `telegram.svg`
- `max_messenger.svg`
- `vk.svg`
- `wildberries.svg`
- `yandex_market.svg`
- `ozon.svg`
- `handmade.svg` (handmade badge mark)

Before using any Telegram, MAX, VK, marketplace, or other brand logo, read this file and use the matching asset from this folder. Do not redraw, approximate, or replace these marks with a generic icon or text.

## React and Next.js

The SVGs use CSS custom properties for their fills. Render them inline so those properties inherit from the wrapper. Do not use `<img>`, CSS `background-image`, or `next/image` when the logo needs themed fills: CSS variables declared on the page do not reach into an external SVG document.

The simplest option is to copy the needed SVG into the app's source tree and make a small React component that returns its SVG markup. Example for `telegram.svg`:

```tsx
import type { SVGProps } from 'react';

type LogoProps = SVGProps<SVGSVGElement>;

export function TelegramLogo(props: LogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1000 1000"
      role="img"
      aria-label="Telegram"
      {...props}
    >
      <circle cx="500" cy="500" r="500" fill="var(--logo-base)" />
      <path fill="var(--logo-fg)" d="M226.3,494.7c145.8-63.5,243-105.4,291.6-125.6c138.9-57.8,167.7-67.8,186.5-68.1c4.1-0.1,13.4,1,19.4,5.8c5.1,4.1,6.5,9.6,7.1,13.5s1.5,12.8,0.8,19.7c-7.5,79.1-40.1,270.9-56.6,359.5c-7,37.5-20.8,50-34.2,51.3c-29,2.7-51.1-19.2-79.2-37.6c-44-28.8-68.9-46.8-111.6-75c-49.4-32.5-17.4-50.4,10.8-79.6c7.4-7.6,135.3-124,137.8-134.6c0.3-1.3,0.6-6.2-2.3-8.8s-7.2-1.7-10.4-1c-4.4,1-74.7,47.5-210.9,139.4c-20,13.7-38,20.4-54.2,20c-17.9-0.4-52.2-10.1-77.7-18.4c-31.3-10.2-56.2-15.6-54-32.8C190.3,513.3,202.7,504.1,226.3,494.7z" />
    </svg>
  );
}
```

Copy the exact paths and shapes from the corresponding SVG in this folder; the example above is shown in full for Telegram. For other logos, preserve the source `viewBox`, geometry, and fills, changing only the React wrapper as needed. For `ozon.svg`, keep all its source SVG elements and definitions.

Use the component in either a Server Component or a Client Component; it needs no browser-only APIs:

```tsx
<div className="brand-logo brand-logo--telegram">
  <TelegramLogo className="brand-logo__image" />
</div>
```

```css
.brand-logo {
  --logo-base: #7a5a00;
  --logo-mid: #c89b00;
  --logo-fg: #ffe7a3;
  width: 64px;
  height: 64px;
}

.brand-logo__image {
  display: block;
  width: 100%;
  height: 100%;
}
```

Logos with two tones use `--logo-base` and `--logo-fg`; the multi-tone Ozon mark also uses `--logo-mid`. Set the variables on a wrapper or directly on the SVG with inline styles. Use `currentColor` only where the source asset already specifies it.

If the project already has an SVG-to-React loader configured, it is also fine to import SVGs as React components. Check the existing Next.js configuration first; do not add a loader or dependency solely for these logos when inline component markup is straightforward.

## Using an SVG from `public`

You may copy an asset unchanged to `public/logos/` and render it with `next/image` or `<img>` when its original fills are acceptable and no CSS-variable theming is needed:

```tsx
import Image from 'next/image';

<Image src="/logos/telegram.svg" alt="Telegram" width={64} height={64} />
```

External SVGs cannot inherit `--logo-base`, `--logo-mid`, or `--logo-fg` from page CSS. For themed fills use inline React SVG markup instead.

## Asset handling

- Preserve each logo's original path data, proportions, and `viewBox`.
- Keep the logos in this folder as the source of truth; copy them into an app only when needed.
- Do not recolor official marks arbitrarily. Follow the source fills and any explicit product requirements.
- Use a meaningful accessible name when the logo conveys information; use `aria-hidden="true"` when an adjacent label already names the brand.
- Avoid injecting SVG strings with `dangerouslySetInnerHTML`; React components with inline SVG markup are safer and work during Next.js server rendering.
