import {
  Activity, BarChart3, Building2, ClipboardList, CloudSun, Droplets, FileText, Gauge, LayoutDashboard,
  Satellite, ScrollText, ShieldAlert, Sprout, Users, UserCog, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Permission key from /auth/me. UX filtering only; the API enforces. Omitted = any authorised user. */
  permission?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

// Only list pages that exist. Add an entry here when a new portal page is built.
export const navGroups: NavGroup[] = [
  {
    label: "Command",
    items: [
      { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
      { label: "Escalations", href: "/escalations", icon: ShieldAlert, permission: "escalations:read" },
    ],
  },
  {
    label: "Operations",
    items: [
      { label: "Requests & Tickets", href: "/irrigation-requests", icon: ClipboardList, permission: "requests:read" },
      { label: "Farmers", href: "/farmers", icon: Users, permission: "farmers:read" },
      { label: "Schemes", href: "/schemes", icon: Building2, permission: "schemes:read" },
      { label: "Pump Monitoring", href: "/pumps", icon: Gauge, permission: "pumps:read" },
      { label: "Smart Scheduler", href: "/scheduler", icon: Activity, permission: "schedules:read" },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { label: "Water-Energy Audit", href: "/water-energy", icon: Droplets, permission: "water_audits:read" },
      { label: "Crop Intelligence", href: "/crop-intelligence", icon: Sprout, permission: "dashboard:read" },
      { label: "Satellite Monitoring", href: "/satellite", icon: Satellite, permission: "dashboard:read" },
      { label: "Weather & Alerts", href: "/weather", icon: CloudSun, permission: "dashboard:read" },
      { label: "Reports", href: "/reports", icon: BarChart3, permission: "reports:read" },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "User Management", href: "/authorities", icon: UserCog, permission: "authorities:read" },
      { label: "Audit Logs", href: "/audit-logs", icon: ScrollText, permission: "audit_logs:read" },
      { label: "Profile", href: "/settings", icon: FileText },
    ],
  },
];

const allItems = navGroups.flatMap((g) => g.items);
export const labelForSegment = (href: string): string | undefined => allItems.find((i) => i.href === href)?.label;
