/**
 * Static export, served by the API process — not a Node server.
 *
 * `output: "export"` emits plain HTML, CSS and JS into out/, which FastAPI
 * serves from the same origin it serves /api from. That is the whole reason
 * this shape was chosen over running Next as its own service:
 *
 *   - The session cookie is HMAC-signed and same-origin by design. A second
 *     origin would mean CORS and a SameSite relaxation on the one boundary
 *     the project's isolation guarantee rests on.
 *   - One container still runs the whole thing, so `docker compose up -d`
 *     remains the only command anybody has to know.
 *   - There is no server-side rendering to want: the API is Python, every
 *     screen is behind a sign-in, and nothing here is indexable.
 *
 * The cost is that Next's server features — route handlers, middleware,
 * server components that fetch — are unavailable. None of them were going
 * to be used against a Python backend.
 */
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  // The API serves index.html itself at "/", so there is no directory
  // listing to resolve and no trailing-slash redirect to configure.
  trailingSlash: false,
  images: { unoptimized: true },
  // The brand logo and the licensed font are served by FastAPI from
  // Application/frontend/assets, outside this app. Next must not try to
  // bundle or rewrite those URLs.
  reactStrictMode: true,
};

export default nextConfig;
