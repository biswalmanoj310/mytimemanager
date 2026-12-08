# MyTimeManager — Solutions Log

> Tracks major features, fixes, and decisions implemented. Each entry links to its REQ-NNN. Loaded by the `makingmehappier` agent on every session.

---

## How to Read This

- **SOL-NNN**: Solution ID (sequential)
- **REQ-NNN**: Requirement it satisfies (from REQUIREMENTS.md)
- **Date**: When it was implemented
- **Approach**: Key technical decision made
- **Files Changed**: Primary files touched

---

## Solutions

### SOL-031 — Sub-task Hierarchy on the Today Tab and Upcoming Agenda
| Field | Value |
|-------|-------|
| REQ | REQ-292, REQ-293, REQ-294 |
| Date | 2026-12-07 |
| Problem | Today's Only tasks had no way to split a big task into smaller steps; Project/Misc tables on the Today tab and the Upcoming agenda listed a → b → c as three unrelated top-level rows (sorted by pillar/category/name), and a parent could be marked Done with sub-tasks still open |
| Approach | One shared `buildTaskTree(ordered, universe)` (utils/taskTree.ts): depth-first order that keeps the existing custom/hierarchy sort for siblings, adds ancestors missing from the list as read-only "context" rows, and counts open sub-tasks. `TreeName`/`ContextRow` render the indent. Today's Only gets a ➕ Sub button using QuickAddSubtask (`frequency="today"`, due date today; later date → misc). Upcoming: backend `_add_hierarchy` adds `parent_task_id`, `ancestor_names`, `open_subtask_count` per source (ids are only unique per table); frontend nests within a section and shows a breadcrumb when the parent is in another section. Done/✅ is disabled while sub-tasks are open |
| Files | `frontend/src/utils/taskTree.ts`, `components/TaskTreeCells.tsx`, `components/QuickAddSubtask.tsx`, `pages/Tasks.tsx`, `pages/UpcomingTasks.tsx`, `backend/app/routes/upcoming_tasks.py`, `backend/tests/test_upcoming_hierarchy.py` |
| Outcome | No migration. Goal Tasks table (Today tab) not converted — separate goal-task model. The "can't complete with open sub-tasks" rule is enforced in the UI only (backend does not block it). Follow-up (REQ-295): parents have a ▼/▶ toggle to collapse their sub-tasks; state remembered per table in localStorage (`collapsedTaskRows:*`, hook `useCollapsedRows`) |

---

### SOL-030 — Compact Table Look Across Today / Upcoming / Important / Misc + Actions in Tab Bar
| Field | Value |
|-------|-------|
| REQ | REQ-291 |
| Date | 2026-12-03 |
| Problem | Today-tab tables used 2px blue borders, bold text and 12px padding, unlike the clean Projects/Habits list tables; the floating action dock covered rows; Quick Jump and Month filter took two stacked rows |
| Approach | One shared look in Tasks.css: `.cmp-wrap` (rounded, light shadow) + `table.cmp-table` (grey uppercase header, 1px row separators, 3px×10px cells, weight 400). `!important` is used deliberately because most of these tables carry legacy inline styles. Applied to the 4 Today tables, Upcoming, Important (+completed). Misc tab uses tree rows, so `.misc-compact` tightens `.task-row` only there (Project-tab trees untouched). `.today-jump-row` puts Quick Jump left / Month filter right inside one frame. `.tasks-header` is now absolutely positioned at the right end of the tab bar (`--tasks-actions-w` reserved on `.tasks-tabs`), tab padding reduced and labels shortened so all 12 tabs fit at ~1500px |
| Files | `frontend/src/pages/Tasks.tsx`, `Tasks.css`, `UpcomingTasks.tsx`, `ImportantTasks.tsx` |
| Outcome | Verified in Chrome at 1500px on Today, Upcoming, Important, Misc, Quarterly; Quick Add popup opens below the strip. Weekly/Daily/Monthly grids and Project-tab trees are unchanged. Quick Note slot reserved (REQ-289) |

---

### SOL-029 — Tasks Page: Floating Action Dock, Compact Today's-Only Rows, Per-Row Wrapping
| Field | Value |
|-------|-------|
| REQ | REQ-290 |
| Date | 2026-12-03 |
| Problem | (1) One very long unbroken task name (a URL) widened the Name column, squeezing the other columns so every row in Today's Only Tasks got taller. (2) Rows had ~12px padding, so few tasks fit on screen. (3) The "My Time Manager Web Application" title bar cost a full row on every Tasks tab |
| Approach | Today's Only table uses `table-layout: fixed` with explicit column widths and `overflow-wrap: anywhere` on the name cell, so only the long row grows. Cell padding 12px → 4px 10px (header 6px 10px, date input 2px 8px); colours untouched. Title `<h1>` removed from all 7 render paths; `.tasks-header` is now a fixed bottom-right pill dock holding ⚡ Quick Add + ➕ Add Task (popup opens upward), and `.tasks-page` has bottom padding so the dock never hides the last row |
| Files | `frontend/src/pages/Tasks.tsx`, `frontend/src/pages/Tasks.css` |
| Outcome | Verified in Chrome at 1500px: all rows single-line except the URL row. (Superseded: the floating dock was replaced by a tab-bar action strip in SOL-030.) |

---

### SOL-001 — Multi-Platform Timezone Fix
| Field | Value |
|-------|-------|
| REQ | REQ-003 |
| Date | 2024-03-01 |
| Problem | Windows stores UTC datetimes, Mac/Linux store local — caused display bugs |
| Approach | Created `backend/app/utils/timezone_utils.py` with `get_local_now()`, `to_local_date_start()`, `parse_date_string()`. Banned direct use of `datetime.now()` / `datetime.utcnow()` / `func.now()` |
| Files | `backend/app/utils/timezone_utils.py` |
| Outcome | Cross-platform consistency; Windows (daughter's machine) shows correct dates |

---

### SOL-002 — Docker Multi-Service Deployment with Auto-Backup
| Field | Value |
|-------|-------|
| REQ | REQ-004 |
| Date | 2024-04-01 |
| Problem | Family members on different OS needed zero-install setup |
| Approach | Docker Compose with two services (backend:8000, frontend:3000). Dockerfile.backend includes cron for 2 AM daily backup. Database mounted as host volume so data survives rebuilds |
| Files | `docker-compose.yml`, `Dockerfile.backend`, `Dockerfile.frontend`, `start-docker.sh/.bat` |
| Outcome | Daughter (Windows) and wife (Mac) can run `start-docker.bat` / `start-docker.sh` without any Python/Node setup |

---

### SOL-003 — Analytics Overview: Quick Week/Month Buttons, Task Trend Drill-Down, X-Axis Label Fix
| Field | Value |
|-------|-------|
| REQ | REQ-206, REQ-207, REQ-208 |
| Date | 2026-09-08 |
| Problem | (1) Toggling the shared Week/Month comparison columns required scrolling up to the top filter bar every time, and it defaulted to showing This Week/This Month on every load. (2) The "📈 Trend" inline drill-down only existed on the Pillar and Category comparison charts, not on the Daily Time-Based/One-Time task charts. (3) Task names on those two charts wrapped into overlapping label boxes, making them unreadable. |
| Approach | (1) Added `renderWeekMonthQuickButtons()` next to the ⏱ Time/% toggle on all 7 comparison chart headers; buttons set `overviewWeekOption`/`overviewMonthOption` straight to 0 (This Week/Month) or back to `'hide'`. Changed both option states' default to `'hide'`. (2) Added `taskTrendOpenFor` state + `openTaskTrend()` + `renderTaskTrendPanel()`, reusing the existing `taskTrendData`/`loadDetailedTrendData('tasks')` pipeline, wired into both Daily task chart sections. (3) Tightened `CustomMultilineLabel` (maxCharsPerLine 20→13, capped at 3 lines with ellipsis) and gave the two Daily task `BarChart`s more room (`barCategoryGap` 25→40, XAxis `height`/margin bottom 60→90). |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Faster access to weekly/monthly comparisons from any chart; per-task trend drill-down now available on Time-Based and One-Time task charts; task names no longer overlap on those charts' X-axis |

---

### SOL-004 — Daily Task Charts: Scrollable Fixed-Width Canvas Instead of Responsive 100%
| Field | Value |
|-------|-------|
| REQ | REQ-208 |
| Date | 2026-09-08 |
| Problem | SOL-003's X-axis tweaks weren't enough — with many tasks, `ResponsiveContainer width="100%"` squeezed each category narrower than its multiline label box, so adjacent task-name labels still overlapped |
| Approach | Replaced `ResponsiveContainer` with a fixed-width `BarChart` (`width = Math.max(700, taskCount * 100)`) inside an `overflowX: auto` wrapper on the "Daily: Time-Based Tasks" and "Daily: One-Time Tasks" charts, so each task always gets ≥100px of horizontal room regardless of how many tasks are plotted; extra tasks scroll horizontally instead of compressing |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Task name labels on these two charts stay legible no matter how many tasks are shown |

---

### SOL-005 — Revert Fixed-Width Chart Hack; Compact the Detailed Trend Analysis Section
| Field | Value |
|-------|-------|
| REQ | REQ-208, REQ-209 |
| Date | 2026-09-08 |
| Problem | SOL-004's fixed-width scrollable `<BarChart>` (no `ResponsiveContainer`) rendered oddly — huge dead space below the X-axis and a stray scrollbar, worse than before. Separately, the legacy "Detailed Trend Analysis" section (still shown under Overview, driven by the same `detailedViewType`/`selectedTasks` state as the new inline Trend drill-downs) had oversized `<h3>` headers, a redundant color-name legend under each chart, and huge `400px`/`350px` tall charts with big gradient "Show Week-over-Week"/"Show Month-over-Month" buttons — all consuming excess page space. |
| Approach | Reverted the two Daily task charts back to `ResponsiveContainer width="100%"`, with a shorter, single XAxis reservation (`height`/`margin.bottom` 44px, capped at 2 lines via new `CustomMultilineLabel` `maxCharsPerLine`/`maxLines` props) and `barCategoryGap="20%"` so spacing scales with the container instead of a fixed pixel/width hack. For the Detailed Trend Analysis Daily/Weekly/Monthly charts: added `getSelectedTrendNames()`/`getSelectedTrendCount()`, folded the selected task/category/pillar name(s) directly into a compact 13px header (`"<name> — Daily Utilization (N Days)"`), hid `<Legend>` when only one item is selected, and shrank chart heights (400→230, 350→220) and `.toggle-month-btn` (padding/font-size) in `Analytics.css`. |
| Files | `frontend/src/pages/Analytics.tsx`, `frontend/src/pages/Analytics.css` |
| Outcome | Charts render correctly again with no dead space; the Detailed Trend Analysis section is compact and shows which item a chart refers to right in its header instead of a separate legend line |

---

### SOL-006 — Shrink "Click to Enlarge" Badge; Reclaim Legend Margin on Daily Task Charts
| Field | Value |
|-------|-------|
| REQ | REQ-208 |
| Date | 2026-09-08 |
| Problem | The hover-only "🔍 Click to enlarge" pill (`.clickable-chart::after`) was large and positioned top-right, next to the reserved 185px-wide Legend margin on the two Daily task charts — visually implicated in the leftover right-side space even though it's `position: absolute` and not the real cause (the Legend's `margin.right` was). Net effect: the X-axis/plot area had less width than it could, worsening label crowding. |
| Approach | Shrunk `.clickable-chart::after` to a small 20px circular icon badge (🔍 only, no text) in the top-left corner instead of a large top-right text pill. Reduced `margin.right` on the "Daily: Time-Based Tasks" / "Daily: One-Time Tasks" charts from 185→110px and tightened their `Legend` (`fontSize` 11→10, `paddingLeft` 20→6), giving the plot area more real width |
| Files | `frontend/src/pages/Analytics.tsx`, `frontend/src/pages/Analytics.css` |
| Outcome | More horizontal room for bars/X-axis labels on the two Daily task charts; the enlarge affordance still works (click anywhere on the chart) but no longer visually competes for space |

---

### SOL-007 — Misc Tab Compaction + Tab-Aware Quick Add
| Field | Value |
|-------|-------|
| REQ | REQ-210, REQ-211, REQ-212 |
| Date | 2026-09-08 |
| Problem | Tasks → Misc tab wasted a lot of vertical space: a large always-open "Overdue Tasks: Monthly" panel, oversized filter buttons/category headers, and `TaskNode` rows with big padding plus an always-visible description line meant only ~6 tasks fit on screen. Separately, `QuickAddTask` always created a "today" task regardless of which tab it was opened from, so it couldn't be used to quickly capture a misc task. |
| Approach | Made the Monthly panel collapsible (`showMiscMonthlyPanel`, collapsed by default, persisted to localStorage) with a `▶`/`▼` clickable header. Shrunk filter-button/category-header padding and margins throughout the Misc tab. Removed the always-visible `task.description` line from `TaskNode` (still shown when editing via click) and tightened `.task-row`/`.task-node`/`.task-content`/`.task-children` CSS for a denser, spreadsheet-like list. Gave `QuickAddTask` a new `activeTab` prop: on the Misc tab it now creates a `follow_up_frequency: 'misc'` task (Family/Home Tasks, 30 min, priority 5) with an *optional* due-date input instead of forcing today's date; all other tabs keep the original "today" task behavior. |
| Files | `frontend/src/pages/Tasks.tsx`, `frontend/src/pages/Tasks.css`, `frontend/src/components/QuickAddTask.tsx`, `frontend/src/components/QuickAddTask.css` |
| Outcome | Misc tab shows far more tasks per screen with less scrolling; Quick Add can now be used from the Misc tab to capture a misc task in one step |

---

### SOL-009 — Quick Add Subtask Popup (replaces heavy "Add Subtask" modal)
| Field | Value |
|-------|-------|
| REQ | REQ-214 |
| Date | 2026-09-09 |
| Problem | Clicking "➕ Sub" on any task row opened a large, full form modal (name, description, due date, priority, all in styled sections) just to add a quick subtask — high friction for the common case of jotting down a one-line subtask. |
| Approach | Built `QuickAddSubtask.tsx`, a compact centered popup mirroring the `QuickAddTask` UX: name input + optional due date visible by default, Enter-to-save, auto-focus, Esc-to-close. Added a "▼ More options (description, priority)" toggle that reveals a description textarea and priority dropdown only when needed. Preserved all existing subtask-creation logic (inherit pillar/category/goal/wish/project linkage from parent, `follow_up_frequency: 'misc'`, auto-uncomplete a completed parent) unchanged. Swapped the old `showAddMiscTaskModal` JSX block in `Tasks.tsx` for `<QuickAddSubtask parentTask={editingMiscTask} isOpen={showAddMiscTaskModal} .../>` — all 3 existing `onAddSubtask` call sites (Misc tab, Project detail, completed Misc tasks) work unchanged since they only set the same two state variables. Follow-up: the "➕ Sub" button's `onClick` now captures `e.currentTarget.getBoundingClientRect()` and threads it through `onAddSubtask(task, anchorRect)` into a new `subtaskAnchorRect` state; `QuickAddSubtask` measures its own rendered size via `useLayoutEffect` + a `popupRef` and positions itself with `position: fixed`, flipping above the button when there isn't room below and clamping horizontally to stay on-screen (falls back to a centered position if no anchor is available). Outside-click-to-close now checks against the popup's own ref instead of a full-screen dimmed overlay. |
| Files | `frontend/src/components/QuickAddSubtask.tsx` (new), `frontend/src/components/QuickAddSubtask.css` (new), `frontend/src/pages/Tasks.tsx` |
| Outcome | Adding a subtask is now a 2-field, one-Enter-keypress action, with description/priority still available a click away for cases that need them; the popup now opens right next to the button that was clicked instead of the center of the screen |

---

### SOL-008 — Weekly/Monthly Average Bar Labels + Trend Line on Analytics Drill-Downs
| Field | Value |
|-------|-------|
| REQ | REQ-213 |
| Date | 2026-09-09 |
| Problem | The "📊 Weekly Average — Week over Week" and "📈 Monthly Average — Month over Month" bar charts (shown when drilling into a Pillar, Category, or Task trend on the Overview tab) only showed bars with no printed value, and had no way to see the overall direction (trending up/down) at a glance. |
| Approach | Added `addLinearTrend()` helper — simple least-squares linear regression over the weekly/monthly series, appending a `trend` field to each data point. Added `avgBarLabel()` shared label formatter (shows `Xh` or `X%` on top of each bar, matching the existing Overview chart label style). Converted the three Weekly/Monthly `BarChart`s (pillar trend, category trend, task trend panels) to `ComposedChart` with the existing `Bar` (now carrying the value label) plus a new dashed red `Line` rendering the `trend` field. |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Each bar now shows its actual average hours/percentage, and a dashed trend line makes the week-over-week / month-over-month direction immediately visible |






---

### SOL-003 — Dual Completion Tracking Architecture
| Field | Value |
|-------|-------|
| REQ | REQ-011 |
| Date | 2024-02-15 |
| Problem | Tasks needed to be tracked as "done this week" in weekly view WITHOUT affecting their global daily completion state |
| Approach | Separate status tables per time period: `daily_task_status`, `weekly_task_status`, `monthly_task_status`, `yearly_task_status`. When completing in a monitoring tab, call BOTH `POST /api/tasks/{id}/complete` AND `POST /api/weekly-time/status/{id}/complete` |
| Files | `backend/app/models/models.py`, `backend/app/routes/` (time routes) |
| Outcome | Cross-tab monitoring without state pollution. See TASK_LIFECYCLE_DOCUMENTATION.md |

---

### SOL-004 — Pomodoro Timer with Persistent Tree Growth
| Field | Value |
|-------|-------|
| REQ | REQ-030 |
| Date | 2024-04-01 |
| Problem | Needed a focus timer visible on ALL pages that survives page refreshes |
| Approach | `PomodoroTree.tsx` rendered in `Layout.tsx` (wraps all pages). State stored in `localStorage`. SVG tree grows through 5 stages as pomodoros complete. 25/5 min work/break cycles |
| Files | `frontend/src/components/PomodoroTree.tsx`, `frontend/src/styles/PomodoroTree.css`, `frontend/src/components/Layout.tsx` |
| Outcome | Persistent timer available globally; tree animation gives visual progress reward |

---

### SOL-005 — makingmehappier Agent + Requirements System
| Field | Value |
|-------|-------|
| REQ | REQ-100 to REQ-103 |
| Date | 2026-07-20 |
| Problem | User had to re-explain the entire project at the start of every new Copilot chat session |
| Approach | Created `.github/agents/makingmehappier.agent.md` custom VS Code agent. Reads REQUIREMENTS.md, SOLUTIONS.md, PROCESS.md on every invocation. Prints a brief context card. Tracks life analyses in PROCESS.md |
| Files | `.github/agents/makingmehappier.agent.md`, `REQUIREMENTS.md`, `SOLUTIONS.md`, `PROCESS.md` |
| Outcome | Select "makingmehappier" in agent picker — full project context is auto-loaded |

---

### SOL-006 — Analytics Overview Chart Consolidation
| Field | Value |
|-------|-------|
| REQ | REQ-201 |
| Date | 2026-09-02 |
| Problem | Overview tab stacked 9 full-size comparison charts vertically — user had to scroll past all of them to find the one they wanted, making "where did my time go" checks tedious |
| Approach | Added a filter bar at the top of the Overview tab: (1) checkbox pills to tick which of the 9 charts render (visibility via inline `display: none`, state persisted to localStorage so the choice sticks); default ticks the 5 highest-value charts (Pillar, Category, Daily Time-Based, Daily One-Time, Utilization: Daily Tasks). (2) Two dropdowns — Week: This Week/Last Week, Month: This Month/Last Month — that replace the previously hardcoded "Monday-to-today" / "1st-to-today" ranges via new `getOverviewWeekRange()`/`getOverviewMonthRange()` helpers, feeding all three comparative-data loaders (pillar/category/task) |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Same page, far less scrolling; user can also compare against last week/last month instead of only week/month-to-date |

---

### SOL-010 — Goal Page: Misc Tasks Section + Compact UI
| Field | Value |
|-------|-------|
| REQ | REQ-250, REQ-251 |
| Date | 2026-09-12 |
| Problem | (1) A misc task linked to a Life Goal (task.goal_id set, follow_up_frequency='misc') showed up inside the "Linked Tasks (Important)" section instead of its own compact tree section like the Misc tab; its Edit button navigated to a dead `/tasks?tab=onetime&edit=` URL that Tasks.tsx never handled. (2) The goal detail page headers/padding were oversized (18-28px text, 20px+ padding), showing little info per screen |
| Approach | Split the `/api/life-goals/{id}/linked-tasks` response client-side by `task_type` into `importantLinkedTasks` (one_time) and a new `miscLinkedTasks` (misc) tree section styled like the Misc tab (checkbox complete, ✏️ edit, ➕ Sub, 🗑 delete) — all acting on the same `tasks` row so Misc tab / Goal page stay in sync. Added `defaultGoalId` prop to `TaskForm` (mirrors `defaultWishId`) to pre-link new misc subtasks to the goal, and fixed `resetForm()` to respect `defaultParentTaskId`. Replaced the old "navigate to dead edit URL" button with an in-page `TaskForm` edit modal. Fixed `misc_tasks` goal stats in `life_goal_service.py` to query the current `Task` table (`goal_id` + `follow_up_frequency='misc'`) instead of the deprecated `MiscTaskGroup`/`MiscTaskItem` models. Compacted the goal-detail-page banner, stats bar, and the goal-tasks/projects/milestones/why/description sections (padding ~12px, headers ~14px, buttons ~4px 10px), plus the shared `.goal-section`/`.section-header`/`.milestone-item`/`.goal-task-item`/`.empty-section` CSS rules |
| Files | `frontend/src/pages/Goals.tsx`, `frontend/src/pages/Goals.css`, `frontend/src/components/TaskForm.tsx`, `backend/app/services/life_goal_service.py` |
| Outcome | Misc tasks linked to a goal now show in their own section with full parent/child tree and the same edit/delete/add-subtask actions as the Misc tab, staying in sync everywhere; goal detail page shows more content with less scrolling |

---

### SOL-011 — Analytics Overview: Per-Chart Today/Week/Month Controls + Persisted %/Time Toggles
| Field | Value |
|-------|-------|
| REQ | REQ-252, REQ-253, REQ-254 |
| Date | 2026-09-14 |
| Problem | (1) The ⏱ Time/📊 % Utilization toggle on each comparison chart reset to "Time" on every refresh. (2) There was no explicit control for the "Today" column — it was always on with no button, unlike Week/Month which had quick-select buttons. (3) The "📅 This Week"/"🗓️ This Month" quick buttons (and the %/hours toggle on the 3 utilization charts) were wired to one shared global state, so clicking them on one chart changed the columns on all 7 comparison charts at once |
| Approach | Added `loadChartToggles()`/`CHART_TOGGLE_STORAGE_KEY` so `catShowPct`/`taskShowPct`/`oneTimeShowPct`/`pillarShowPct`/`showUtilizationAsHours` lazy-init from and persist to localStorage. Introduced 3 new per-chart `Record<OverviewChartKey, boolean>` states — `chartTodayVisible` (default true), `chartWeekVisible`, `chartMonthVisible` (both default false, matching REQ-206's "hidden by default") — each persisted to its own localStorage key. `renderWeekMonthQuickButtons()` now takes a `chartKey` argument and renders 3 buttons (Today/This Week/This Month) that flip only that chart's own flags. Replaced the old global `showWeekColumnGlobal`/`showMonthColumnGlobal` conditionals on all 7 inline comparison charts' Today/Week/Month `<Bar>` elements with the chart-scoped flags. The top "Charts shown below" filter bar's Week:/Month: dropdowns (and the expanded "View All" modal) are untouched — they still control the shared date-range offset (This Week vs Last 2 Weeks, etc.) that a chart's own column uses once turned on |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Refreshing the page keeps whatever %/Time and Today/Week/Month state each chart was left in; toggling one chart's columns never affects any other chart |

---

### SOL-012 — Persist Detailed Trend Analysis Selection Across Refresh
| Field | Value |
|-------|-------|
| REQ | REQ-256 |
| Date | 2026-09-23 |
| Problem | Selecting tasks/categories/pillars, the view type tab, and the History range in the "Detailed Trend Analysis" section was lost on every page refresh — all reverted to empty selection / 8-Weeks default |
| Approach | Added `DETAILED_TREND_SELECTION_STORAGE_KEY` + `loadDetailedTrendSelection()` helper. `detailedViewType`, `selectedTasks`, `selectedCategories`, `selectedPillars`, and `trendRangeDays` now lazy-init from localStorage (falling back to URL params for `detailedViewType`, then defaults). A single `useEffect` persists all five to one JSON blob in localStorage whenever any changes |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Refreshing the page keeps whatever tasks/categories/pillars, view type, and history range were last selected in the Detailed Trend Analysis section |

---

### SOL-013 — Fix Day-over-Day Toggle Reset + Blank Week/Month Trend Charts on Refresh
| Field | Value |
|-------|-------|
| REQ | REQ-257 |
| Date | 2026-09-24 |
| Problem | After SOL-012 persisted the task/category/pillar selection, refreshing still (1) forced the "Day-over-Day" chart back on and hid Week-over-Week/Month-over-Month regardless of what was last shown (those 3 toggle states weren't persisted), and (2) showed blank/zero data on the Week-over-Week and Month-over-Month charts for a restored task selection, because `loadDetailedTrendData()` ran immediately on mount (triggered by `selectedTasks` restored from localStorage) before `allTasksData`/`allOneTimeTasksData` finished their async load — the `allTasksData.find(...)` task lookup failed silently, so `task_{id}` fields were never set on the trend rows |
| Approach | Added `showDayOverDay`/`showWeekOverWeek`/`showMonthOverMonth` to the persisted `DetailedTrendSelection` object (same `analytics_detailed_trend_selection_v1` localStorage key). Added `allTasksData.length`/`allOneTimeTasksData.length` to the dependency array of the trend-loading `useEffect` so it re-fires once those arrays populate, re-fetching correctly-populated trend data |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Refresh now keeps whichever Day/Week/Month-over-X charts were last toggled on, and task trend charts (Daily/Weekly/Monthly) show real data immediately instead of a blank chart |

---

### SOL-014 — Fix Overlapping Weekly X-Axis Labels; Add Loading Indicator for Detailed Trend Charts
| Field | Value |
|-------|-------|
| REQ | REQ-258 |
| Date | 2026-09-24 |
| Problem | (1) The Detailed Trend Analysis "Weekly Average" chart's X-axis showed date ranges like "Jun 22–Jun 28" at default font size/spacing, which overlapped once enough weeks (8+) were plotted. (2) On every refresh the chart area sat blank for a moment while the trend API calls completed, with no visual cue that it was loading rather than broken |
| Approach | Added a `forceSplitAt` prop to `CustomMultilineLabel` that splits a label cleanly at a given substring (the en dash) into two lines, instead of the generic word-wrap (which could drop text when it produced more lines than `maxLines`). Wired it into the Weekly chart's `XAxis` (`tick={<CustomMultilineLabel maxCharsPerLine={8} maxLines={2} forceSplitAt="–" />}`, `height={38}`, `interval={0}`) so each week now renders as two short, non-overlapping lines (e.g. "Jun 22" / "Jun 28"). Added a `detailedTrendLoading` state set in `loadDetailedTrendData`'s try/finally, rendering a small "⏳ Loading trend data…" line above the Day/Week/Month-over toggle buttons while a fetch is in flight |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Weekly chart date labels no longer overlap regardless of history range; the brief blank period on refresh now reads as an explicit loading state instead of a rendering bug |

---

### SOL-015 — Persist Hours/% Display Toggle in Detailed Trend Analysis
| Field | Value |
|-------|-------|
| REQ | REQ-259 |
| Date | 2026-09-24 |
| Problem | The ⏱️ Hours / 📊 % toggle on the Detailed Trend Analysis charts always reset to "%" after a page refresh, ignoring whatever the user had last selected |
| Approach | Added `showAsHours` to the `DetailedTrendSelection` interface; the state now lazy-inits from `loadDetailedTrendSelection()` and is included in the persisting `useEffect`'s dependency array and saved object, same as the task/category/pillar selection and Day/Week/Month-over toggles |
| Files | `frontend/src/pages/Analytics.tsx` |
| Outcome | Refreshing the page keeps whichever of Hours/% was last selected on the Detailed Trend Analysis charts |

---

### SOL-016 — Quick Add Stays Open for Rapid Multi-Task Entry
| Field | Value |
|-------|-------|
| REQ | REQ-260 |
| Date | 2026-10-03 |
| Problem | Quick Add closed after every save, forcing a mouse click on the button for each task |
| Approach | Popup stays open after save; success toast shows inside the popup; input refocuses after each save; closes on Esc / outside click / 2 min idle. `loadTasks` gained a `silent` flag because its `setLoading(true)` triggers the page-level loading early return, which unmounted QuickAddTask and would have closed the popup regardless |
| Files | `frontend/src/components/QuickAddTask.tsx`, `QuickAddTask.css`, `frontend/src/pages/Tasks.tsx` |
| Outcome | Type task, Enter, type next task, Enter... keyboard only |

---

### SOL-017 — Week Starts on Sunday
| Field | Value |
|-------|-------|
| REQ | REQ-261 |
| Date | 2026-10-13 |
| Problem | Strong Mon–Fri but weak Sat+Sun both landed at the tail of the week, so every week (and the month) closed on a weak note |
| Approach | Centralised the week start in one constant per side (`WEEK_START_DAY` in `dateHelpers.ts`, `WEEK_START_WEEKDAY` in `week_utils.py`) with `getWeekStart` / `getDaysSinceWeekStart` / `get_week_start` helpers; replaced inline Monday math in Tasks.tsx, WheelsOfLife, Analytics, and backend completed/habit/task/comparative-analytics code; `%W`→`%U` in trend labels. Migration 044 re-keyed existing `weekly_task_status` / `weekly_summary` / `weekly_time_entries` rows from Monday to Sunday (idempotent, collision-safe, tested on a DB copy; backup taken first) |
| Files | `frontend/src/utils/dateHelpers.ts`, `frontend/src/pages/Tasks.tsx`, `Analytics.tsx`, `WeeklyTasks.tsx`, `frontend/src/components/WheelsOfLife.tsx`, `backend/app/utils/week_utils.py`, `backend/app/routes/completed.py`, `backend/app/services/{habit,task,comparative_analytics,analytics}_service.py`, `backend/migrations/044_shift_weekly_keys_to_sunday.py` |
| Outcome | Weekly tab now runs Sun→Sat; current week is Oct 11–17. **Family Docker machines must run migrations 044 and 045 (after a backup) when they pull this change**, otherwise their existing weekly completions and weekly habit periods won't line up (045 = `habit_periods`/`habit_sessions`) |

---

### SOL-018 — Today Task Auto-Moves to Misc When Deferred
| Field | Value |
|-------|-------|
| REQ | REQ-266, REQ-267 |
| Date | 2026-10-20 |
| Problem | Changing the due date of a Quick-Added Today task showed "Network Error" (project endpoint response read `.order`, absent on `Task` → 500 → no CORS headers). Also, a deferred Today task stayed on the Today list |
| Approach | `getattr(updated_task, "order", 0)` in `projects.py`. In Tasks.tsx a future due date now PUTs `follow_up_frequency='misc'` + the date to `/api/tasks/{id}`, refreshes Today/Misc lists, and shows an 8s "Moved to Misc, due <date>" toast with Undo (restores `today` + previous date) |
| Files | `backend/app/routes/projects.py`, `frontend/src/pages/Tasks.tsx` |
| Outcome | Today holds only what is planned for today; deferred tasks reappear via Misc on their due day. Restart backend after pulling |

---

### SOL-028 — Upcoming Tab as an Agenda (one list, time-based sections, Move to…)
| Field | Value |
|-------|-------|
| REQ | REQ-288 |
| Date | 2026-11-21 |
| Problem | Upcoming was split into Project / Goal / Important / Misc / Dream tables behind overlapping view buttons; the same task could appear twice, and repeating tasks and dream tasks cluttered a page meant for one-off work |
| Approach | New `view=agenda` on `GET /api/upcoming-tasks/` returns every dated open one-off task as one deduped `tasks` list (`source` = which table/endpoint owns it, `kind` = Project/Goal/Misc/Important). Frontend buckets by due date (Sun–Sat weeks, first matching section wins) and renders one table per bucket. Move = PUT due date to the section's last day; a section is only offered when that day classifies into it (no \"This Week\" on a Saturday). Agenda excludes weekly/monthly/quarterly/yearly tasks and anything linked to a dream |
| Files | `backend/app/routes/upcoming_tasks.py`, `frontend/src/pages/UpcomingTasks.tsx` |
| Outcome | 38 tasks, each once. Edit/Done/Delete now use the right endpoint per `source` (misc-item and project tasks no longer hit `/api/tasks`). Verified in Chrome: sections render, Move to Tomorrow relocates the row (date restored afterwards). Other `view=` values are kept but unused by the UI |

---

### SOL-027 — Upcoming Tab: Tasks Due on the Last Day of a Range Were Dropped
| Field | Value |
|-------|-------|
| REQ | REQ-287 |
| Date | 2026-11-11 |
| Problem | "This Week (0)" although 15 tasks were due 11/14 (the Saturday ending the week). Same bug under-counted This Month / Next Week and hid last-of-month tasks |
| Approach | `due_date` is a `DateTime` stored as `2026-11-14 00:00:00.000000`; the filter bound `<= date(2026,11,14)` as the string `2026-11-14`, and SQLite string comparison put the longer value after it. Switched every range filter (lists + `count_tasks_in_range`) to an exclusive upper bound `< midnight of end+1 day` |
| Files | `backend/app/routes/upcoming_tasks.py` |
| Outcome | This Week 0 → 15, This Month 28 → 29, Next Week 6 → 10 (backend auto-reloads, no migration). Watch for the same `<= date` pattern on other DateTime columns |

---

### SOL-026 — Shared Selector, Time Distribution Picker, 5-Series Trend Charts
| Field | Value |
|-------|-------|
| REQ | REQ-280, REQ-282 (legend highlight split to REQ-283) |
| Date | 2026-10-27 |
| Problem | Detailed Trend Analysis capped selections at 3 only because `TREND_SERIES_COLORS` had 3 colours; the picker was ~170 lines of copy-pasted JSX; Time Distribution could not be narrowed to chosen items |
| Approach | New `components/EntitySelector.tsx` (collapsible chips, optional max, Clear, "N selected" when collapsed) used by the three Detailed Trend pickers and by Time Distribution. Trend charts: 5 colours + per-pick line dashes on the Day chart, max 5 tasks/categories (pillars stay 3), smaller bar labels when >3 series. Time Distribution keeps its own selection per view in localStorage `timedist:selection` (empty = all, no cap); totals, share %, Avg/day and Used recompute for the picked items; picker lists every item, not only those with time this period |
| Files | `frontend/src/components/EntitySelector.tsx` (new), `frontend/src/pages/Analytics.tsx`, `frontend/src/components/TimeDistributionChart.tsx` |
| Outcome | Frontend only. Previously saved 3-item selections still load. Share % in the donut is now relative to the selection. Follow-up (REQ-284): Day chart lines solid; Time Distribution task list now uses the Daily-tab rules (`utils/dailyTabTasks.ts`: active, not NA, not completed on an earlier day) so deleted/unmonitored tasks disappear — their past time no longer counts in Task/One-Time views; one colour per task; table moved closer to the donut |

---

### SOL-025 — Time Distribution: Daily Average, Plan Utilization, Drag-to-Reorder Rows
| Field | Value |
|-------|-------|
| REQ | REQ-279, REQ-281 |
| Date | 2026-10-27 |
| Problem | Time Distribution showed only totals and share-of-total, so a partial week/month looked "low" and there was no way to see progress against the planned time |
| Approach | Table columns Plan/day · Total · Avg/day · Used. Avg/day = total ÷ days elapsed (range already capped at today; weeks start Sunday via `getWeekStart`). Used = avg/day ÷ planned/day (same definition as Detailed Trend Analysis). Baseline for the ▲/▼ delta: previous full period (Week/Month/Year) or the 30 days before the day (Day, shown as "Usual/day"). Year also shows per-week avg. New 🍩 Share / 🎯 Plan toggle: Plan mode draws bars with a 100% marker. Time Waste/Screen Time rows treat the plan as a ceiling (over = red). Rows drag-reorder via `useCustomRowOrder`, saved per view |
| Files | `frontend/src/components/TimeDistributionChart.tsx`, `frontend/src/pages/Analytics.css` |
| Outcome | Frontend only, no migration. Plan/day is the task/category/pillar's *current* allocation, so editing it changes how past periods look. Not yet done: REQ-280 (selector), REQ-282 (5-item cap) |

---

### SOL-020 — Challenges Page Redesign + Daily-Tab Sync & Data-Integrity Fixes
| Field | Value |
|-------|-------|
| REQ | REQ-269, REQ-270 |
| Date | 2026-10-20 |
| Problem | `/challenges` was a single 1,400-line component with minutes-only trackers, no list view, no way to rename completed challenges, expired challenges stuck on "Day 345 of 6", and Daily-tab data not flowing correctly (no streak/day counts, entries outside the window counted, stats endpoint returned 500, Graduate/Repeat broken, goal/project links dropped on create) |
| Approach | Backend: one source of truth `recalculate_challenge()` (window-clamped; Daily tab for `auto_sync`, `challenge_entries` otherwise) called from log/update/create, the Daily-tab hook, and `refresh_active_challenges()` on every list; `build_challenge_metrics()` supplies progress %, on-track status, today's target, pace and a 14-day strip to list / detail / `/today/active`; new `POST /sync` and `POST /{id}/reopen`. Frontend: `pages/Challenges.tsx` + `components/challenges/` (card, list, detail modal, log modal, inline rename, progress ring, day strip). Type-aware one-tap logging (✓ / +1 / amount); synced challenges are read-only for values (notes/mood still editable) |
| Files | `backend/app/services/challenge_service.py`, `backend/app/routes/challenges.py`, `backend/tests/test_challenges.py`, `frontend/src/pages/Challenges.tsx/.css`, `frontend/src/components/challenges/*`, `frontend/src/components/AddChallengeModal.tsx` |
| Outcome | No migration. Expired challenges now flip to Completed/Ended on next load (the two old Nov-2025 challenges became "Ended" and can be Repeated or Reopened). Duration in the form now counts the start day (30 days = 30 calendar days). Count-based "Daily Target" label corrected to "Total Target". Not changed: Today-tab "Done today" on a *synced* challenge no longer counts — the Daily tab alone decides |

---

### SOL-024 — Date Picker Stays Open While Changing Months
| Field | Value |
|-------|-------|
| REQ | REQ-278 |
| Date | 2026-10-24 |
| Problem | In the Misc tab tree and the Today tab sections, pressing a month arrow in the date popup closed it after one click |
| Cause | Chrome fires `change` on month navigation, the page saved and refreshed. `TaskNode` is declared inside `Tasks()`, so every refresh gave it a new component identity and React remounted every row; Today-tab saves also called `loadTasks()` which swapped the whole page for the loading spinner |
| Approach | Module-level stable `TaskNode` wrapper that delegates to the in-render `TaskNodeImpl`; `loadTasks()` shows the spinner only on the first load |
| Files | `frontend/src/pages/Tasks.tsx` |
| Outcome | Refreshes update rows in place so the popup survives. Round 2 (2026-10-24): month arrows past the current month still closed it (a Today task dated after today moves to Misc, removing the row). Added a module-level `DeferredDateInput` used by the auto-saving due-date inputs (Misc/Project trees, Today tab sections): it only saves once the picker is dismissed (page pointer activity, blur or Enter). Round 3 (2026-11-01): `DeferredDateInput` moved to `components/DeferredDateInput.tsx` and applied to the Upcoming tab, whose `loadData()` also no longer swaps the page for the spinner after the first load |

---

### SOL-023 — Drag-to-Prioritise Rows (default stays Pillar → Category)
| Field | Value |
|-------|-------|
| REQ | REQ-277 (closes REQ-204) |
| Date | 2026-10-23 |
| Problem | Rows were locked to a fixed Pillar → Category order; no way to put today's most important rows first |
| Approach | Native HTML5 drag on `<tr>` (no library; rows with inputs/buttons/links start a drag only from non-interactive spots). A saved order is a list of ids per scope in localStorage; no saved list = the old sort is untouched, so "reset" is just deleting the list. New rows not yet in the list go after the dragged ones. Drop indicator is drawn with a DOM attribute, so the 19k-line Tasks page does not re-render while dragging |
| Files | `frontend/src/utils/rowOrder.ts`, `hooks/useCustomRowOrder.ts`, `components/RowOrderResetButton.tsx`, `styles/RowReorder.css`; wired into `pages/Tasks.tsx` (Daily, Projects, Habits), `WeeklyTasks/MonthlyTasks/QuarterlyTasks/YearlyTasks.tsx`, `components/challenges/ChallengeListView.tsx` |
| Outcome | No migration, no backend change. Order is per browser (Docker family machines keep their own). Extended the same day to the Daily "One Time" table, the Today tab sections (one saved list per section via `useCustomRowOrder(scope).rowProps(id, rows, section)`, because ids overlap between tasks/habits/challenges) and `pages/ImportantTasks.tsx` (category headers + task rows). Follow-up if wanted: Goals/Wishes lists, or server-side storage so the order follows the profile across devices |

---

### SOL-022 — Honest Challenge Status ("On Track" must be earned) + Full-Width Calendars
| Field | Value |
|-------|-------|
| REQ | REQ-275, REQ-276 |
| Date | 2026-10-23 |
| Problem | 10 minutes logged toward 60,000 minutes in 70 days (needs 14h 17m/day) showed "On Track". On day 1 expected progress is 0%, and the old tolerance was a flat 15 percentage points — so a long challenge could not be flagged "behind" until ~15% of its length had passed |
| Approach | `build_challenge_metrics`: status from **days behind** the ideal pace (`>1` at risk, `>min(3, max(2, 15% of length))` behind); new `just_started` status while no day has finished and today's quota is not met; `unrealistic_pace` flag when a time target needs >8 h/day (forces Behind); projection computed from finished days only. Frontend: new status in badges/filters/Today tab, "N days behind" and "Needs 14h 17m/day — lower the target or extend the date" messages; hero no longer says "all done today" while a quota is only partly met |
| Files | `backend/app/services/challenge_service.py`, `backend/tests/test_challenges.py` (39 tests), `frontend/src/components/challenges/*`, `frontend/src/pages/Challenges.tsx/.css`, `frontend/src/pages/Tasks.tsx` |
| Outcome | No migration. Existing challenges may change status on next load (stricter and more honest). The 8 h/day ceiling is a constant (`MAX_REALISTIC_MINUTES_PER_DAY`) |

---

### SOL-021 — Daily-Minimum Challenges, Hours Unit, Pace Preview, Compact Calendars
| Field | Value |
|-------|-------|
| REQ | REQ-272, REQ-273, REQ-274 |
| Date | 2026-10-23 |
| Problem | The form could not express "at least 20 pushups every day" (only a total, with catch-up pressure and any non-zero day counting) or "100 hours by Dec 31" (Daily tab logs minutes, so hours needed manual conversion); End Date/Duration were both mandatory; detail modal and list view were bulky |
| Approach | Migration `046_add_daily_target_to_challenges.py` adds `daily_target` + `required_days`. `challenge_service`: `_is_hit()` decides what counts (value ≥ minimum), streaks/completed_days/won-status use hit days, status judged by missed days vs allowed slack, fixed daily target (no catch-up), `_minutes_factor()` converts Daily-tab minutes into hours. Form: unit picker (Hours/Minutes/Other), "How do you win?" radios, optional required days, live pace preview, linked Start/Duration/End. UI: habit-style `MonthCalendar` in the list view's expanded row, compact tiles/grid in the detail modal |
| Files | `backend/migrations/046_add_daily_target_to_challenges.py`, `backend/app/models/models.py`, `backend/app/services/challenge_service.py`, `backend/app/routes/challenges.py`, `backend/tests/test_challenges.py` (33 tests), `frontend/src/components/AddChallengeModal.tsx`, `frontend/src/components/challenges/*`, `frontend/src/pages/Challenges.css` |
| Outcome | Run migration 046 on every machine (Docker: it lives in the mounted migrations folder; backup first). Existing challenges are unchanged (daily_target NULL = classic total mode). A challenge stored in Minutes can be switched to Hours by editing unit + target. A flexible "18 of 20 days" challenge completes as soon as the 18th day counts |

---

### SOL-019 — Compact Completed Page + Graph View + Misc/Project/Dream Filters
| Field | Value |
|-------|-------|
| REQ | REQ-268 |
| Date | 2026-10-20 |
| Problem | Completed page used oversized text/buttons, couldn't filter by task kind (Misc / Project / Dream), listed no dream tasks, and gave no sense of trends |
| Approach | Rewrote page CSS/markup for dense rows (one table per date, pillar sub-rows, icon restore button, category dropdown instead of many chips). Multi-select Type chips filter the list client-side. New `CompletedAnalyticsService` + `GET /api/completed-tasks/analytics` returns daily/weekly/monthly series (stacked by type & pillar), mix, weekday counts and insights (week/month Δ%, streak, best day); recharts + CSS heatmap render it. Streak nudge and delta messaging are the "progress principle" hooks |
| Files | `frontend/src/pages/Completed.tsx/.css`, `frontend/src/components/CompletedCharts.tsx`, `backend/app/routes/completed.py`, `backend/app/services/completed_analytics_service.py` |
| Outcome | Backend auto-reloads (`--reload`); no migration needed. Many old records have date-only timestamps, so the time column is blank for midnight values. Round 3: analytics endpoint now takes `task_types` / `pillar_names` / `category_names` (CSV) and returns per-bucket `by_type/by_pillar/by_category`, filter `options`, and `on_time_pct`; streak/best-day insights dropped |

---

*Last updated: 2026-10-20 | Add entries here whenever a major feature or fix lands*

