import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import {
  ActivityIcon,
  BellIcon,
  ChevronsUpDownIcon,
  HouseIcon,
  StarIcon,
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
import { needsYou, type OpsTask } from "./opsOverview.logic";
import { projectTask } from "./projectBackstage.logic";
import { standingOf } from "./taskTimeline.logic";
import { TaskBar } from "./TeamProgress";
import { useTeamOverview } from "./teamSource";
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
    "relative flex items-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
    props.collapsed ? "size-9 justify-center rounded-sm" : "h-8 gap-2.5 rounded-lg px-2.5",
    props.active
      ? "bg-muted font-medium text-foreground"
      : "text-(--customer-nav-ink) hover:bg-muted hover:text-foreground",
  );
  const content = (
    <>
      {props.icon}
      {props.collapsed ? null : <span>{props.label}</span>}
      {props.badge > 0 ? (
        props.collapsed ? (
          <span className="absolute top-1.5 right-1.5 size-1.75 rounded-full bg-warning" />
        ) : (
          // What needs the reader is said in orange, here as everywhere.
          <span className="ml-auto rounded-md bg-(--customer-turn-tint) px-1.5 text-xs/4.5 font-semibold text-warning-foreground tabular-nums">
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
    case "shelf":
      return (
        <Link to="/c/shelf" {...common}>
          {content}
        </Link>
      );
  }
}

/** A project in the sidebar: its name, and a mark only while something is happening to it. */
function RecentProject(props: {
  project: CustomerProject;
  attention: AttentionItem["kind"] | null;
  /** What the team is doing with it, when the team holds it. */
  task: OpsTask | null;
  current: boolean;
}) {
  const { project, task } = props;
  const standing = task === null ? null : standingOf(task);
  const waiting =
    props.attention !== null ||
    standing === "asking" ||
    project.status === "needs-answer" ||
    project.status === "failed";
  return (
    <Link
      to="/c/$environmentId/$projectId"
      params={project.projectRef}
      className={cn(
        "flex h-7.5 shrink-0 items-center gap-2 rounded-lg px-2.5 text-(--customer-nav-ink) hover:bg-muted hover:text-foreground",
        props.current && "bg-muted text-foreground",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{project.title}</span>
      {waiting ? (
        <>
          <span className="shrink-0 text-xs font-medium text-warning-foreground">
            <T context="a project waits for the reader to answer or decide something">Your turn</T>
          </span>
          <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-warning" />
        </>
      ) : task !== null && standing === "active" ? (
        <TaskBar task={task} className="w-5.5 shrink-0" />
      ) : project.status === "working" ? (
        <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-foreground" />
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
      className="flex size-7 shrink-0 items-center justify-center rounded-full bg-(--customer-fill-2) text-xs font-semibold text-muted-foreground"
    >
      {initial ?? <UserRoundIcon className="size-4" />}
    </span>
  );
  const row = props.collapsed ? (
    avatar
  ) : (
    <>
      {avatar}
      <span className="min-w-0 flex-1 truncate text-start font-medium">{name}</span>
      <ChevronsUpDownIcon aria-hidden className="size-3.5 text-(--placeholder)" />
    </>
  );
  const frame = props.collapsed
    ? "flex rounded-full"
    : "flex h-10 w-full items-center gap-2.5 rounded-lg px-1.5";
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
              className={cn(frame, "cursor-pointer hover:bg-muted")}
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
    shelf: gt("Recommended projects", {
      $context: "sidebar: projects people shared and managers picked",
    }),
  };
  const icons: Record<SidebarItemId, ReactNode> = {
    home: <HouseIcon aria-hidden className="size-4.5" />,
    attention: <BellIcon aria-hidden className="size-4.5" />,
    projects: <LayoutGridIcon aria-hidden className="size-4.5" />,
    team: <UsersIcon aria-hidden className="size-4.5" />,
    shelf: <StarIcon aria-hidden className="size-4.5" />,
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
      <PanelLeftIcon aria-hidden className="size-4.5" />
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
        // The rail lies on the window itself: no panel behind it and no line beside it.
        className="flex w-15 shrink-0 flex-col items-center gap-1 pt-(--customer-sidebar-top) pb-3"
      >
        <Link to="/c" aria-label={gt("Home", { $context: "sidebar: the first screen" })}>
          <BrandMark className="size-7.5" />
        </Link>
        {toggle}
        <Link
          to="/c"
          aria-label={gt("New project")}
          className="flex size-9 items-center justify-center rounded-sm text-(--customer-nav-ink) outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <PlusIcon aria-hidden className="size-4.5" />
        </Link>
        <nav className="flex flex-col items-center gap-1">{nav}</nav>
        <span className="flex-1" />
        <Account collapsed />
      </aside>
    );
  }

  return (
    <aside
      aria-label={gt("Sidebar")}
      className="flex w-59 shrink-0 flex-col px-3 pt-(--customer-sidebar-top) pb-2.5"
    >
      <div className="flex h-7.5 items-center gap-2.5 px-1">
        <BrandMark className="size-6.5" />
        <CustomerBrandName />
        <span className="ml-auto">{toggle}</span>
      </div>
      <Link
        to="/c"
        className="mt-4 mb-3 flex h-9 shrink-0 items-center gap-2.25 rounded-sm bg-card px-2.75 font-medium shadow-(--customer-shadow-card) outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <PlusIcon aria-hidden className="size-4.5 text-muted-foreground" />
        <T>New project</T>
      </Link>
      <nav className="flex flex-col gap-0.5">{nav}</nav>
      {projects.length > 0 ? (
        <>
          <div className="px-2.5 pt-4.5 pb-1.5 text-xs text-(--placeholder)">
            <T context="sidebar: projects worked on lately">Recent</T>
          </div>
          <div className="flex min-h-0 flex-col overflow-y-auto">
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
                task={
                  overview !== null && project.team !== null
                    ? projectTask(overview.tasks, project.team.name)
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
