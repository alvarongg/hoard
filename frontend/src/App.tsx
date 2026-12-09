import { Suspense } from "react";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createIdbPersister } from "./offline/queryPersister";
import { setInvalidator } from "./offline/sync";
import {
  applyOptimisticUpdate,
  findUpdatedAt,
  normalizeKey,
  type QueuedDetail,
} from "./offline/optimistic";
import { OPERATION_QUEUED_EVENT, setUpdatedAtResolver } from "./offline/offlineMutation";
import {
  createBrowserRouter,
  RouterProvider,
  type RouteObject,
} from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { HomePage } from "./pages/HomePage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { RouteErrorPage } from "./pages/RouteErrorPage";
import { CollectionsPage } from "./pages/CollectionsPage";
import { CollectionItemPage } from "./pages/CollectionItemPage";
import { CollectionDetailPage } from "./pages/CollectionDetailPage";
import { CollectionGapsPage } from "./pages/CollectionGapsPage";
import { CollectionShelfPage } from "./pages/CollectionShelfPage";
import { CatalogsPage } from "./pages/CatalogsPage";
import { CatalogDetailPage } from "./pages/CatalogDetailPage";
import { CatalogItemDetailPage } from "./pages/CatalogItemDetailPage";
import { PendingPage } from "./pages/PendingPage";
import { CatalogManagementPage } from "./pages/CatalogManagementPage";
import { SuppliersPage } from "./pages/SuppliersPage";
import { WishlistPage } from "./pages/WishlistPage";
import { WishlistDetailPage } from "./pages/WishlistDetailPage";
import { SearchPage } from "./pages/SearchPage";
import { MyItemsSearchPage } from "./pages/MyItemsSearchPage";
import { DashboardWidgetPage } from "./pages/DashboardWidgetPage";
import { StatsPage } from "./pages/StatsPage";
import { AccessoriesPage } from "./pages/AccessoriesPage";
import { ExportPage } from "./pages/ExportPage";
import { ImportPage } from "./pages/ImportPage";
import { PriceImportPage } from "./pages/PriceImportPage";
import { BackupsPage } from "./pages/BackupsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TrashPage } from "./pages/TrashPage";
import { CatalogImportPage } from "./pages/CatalogImportPage";
import { LocationsPage } from "./pages/LocationsPage";
import { LabelsPage } from "./pages/LabelsPage";
import { LandingPage } from "./pages/LandingPage";
import { AuditsPage } from "./pages/AuditsPage";
import { AuditPage } from "./pages/AuditPage";
import { LoginPage } from "./pages/LoginPage";
import { LoansPage } from "./pages/LoansPage";
import { MaintenancePage } from "./pages/MaintenancePage";
import { ScanPage } from "./pages/ScanPage";
import { RequireAuth } from "./components/auth/RequireAuth";
import { AuthProvider } from "./hooks/useAuth";
import { FxProvider } from "./hooks/useFx";
import { HeroUIProvider } from "@heroui/react";
import { MotionProvider } from "./components/motion";

const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      // Must be >= the persister maxAge so cached pages survive offline.
      gcTime: CACHE_MAX_AGE_MS,
      retry: 1,
    },
    mutations: {
      // Do not pause mutations while offline: fetchApi queues them instead.
      networkMode: "always",
    },
  },
});

export const appRoutes: RouteObject[] = [
  { path: "/login", element: <LoginPage />, errorElement: <RouteErrorPage /> },
  {
    element: <RequireAuth />,
    errorElement: <RouteErrorPage />,
    children: [
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "collections", element: <CollectionsPage /> },
      { path: "collections/:id", element: <CollectionDetailPage /> },
      { path: "collections/:id/gaps", element: <CollectionGapsPage /> },
      { path: "collections/:id/shelf", element: <CollectionShelfPage /> },
      {
        path: "collections/:collectionId/items/:itemId",
        element: <CollectionItemPage />,
      },
      { path: "catalogs", element: <CatalogsPage /> },
      { path: "catalogs/manage", element: <CatalogManagementPage /> },
      { path: "catalogs/:id", element: <CatalogDetailPage /> },
      {
        path: "catalogs/:catalogId/items/:itemId",
        element: <CatalogItemDetailPage />,
      },
      { path: "suppliers", element: <SuppliersPage /> },
      { path: "wishlist", element: <WishlistPage /> },
      { path: "wishlist/:id", element: <WishlistDetailPage /> },
      { path: "search", element: <SearchPage /> },
      { path: "my-items", element: <MyItemsSearchPage /> },
      { path: "dashboard/:widget", element: <DashboardWidgetPage /> },
      { path: "stats", element: <StatsPage /> },
      { path: "pending", element: <PendingPage /> },
      { path: "loans", element: <LoansPage /> },
      { path: "maintenance", element: <MaintenancePage /> },
      { path: "accessories", element: <AccessoriesPage /> },
      { path: "export", element: <ExportPage /> },
      { path: "import", element: <ImportPage /> },
      { path: "trash", element: <TrashPage /> },
      { path: "price-import", element: <PriceImportPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "settings/catalog-import", element: <CatalogImportPage /> },
      { path: "settings/backups", element: <BackupsPage /> },
      { path: "settings/:tab", element: <SettingsPage /> },
      { path: "locations", element: <LocationsPage /> },
      { path: "locations/:locationId", element: <LocationsPage /> },
      { path: "labels", element: <LabelsPage /> },
      { path: "audits", element: <AuditsPage /> },
      { path: "audits/:auditId", element: <AuditPage /> },
      { path: "l/:id", element: <LandingPage kind="location" /> },
      { path: "i/:id", element: <LandingPage kind="item" /> },
      { path: "scan", element: <ScanPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
    ],
  },
];

// Opt in to the React Router v7 behaviours now (silences the upgrade warnings).
const router = createBrowserRouter(appRoutes, { future: { v7_relativeSplatPath: true } });

const persister = createIdbPersister();

const normalize = normalizeKey;

// Edits queued offline remember the version they were based on (conflict detection).
setUpdatedAtResolver((entityType, entityId) =>
  findUpdatedAt(queryClient, entityType, entityId),
);

// On sign-out / expired session drop every cached page: it belongs to the previous user.
function clearUserData() {
  queryClient.clear();
  void persister.removeClient();
}
window.addEventListener("hoard:unauthorized", clearUserData);
window.addEventListener("hoard:signed-out", clearUserData);

// Reflect offline mutations in the cache right away.
window.addEventListener(OPERATION_QUEUED_EVENT, (event) => {
  applyOptimisticUpdate(queryClient, (event as CustomEvent<QueuedDetail>).detail);
});

// After the queue applies or conflicts an operation, refresh the queries of
// the affected entity type (endpoint segment vs. query key, loosely matched).
setInvalidator((entityType) => {
  const target = normalize(entityType);
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const head = normalize(query.queryKey[0]);
      return head.includes(target) || target.includes(head);
    },
  });
});

export function App() {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister, maxAge: CACHE_MAX_AGE_MS }}
    >
      <MotionProvider>
      <HeroUIProvider>
        <AuthProvider>
          <FxProvider>
            <Suspense fallback={<div role="status">Loading...</div>}>
              <RouterProvider router={router} future={{ v7_startTransition: true }} />
            </Suspense>
          </FxProvider>
        </AuthProvider>
      </HeroUIProvider>
      </MotionProvider>
    </PersistQueryClientProvider>
  );
}
