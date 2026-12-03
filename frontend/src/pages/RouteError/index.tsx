import { isRouteErrorResponse, Link, useLocation, useRouteError } from "react-router";
import { buttonClass } from "../../components/ui/Button/buttonClass";
import { ErrorState } from "../../components/ui/ErrorState";
import { ENV } from "../../config/env.config";
import { ROUTES } from "../../constants/route.constant";

interface RouteErrorPageProps {
  // inside the app shell: keep the sidebar/header and fill only the content area
  inline?: boolean;
}

// Router-level error boundary: catches render errors and failed lazy-chunk loads.
// The root instance covers the whole app; an inline instance sits inside the
// signed-in layout so one broken page doesn't take the navigation down with it.
export default function RouteErrorPage({ inline = false }: RouteErrorPageProps) {
  const error = useRouteError();
  const location = useLocation();

  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : "Something went wrong while loading this page.";

  return (
    <ErrorState
      fullPage={!inline}
      role="alert"
      code="Oops"
      title="Something went wrong"
      text={message}
      actions={
        inline ? (
          <>
            <Link
              to={location.pathname + location.search}
              reloadDocument
              className={buttonClass({ variant: "primary" })}
            >
              Reload page
            </Link>
            <Link to={ROUTES.DASHBOARD} className={buttonClass({ variant: "secondary" })}>
              Go to dashboard
            </Link>
          </>
        ) : (
          <Link to={ROUTES.HOME} reloadDocument className={buttonClass()}>
            Reload app
          </Link>
        )
      }
    >
      {ENV.IS_DEV && error instanceof Error && <pre>{error.stack}</pre>}
    </ErrorState>
  );
}
