import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("healthz", "routes/healthz.ts"),
  route("media/*", "routes/media.ts"),
  route("s/:shop", "routes/shop/shop.tsx"),
  route("s/:shop/find", "routes/shop/find.ts"),
  route("s/:shop/p/:product", "routes/shop/product.tsx"),
  route("s/:shop/:code", "routes/shop/code.tsx"),
  route("*", "routes/missing.ts"),
] satisfies RouteConfig;
