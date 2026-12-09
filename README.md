# Kitaab Ghar

A small, static bookshop storefront. Open `index.html` to preview it, or publish the folder with a static hosting provider that supports custom response headers (the `_headers` file is supported by hosts such as Netlify and Cloudflare Pages).

## Included

- Responsive book catalogue, search, category filters, and a browser-local shopping bag.
- Security response headers in `_headers`.
- No API keys, external scripts, database, account system, or payment processor.

## Before taking real orders

The catalogue is sample content and checkout is intentionally disabled. A static website cannot securely protect admin routes, authenticate customers, validate orders, or process payments. Add a trusted server-side store and payment provider before accepting orders; keep credentials in the host's server-side secret settings. Do not put secret keys in these public files.

The security headers only take effect after deployment to a host that supports `_headers`. Check the deployed site's response headers after publishing. A free subdomain may be available from a hosting provider, but a custom domain name usually costs money. No hosting account or domain has been created by this project.
