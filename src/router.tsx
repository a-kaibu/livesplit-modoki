import { createRootRouteWithContext, createRoute, createRouter } from "@tanstack/react-router";
import { ErrorPage, NotFoundPage, RootLayout } from "./components/RouteChrome";
import { TimerPage } from "./pages/TimerPage";

type RouterContext = Record<string, never>;

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
  errorComponent: ErrorPage,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: TimerPage,
});

const routeTree = rootRoute.addChildren([indexRoute]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultPreloadStaleTime: 30_000,
  scrollRestoration: true,
  context: {},
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
