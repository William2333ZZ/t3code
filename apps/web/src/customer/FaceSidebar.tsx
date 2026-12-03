import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  ActivityIcon,
  BellIcon,
  ChevronsUpDownIcon,
  HouseIcon,
  LayoutGridIcon,
  PanelLeftIcon,
  PlusIcon,
  SmartphoneIcon,
  SmileIcon,
  UserRoundIcon,
  UsersIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../components/ui/menu";
import { cn } from "../lib/utils";
import { mostUrgentByProject, type AttentionItem } from "./attention.logic";
import { needsYou } from "./opsOverview.logic";
import { useTeamOverview } from "./teamSource";
import { customerHue } from "./CustomerAvatar";
import { AppUpdateRow } from "./AppUpdateRow";
import { setCompanionsShown, useCompanionsShown } from "./companionsShown";
import { PhoneLinkDialog } from "./PhoneLinkDialog";
import { useCustomerFace } from "./customerFace";
import type { CustomerProject } from "./customerProjects.logic";
import { BrandMark, CustomerBrandName } from "./CustomerShell";
import {
  activeSidebarItem,
  projectOfPath,
  sidebarCollapsed,
  SIDEBAR_ITEMS,
  type SidebarItemId,
} from "./faceSidebar.logic";
import { useFaceProjects } from "./useFaceData";

const RECENT_COUNT = 5;

function sameProject(
  left: { environmentId: string; projectId: string },
  right: { environmentId: string; projectId: string } | null,
) {
  return (
    right !== null &&
    left.environmentId === right.environmentId &&
    left.projectId === right.projectId
  );
}

function NavLink(props: {
  item: SidebarItemId;
  collapsed: boolean;
  active: boolean;
  label: string;
  icon: ReactNode;
  badge: number;
}) {
  const className = cn(
    "relative flex items-center rounded-lg",
    props.collapsed ? "size-9.5 justify-center" : "gap-2.5 px-2.5 py-1.75",
    props.active
      ? "bg-muted font-semibold text-foreground"
      : props.collapsed
        ? "text-muted-foreground hover:bg-muted"
        : "text-(--customer-nav-ink) hover:bg-muted",
  );
  const content = (
    <>
      {props.icon}
      {props.collapsed ? null : <span>{props.label}</span>}
      {props.badge > 0 ? (
        props.collapsed ? (
          <span className="absolute top-1.5 right-1.75 size-1.75 rounded-full bg-error" />
        ) : (
          <span className="ml-auto rounded-full bg-error px-1.75 text-xs/4.5 font-semibold text-primary-foreground">
            {props.badge}
          </span>
        )
      ) : null}
    </>
  );
  const common = {
    className,
    "aria-label": props.collapsed ? props.label : undefined,
    "aria-current": props.active ? ("page" as const) : undefined,
  };
  switch (props.item) {
    case "home":
      return (
        <Link to="/c" {...common}>
          {content}
        </Link>
      );
    case "attention":
      return (
        <Link to="/c/attention" {...common}>
          {content}
        </Link>
      );
    case "projects":
      return (
        <Link to="/c/projects" {...common}>
          {content}
        </Link>
      );
    case "team":
      return (
        <Link to="/c/team" {...common}>
          {content}
        </Link>
      );
  }
}

function RecentProject(props: {
  project: CustomerProject;
  attention: AttentionItem["kind"] | null;
  current: boolean;
}) {
  const { project } = props;
  const [main] = customerHue(project.projectRef.projectId);
  const urgent = props.attention === "failed" || project.status === "failed";
  const waiting = props.attention !== null || project.status === "needs-answer";
  return (
    <Link
      to="/c/$environmentId/$projectId"
      params={project.projectRef}
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-(--customer-nav-ink) hover:bg-muted",
        props.current && "bg-muted",
      )}
    >
      <span className="size-2 shrink-0 rounded-sm" style={{ backgroundColor: main }} />
      <span className="min-w-0 flex-1 truncate">{project.title}</span>
      {urgent ? (
        <span className="size-1.5 shrink-0 rounded-full bg-error" />
      ) : waiting ? (
        <span className="size-1.5 shrink-0 rounded-full bg-warning" />
      ) : project.status === "working" ? (
        <span className="shrink-0 text-xs text-info">
          <T context="a project's team is working on it right now">Working</T>
        </span>
      ) : null}
    </Link>
  );
}

/**
 * Who is using the app. Someone who also runs the team opens it to move between their own work and
 * the team's operations; nobody else sees that the other side exists.
 */
function Account(props: { collapsed: boolean }) {
  const gt = useGT();
  const navigate = useNavigate();
  const { face, identity, canOperate } = useCustomerFace();
  const [phoneOpen, setPhoneOpen] = useState(false);
  const person = identity?.person;
  const name =
    person ?? gt("Me", { $context: "the person using the app, when it has no name for them" });
  const initial = person === undefined ? undefined : [...person][0]?.toUpperCase();
  const avatar = (
    <span
      aria-hidden="true"
      className="flex size-7.5 shrink-0 items-center justify-center rounded-full bg-border text-xs font-semibold text-foreground/80"
    >
      {initial ?? <UserRoundIcon className="size-4" />}
    </span>
  );
  const row = props.collapsed ? (
    avatar
  ) : (
    <>
      {avatar}
      <span className="min-w-0 flex-1 truncate text-start text-(length:--customer-note) font-semibold">
        {name}
      </span>
      <ChevronsUpDownIcon aria-hidden className="size-3.5 text-(--placeholder)" />
    </>
  );
  const frame = props.collapsed
    ? "flex rounded-full"
    : "mt-2 flex w-full items-center gap-2.5 border-t border-(--customer-sidebar-line) px-1.5 pt-2";
  const operator = face === "operator";
  const companions = useCompanionsShown();
  return (
    <>
      <PhoneLinkDialog open={phoneOpen} onClose={() => setPhoneOpen(false)} />
      <Menu>
        <MenuTrigger
          render={
            <button
              type="button"
              aria-label={props.collapsed ? name : undefined}
              className={cn(frame, "cursor-pointer rounded-md hover:bg-muted/60")}
            />
          }
        >
          {row}
        </MenuTrigger>
        <MenuPopup side="top" align="start">
          <MenuItem onClick={() => setPhoneOpen(true)}>
            <SmartphoneIcon aria-hidden />
            <T context="menu: show a code that opens the person's work on their phone">
              Use on your phone
            </T>
          </MenuItem>
          <MenuItem onClick={() => setCompanionsShown(!companions)}>
            <SmileIcon aria-hidden />
            {companions ? (
              <T context="menu: draw team members as plain round marks instead of animated characters">
                Hide animated companions
              </T>
            ) : (
              <T context="menu: draw team members as animated characters again">
                Show animated companions
              </T>
            )}
          </MenuItem>
          {canOperate ? (
            <MenuItem
              onClick={() =>
                void navigate({ to: "/c", search: { ui: operator ? "simple" : "ops" } })
              }
            >
              {operator ? <HouseIcon aria-hidden /> : <ActivityIcon aria-hidden />}
              {operator ? (
                <T context="menu: leave the team's operations for the person's own projects">
                  Back to my projects
                </T>
              ) : (
                <T context="menu: open the screens for watching the team and its projects">
                  Team operations
                </T>
              )}
            </MenuItem>
          ) : null}
        </MenuPopup>
      </Menu>
    </>
  );
}

/**
 * The one sidebar both faces share: the operator's has more items. Inside a project it folds into an icon rail.
 */
export function FaceSidebar() {
  const gt = useGT();
  const { face } = useCustomerFace();
  const pathname = useLocation({ select: (location) => location.pathname });
  const currentProject = projectOfPath(pathname);
  const inProject = currentProject !== null;
  const [toggledIn, setToggledIn] = useState<"project" | "page" | null>(null);
  const collapsed = sidebarCollapsed(inProject, toggledIn);
  const { projects, attention } = useFaceProjects();
  const active = activeSidebarItem(pathname);
  const attentionByProject = mostUrgentByProject(attention);
  const operator = face === "operator";
  // The count is of what the "Needs you" page lists: the team's service when connected, which
  // already leaves out what the team handles itself; else this app's own threads.
  const ops = useTeamOverview();
  const overview = ops.status === "ready" || ops.status === "lost" ? ops.overview : null;
  const needsYouCount = overview !== null ? needsYou(overview).length : attention.length;

  const labels: Record<SidebarItemId, string> = {
    home: gt("Home", { $context: "sidebar: the first screen" }),
    attention: gt("Needs you", { $context: "sidebar: things an operator should look at" }),
    projects: operator
      ? gt("All projects")
      : gt("My projects", { $context: "sidebar: the customer's projects" }),
    team: operator
      ? gt("Team", { $context: "sidebar: the people and assistants doing the work" })
      : gt("My team"),
  };
  const icons: Record<SidebarItemId, ReactNode> = {
    home: <HouseIcon aria-hidden className="size-4" />,
    attention: <BellIcon aria-hidden className="size-4" />,
    projects: <LayoutGridIcon aria-hidden className="size-4" />,
    team: <UsersIcon aria-hidden className="size-4" />,
  };
  const toggle = (
    <button
      type="button"
      aria-label={collapsed ? gt("Open the sidebar") : gt("Fold the sidebar")}
      className="flex size-7 cursor-pointer items-center justify-center rounded-md text-(--placeholder) hover:bg-muted"
      onClick={() =>
        setToggledIn((current) => (current === null ? (inProject ? "project" : "page") : null))
      }
    >
      <PanelLeftIcon aria-hidden className="size-4" />
    </button>
  );
  const nav = SIDEBAR_ITEMS.map((item) => (
    <NavLink
      key={item}
      item={item}
      collapsed={collapsed}
      active={active === item}
      label={labels[item]}
      icon={icons[item]}
      badge={item === "attention" ? needsYouCount : 0}
    />
  ));

  if (collapsed) {
    return (
      <aside
        aria-label={gt("Sidebar")}
        className="flex w-15 shrink-0 flex-col items-center gap-1.5 border-r border-(--customer-sidebar-line) bg-(--customer-sidebar) pt-(--customer-sidebar-top) pb-3.5"
      >
        <Link to="/c" aria-label={gt("Home", { $context: "sidebar: the first screen" })}>
          <BrandMark className="size-7" />
        </Link>
        {toggle}
        <Link
          to="/c"
          aria-label={gt("New project")}
          className="flex size-9.5 items-center justify-center rounded-lg border border-border bg-card"
        >
          <PlusIcon aria-hidden className="size-4" />
        </Link>
        <nav className="flex flex-col items-center gap-0.5">{nav}</nav>
        <span className="flex-1" />
        <Account collapsed />
      </aside>
    );
  }

  return (
    <aside
      aria-label={gt("Sidebar")}
      className="flex w-58 shrink-0 flex-col gap-1.5 border-r border-(--customer-sidebar-line) bg-(--customer-sidebar) px-3 pt-(--customer-sidebar-top) pb-3.5"
    >
      <div className="flex items-center gap-2.5 px-1 pt-0.5 pb-2.5">
        <BrandMark className="size-7" />
        <CustomerBrandName />
        <span className="ml-auto">{toggle}</span>
      </div>
      <Link
        to="/c"
        className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 font-medium shadow-(--customer-shadow-line)"
      >
        <PlusIcon aria-hidden className="size-4" />
        <T>New project</T>
      </Link>
      <nav className="mt-2 flex flex-col gap-0.5">{nav}</nav>
      {projects.length > 0 ? (
        <>
          <div className="px-2.5 pt-3.5 pb-1 text-xs text-(--placeholder)">
            <T context="sidebar: projects worked on lately">Recent</T>
          </div>
          <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
            {projects.slice(0, RECENT_COUNT).map((project) => (
              <RecentProject
                key={`${project.projectRef.environmentId}:${project.projectRef.projectId}`}
                project={project}
                attention={
                  operator
                    ? (attentionByProject.get(
                        `${project.projectRef.environmentId}\0${project.projectRef.projectId}`,
                      )?.kind ?? null)
                    : null
                }
                current={sameProject(project.projectRef, currentProject)}
              />
            ))}
          </div>
        </>
      ) : null}
      <span className="flex-1" />
      <AppUpdateRow />
      <Account collapsed={false} />
    </aside>
  );
}
