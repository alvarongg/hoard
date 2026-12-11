import {
  Compass,
  Heart,
  LayoutDashboard,
  Library,
  Settings,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/** A leaf link of the navigation tree. */
export interface NavItem {
  /** Stable id (also used for test selectors). */
  id: string;
  /** i18n key of the label. */
  labelKey: string;
  to: string;
  /** Returns true when `pathname` belongs to this item. */
  isActive: (pathname: string) => boolean;
  /** Only shown to administrators. */
  adminOnly?: boolean;
}

/** A top-level group. Groups without children behave as a direct link (`to`). */
export interface NavGroup {
  id: string;
  labelKey: string;
  icon: LucideIcon;
  /** Direct link target for groups with no children. */
  to?: string;
  children: readonly NavItem[];
}

const exact = (to: string) => (p: string) => p === to;
const prefix = (to: string) => (p: string) => p === to || p.startsWith(`${to}/`);

/** Routes that live under Settings > Data (import, export, backups...). */
const DATA_PATHS = ["/settings/data", "/import", "/export", "/price-import", "/settings/backups", "/settings/catalog-import"];
const isData = (p: string): boolean => DATA_PATHS.some((d) => prefix(d)(p));
const isUsers = prefix("/settings/users");
const isSettings = (p: string): boolean => prefix("/settings")(p) && !isData(p) && !isUsers(p);

/** Single source of truth for the sidebar and the phone "More" sheet. */
export const NAV_TREE: readonly NavGroup[] = [
  {
    id: "overview",
    labelKey: "navigation.groups.overview",
    icon: LayoutDashboard,
    children: [
      { id: "home", labelKey: "navigation.home", to: "/", isActive: exact("/") },
      { id: "stats", labelKey: "navigation.stats", to: "/stats", isActive: prefix("/stats") },
    ],
  },
  {
    id: "wishlist",
    labelKey: "navigation.wishlist",
    icon: Heart,
    to: "/wishlist",
    children: [{ id: "wishlist", labelKey: "navigation.wishlist", to: "/wishlist", isActive: prefix("/wishlist") }],
  },
  {
    id: "collection",
    labelKey: "navigation.groups.collection",
    icon: Library,
    children: [
      { id: "collections", labelKey: "navigation.collections", to: "/collections", isActive: prefix("/collections") },
      { id: "myItems", labelKey: "navigation.myItems", to: "/my-items", isActive: prefix("/my-items") },
      { id: "locations", labelKey: "navigation.locations", to: "/locations", isActive: prefix("/locations") },
      { id: "pending", labelKey: "navigation.pending", to: "/pending", isActive: prefix("/pending") },
      { id: "scan", labelKey: "navigation.scan", to: "/scan", isActive: prefix("/scan") },
      { id: "labels", labelKey: "navigation.labels", to: "/labels", isActive: prefix("/labels") },
      { id: "audits", labelKey: "navigation.audits", to: "/audits", isActive: prefix("/audits") },
    ],
  },
  {
    id: "explore",
    labelKey: "navigation.groups.explore",
    icon: Compass,
    children: [
      {
        id: "catalogs",
        labelKey: "navigation.catalogs",
        to: "/catalogs",
        isActive: (p) => prefix("/catalogs")(p) && !prefix("/catalogs/manage")(p),
      },
      { id: "search", labelKey: "navigation.search", to: "/search", isActive: prefix("/search") },
      { id: "suppliers", labelKey: "navigation.suppliers", to: "/suppliers", isActive: prefix("/suppliers") },
    ],
  },
  {
    id: "care",
    labelKey: "navigation.groups.care",
    icon: Wrench,
    children: [
      { id: "maintenance", labelKey: "navigation.maintenance", to: "/maintenance", isActive: prefix("/maintenance") },
      { id: "loans", labelKey: "navigation.loans", to: "/loans", isActive: prefix("/loans") },
      { id: "accessories", labelKey: "navigation.accessories", to: "/accessories", isActive: prefix("/accessories") },
    ],
  },
  {
    id: "system",
    labelKey: "navigation.groups.system",
    icon: Settings,
    children: [
      { id: "settings", labelKey: "navigation.settings", to: "/settings", isActive: isSettings },
      { id: "data", labelKey: "navigation.data", to: "/settings/data", isActive: isData },
      { id: "catalogManagement", labelKey: "navigation.catalogManagement", to: "/catalogs/manage", isActive: prefix("/catalogs/manage") },
      { id: "trash", labelKey: "navigation.trash", to: "/trash", isActive: prefix("/trash") },
      { id: "users", labelKey: "navigation.users", to: "/settings/users", isActive: isUsers, adminOnly: true },
    ],
  },
];

/** Groups with admin-only items filtered out for non-admins. */
export function visibleNavTree(isAdmin: boolean): NavGroup[] {
  return NAV_TREE.map((g) => ({ ...g, children: g.children.filter((c) => isAdmin || !c.adminOnly) }));
}

export const isDirectLink = (group: NavGroup): boolean => group.to !== undefined;

export function groupHasActive(group: NavGroup, pathname: string): boolean {
  return group.children.some((c) => c.isActive(pathname));
}

/** Id of the group that contains the active route, if any. */
export function activeGroupId(tree: readonly NavGroup[], pathname: string): string | undefined {
  return tree.find((g) => groupHasActive(g, pathname))?.id;
}
