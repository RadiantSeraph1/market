import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("healthz", "routes/healthz.ts"),
  route("media/*", "routes/media.ts"),
  route("dev/inbox", "routes/dev/inbox.tsx"),
  route("sell/sign-in", "routes/sell/sign-in.tsx"),
  route("sell/sign-out", "routes/sell/sign-out.ts"),
  route("sell/setup", "routes/sell/setup.tsx"),
  layout("routes/sell/frame.tsx", [
    route("sell", "routes/sell/home.tsx"),
    route("sell/products", "routes/sell/products.tsx"),
    route("sell/products/new", "routes/sell/product.tsx", { id: "new-product" }),
    route("sell/products/:id", "routes/sell/product.tsx"),
    route("sell/products/:id/stock", "routes/sell/stock.tsx"),
    route("sell/shop", "routes/sell/shop.tsx"),
    route("sell/delivery", "routes/sell/delivery.tsx"),
    route("sell/policies", "routes/sell/policies.tsx"),
  ]),
  route("s/:shop", "routes/shop/shop.tsx"),
  route("s/:shop/find", "routes/shop/find.ts"),
  route("s/:shop/p/:product", "routes/shop/product.tsx"),
  route("s/:shop/:code", "routes/shop/code.tsx"),
  route("*", "routes/missing.ts"),
] satisfies RouteConfig;
