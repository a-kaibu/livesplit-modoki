import { Outlet } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

export function RootLayout() {
  return (
    <>
      <Outlet />
      <TanStackRouterDevtools position="bottom-right" />
    </>
  );
}

export function NotFoundPage() {
  return <main className="shell">Not found</main>;
}

export function ErrorPage() {
  return <main className="shell">Route error</main>;
}
