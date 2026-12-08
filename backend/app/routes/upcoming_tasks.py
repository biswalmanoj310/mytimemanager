"""
API routes for Upcoming Tasks
Displays future tasks across all categories (projects, goals, important, misc, dream)
Excludes daily tasks, habits, and challenges
"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_, func
from datetime import date, datetime, timedelta
from typing import List, Optional
from collections import defaultdict

from app.database.config import get_db
from app.models.models import Task, MiscTaskItem, MiscTaskGroup, Pillar, Category, ProjectTask, Project, DailyTaskStatus, Wish
from app.models.goal import LifeGoal, GoalProject, GoalProjectTaskLink


router = APIRouter(prefix="/api/upcoming-tasks", tags=["upcoming_tasks"])


def _days_old(created_at) -> int:
    """Return how many days ago a task was created (0 if today)."""
    if created_at is None:
        return 0
    try:
        if hasattr(created_at, 'date'):
            created_date = created_at.date()
        else:
            created_date = created_at
        return max(0, (date.today() - created_date).days)
    except Exception:
        return 0


def _age_bucket(days: int) -> str:
    if days <= 7:
        return "le7"
    if days <= 15:
        return "le15"
    if days <= 30:
        return "le30"
    if days <= 60:
        return "le60"
    if days <= 90:
        return "le90"
    return "gt90"


_SOURCE_MODELS = {"task": Task, "project_task": ProjectTask, "misc_item": MiscTaskItem}


def _add_hierarchy(db: Session, items: list) -> None:
    """Add parent_task_id, ancestor_names (root → direct parent) and open_subtask_count to agenda items.

    Sub-tasks live in the same table as their parent, so ids are only unique per source.
    """
    for source, model in _SOURCE_MODELS.items():
        group = [item for item in items if item["source"] == source]
        if not group:
            continue

        # id -> (name, parent_id) for every task and ancestor we touch, fetched one level at a time
        nodes = {}
        wanted = {item["id"] for item in group}
        while wanted:
            rows = db.query(model.id, model.name, model.parent_task_id).filter(model.id.in_(wanted)).all()
            for row in rows:
                nodes[row.id] = (row.name, row.parent_task_id)
            wanted = {row.parent_task_id for row in rows if row.parent_task_id is not None} - set(nodes)

        open_filters = [model.parent_task_id.in_([item["id"] for item in group]), model.is_completed == False]
        if model is Task:
            open_filters.append(Task.is_active == True)
        open_counts = dict(
            db.query(model.parent_task_id, func.count(model.id)).filter(*open_filters).group_by(model.parent_task_id).all()
        )

        for item in group:
            ancestors = []
            seen = {item["id"]}
            parent_id = nodes.get(item["id"], (None, None))[1]
            while parent_id is not None and parent_id not in seen and parent_id in nodes:
                seen.add(parent_id)
                name, next_parent = nodes[parent_id]
                ancestors.append(name)
                parent_id = next_parent
            item["parent_task_id"] = nodes.get(item["id"], (None, None))[1]
            item["ancestor_names"] = list(reversed(ancestors))
            item["open_subtask_count"] = open_counts.get(item["id"], 0)


@router.get("/")
def get_upcoming_tasks(
    month: Optional[int] = Query(None, description="Month number (1-12)"),
    year: Optional[int] = Query(None, description="Year (e.g., 2026)"),
    view: str = Query("month", description="View type: 'agenda' (everything dated, overdue included), 'overdue', 'this_week', 'this_month', 'week' (next week), 'month', or 'all'"),
    db: Session = Depends(get_db)
):
    """
    Get all upcoming tasks grouped by pillar and type.
    Excludes daily tasks, habits, and challenges.
    Returns tasks from Important, Projects (Goals), and Misc categories.
    """
    
    today = date.today()

    # Calendar weeks run Sunday to Saturday
    this_week_start = today - timedelta(days=(today.weekday() + 1) % 7)
    this_week_end = this_week_start + timedelta(days=6)
    next_week_start = this_week_start + timedelta(days=7)
    next_week_end = next_week_start + timedelta(days=6)
    this_month_start = today.replace(day=1)
    this_month_end = (this_month_start + timedelta(days=32)).replace(day=1) - timedelta(days=1)
    overdue_start = date(2000, 1, 1)
    overdue_end = today - timedelta(days=1)

    # Determine date range based on view type
    if view == "agenda":
        # Every dated, open task: overdue + all future. The client buckets them into agenda sections
        start_date = overdue_start
        end_date = date(2099, 12, 31)
    elif view == "overdue":
        start_date = overdue_start
        end_date = overdue_end
    elif view == "this_week":
        # Includes overdue items that fall inside this calendar week
        start_date = this_week_start
        end_date = this_week_end
    elif view == "this_month":
        start_date = this_month_start
        end_date = this_month_end
    elif view == "week":
        # Next calendar week
        start_date = next_week_start
        end_date = next_week_end
    elif view == "all":
        # All future tasks
        start_date = today + timedelta(days=1)  # Tomorrow
        end_date = date(2099, 12, 31)  # Far future
    else:
        # Month view
        if month and year:
            # Specific month
            start_date = date(year, month, 1)
            
            # If selected month is current month, start from today instead of 1st
            if year == today.year and month == today.month:
                start_date = today + timedelta(days=1)  # Tomorrow
            
            # If start date is in the past, start from tomorrow
            if start_date < today:
                start_date = today + timedelta(days=1)
            
            # Last day of the month
            if month == 12:
                end_date = date(year + 1, 1, 1) - timedelta(days=1)
            else:
                end_date = date(year, month + 1, 1) - timedelta(days=1)
        else:
            # Next month by default
            next_month = today.replace(day=1) + timedelta(days=32)
            start_date = next_month.replace(day=1)
            # Last day of next month
            if start_date.month == 12:
                end_date = date(start_date.year + 1, 1, 1) - timedelta(days=1)
            else:
                end_date = date(start_date.year, start_date.month + 1, 1) - timedelta(days=1)
    
    # due_date columns are DateTime (stored as 'YYYY-MM-DD 00:00:00.000000'). Comparing against a bare
    # date string with <= drops tasks due on the last day of the range, so use an exclusive upper bound.
    end_exclusive = datetime.combine(end_date + timedelta(days=1), datetime.min.time())

    result = {
        "view": view,
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "project_tasks": [],
        "goal_tasks": [],
        "important_tasks": [],
        "misc_tasks": [],
        "dream_tasks": [],
        "tasks": [],
        "available_months": [],
        "all_tasks_count": 0,  # Will be calculated at the end
        "age_distribution": {
            "le7": 0, "le15": 0, "le30": 0,
            "le60": 0, "le90": 0, "gt90": 0
        },
        "longest_tasks": []
    }
    
    # The agenda only lists one-off work that disappears once done: repeating tasks (weekly/monthly/
    # quarterly/yearly) and anything linked to a dream are left out.
    agenda = view == "agenda"
    one_off_frequencies = ['today', 'one_time', 'misc', 'project_task']

    # 1. Important Tasks (from Task model)
    # Exclude: daily tasks, habits, challenges, misc tasks, and tasks monitored as daily
    # Get all task IDs that are monitored as daily tasks
    daily_monitored_task_ids = db.query(DailyTaskStatus.task_id).distinct().all()
    daily_monitored_task_ids = [tid[0] for tid in daily_monitored_task_ids]
    
    important_tasks_query = db.query(Task).filter(
        Task.follow_up_frequency.notin_(['daily', 'habit', 'challenge', 'misc']),
        Task.due_date.isnot(None),
        Task.due_date >= start_date,
        Task.due_date < end_exclusive,
        Task.is_completed == False,
        Task.is_active == True,
        ~Task.name.like('Daily:%')  # Exclude tasks with "Daily:" prefix
    )
    
    # Exclude tasks that are monitored as daily
    if daily_monitored_task_ids:
        important_tasks_query = important_tasks_query.filter(~Task.id.in_(daily_monitored_task_ids))
    
    if agenda:
        important_tasks_query = important_tasks_query.filter(
            Task.follow_up_frequency.in_(one_off_frequencies),
            Task.related_wish_id.is_(None)
        )

    important_tasks = [] if view == "overdue" else important_tasks_query.all()
    
    for task in important_tasks:
        age = _days_old(task.created_at)
        result["important_tasks"].append({
            "id": task.id,
            "source": "task",
            "kind": "important",
            "name": task.name,
            "description": task.description,
            "due_date": task.due_date.isoformat() if task.due_date else None,
            "priority": task.priority,
            "category_name": task.category.name if task.category else None,
            "frequency": task.follow_up_frequency,
            "allocated_minutes": task.allocated_minutes,
            "task_type": task.task_type if task.task_type else None,
            "created_at": task.created_at.isoformat() if task.created_at else None,
            "days_old": age,
            "postpone_count": task.postpone_count or 0
        })
        result["age_distribution"][_age_bucket(age)] += 1
    
    # 2. Project Tasks (both standalone projects and goal projects)
    project_tasks = db.query(ProjectTask).join(
        Project, ProjectTask.project_id == Project.id
    ).filter(
        ProjectTask.due_date.isnot(None),
        ProjectTask.due_date >= start_date,
        ProjectTask.due_date < end_exclusive,
        ProjectTask.is_completed == False
    ).all()
    
    for task in project_tasks:
        project = task.project
        age = _days_old(task.created_at)
        result["project_tasks"].append({
            "id": task.id,
            "source": "project_task",
            "kind": "project",
            "name": task.name,
            "description": task.description,
            "due_date": task.due_date.isoformat() if task.due_date else None,
            "priority": task.priority_new or 10,
            "project_name": project.name if project else None,
            "allocated_minutes": task.allocated_minutes,
            "created_at": task.created_at.isoformat() if task.created_at else None,
            "days_old": age,
            "postpone_count": task.postpone_count if hasattr(task, 'postpone_count') else 0
        })
        result["age_distribution"][_age_bucket(age)] += 1
    
    # 3. Goal-linked Tasks (via GoalProjectTaskLink)
    goal_task_links_query = db.query(GoalProjectTaskLink).join(
        GoalProject, GoalProjectTaskLink.goal_project_id == GoalProject.id
    ).join(
        LifeGoal, GoalProject.goal_id == LifeGoal.id
    ).join(
        Task, GoalProjectTaskLink.task_id == Task.id
    ).filter(
        Task.due_date.isnot(None),
        Task.due_date >= start_date,
        Task.due_date < end_exclusive,
        Task.is_completed == False,
        ~Task.name.like('Daily:%')  # Exclude tasks with "Daily:" prefix
    )
    
    # Exclude tasks that are monitored as daily
    if daily_monitored_task_ids:
        goal_task_links_query = goal_task_links_query.filter(~Task.id.in_(daily_monitored_task_ids))
    
    if agenda:
        goal_task_links_query = goal_task_links_query.filter(
            Task.follow_up_frequency.in_(one_off_frequencies),
            Task.related_wish_id.is_(None)
        )

    goal_task_links = goal_task_links_query.all()
    
    for link in goal_task_links:
        task = link.task
        goal_project = link.goal_project
        goal = goal_project.goal if goal_project else None
        age = _days_old(task.created_at)
        result["goal_tasks"].append({
            "id": task.id,
            "source": "task",
            "kind": "goal",
            "name": task.name,
            "description": task.description,
            "due_date": task.due_date.isoformat() if task.due_date else None,
            "priority": task.priority,
            "project_name": goal_project.name if goal_project else None,
            "goal_name": goal.name if goal else None,
            "category_name": goal.category.name if goal and goal.category else None,
            "created_at": task.created_at.isoformat() if task.created_at else None,
            "days_old": age,
            "postpone_count": task.postpone_count or 0
        })
        result["age_distribution"][_age_bucket(age)] += 1
    
    # 4. Misc Tasks (from misc_task_items table)
    misc_tasks = db.query(MiscTaskItem).join(
        MiscTaskGroup, MiscTaskItem.group_id == MiscTaskGroup.id
    ).filter(
        MiscTaskItem.due_date.isnot(None),
        MiscTaskItem.due_date >= start_date,
        MiscTaskItem.due_date < end_exclusive,
        MiscTaskItem.is_completed == False
    ).all()
    
    for task in misc_tasks:
        group = task.misc_task_group
        result["misc_tasks"].append({
            "id": task.id,
            "source": "misc_item",
            "kind": "misc",
            "name": task.name,
            "description": task.description,
            "due_date": task.due_date.isoformat() if task.due_date else None,
            "priority": task.priority,
            "group_name": group.name if group else None,
            "category_name": group.category.name if group and group.category else None,
            "created_at": task.created_at.isoformat() if task.created_at else None,
            "days_old": _days_old(task.created_at),
            "postpone_count": task.postpone_count if hasattr(task, 'postpone_count') else 0
        })
    
    # Also query tasks with follow_up_frequency='misc' from tasks table
    misc_frequency_query = db.query(Task).filter(
        Task.due_date.isnot(None),
        Task.due_date >= start_date,
        Task.due_date < end_exclusive,
        Task.is_completed == False,
        Task.follow_up_frequency == 'misc'
    )
    if agenda:
        misc_frequency_query = misc_frequency_query.filter(Task.related_wish_id.is_(None))
    misc_frequency_tasks = misc_frequency_query.all()
    
    for task in misc_frequency_tasks:
        age = _days_old(task.created_at)
        result["misc_tasks"].append({
            "id": task.id,
            "source": "task",
            "kind": "misc",
            "name": task.name,
            "description": task.description,
            "due_date": task.due_date.isoformat() if task.due_date else None,
            "priority": task.priority,
            "category_name": task.category.name if task.category else None,
            "created_at": task.created_at.isoformat() if task.created_at else None,
            "days_old": age,
            "postpone_count": task.postpone_count or 0
        })
        result["age_distribution"][_age_bucket(age)] += 1

    # 5. Dream Tasks (tasks linked to a Wish/Dream via related_wish_id)
    dream_tasks_query = db.query(Task).filter(
        Task.related_wish_id.isnot(None),
        Task.due_date.isnot(None),
        Task.due_date >= start_date,
        Task.due_date < end_exclusive,
        Task.is_completed == False,
        Task.is_active == True
    )
    dream_tasks = [] if agenda else dream_tasks_query.all()

    for task in dream_tasks:
        age = _days_old(task.created_at)
        wish = db.query(Wish).filter(Wish.id == task.related_wish_id).first()
        result["dream_tasks"].append({
            "id": task.id,
            "source": "task",
            "kind": "dream",
            "name": task.name,
            "description": task.description,
            "due_date": task.due_date.isoformat() if task.due_date else None,
            "priority": task.priority,
            "category_name": task.category.name if task.category else None,
            "wish_title": wish.title if wish else None,
            "created_at": task.created_at.isoformat() if task.created_at else None,
            "days_old": age,
            "postpone_count": task.postpone_count or 0
        })
        result["age_distribution"][_age_bucket(age)] += 1
    
    if view == "agenda":
        # One flat list, one row per underlying task. A task can match several groups (e.g. a goal task
        # that is also "important"), so the most specific kind wins.
        flat = []
        seen = set()
        for group in ("goal_tasks", "dream_tasks", "project_tasks", "misc_tasks", "important_tasks"):
            for item in result[group]:
                key = (item["source"], item["id"])
                if key in seen:
                    continue
                seen.add(key)
                flat.append(item)
        flat.sort(key=lambda t: (t["due_date"] or "", t["name"].lower()))
        _add_hierarchy(db, flat)
        result["tasks"] = flat
        result["age_distribution"] = {k: 0 for k in result["age_distribution"]}
        for item in flat:
            result["age_distribution"][_age_bucket(item.get("days_old", 0))] += 1

    # Compute top-5 oldest tasks across all sections (for "Longest Waiting" panel)
    all_upcoming_tasks_flat = (
        result["important_tasks"]
        + result["goal_tasks"]
        + result["misc_tasks"]
        + result["dream_tasks"]
    )
    # project_tasks come from ProjectTask model - add them separately with days_old
    for pt in result["project_tasks"]:
        if "days_old" not in pt:
            pt["days_old"] = 0
    all_upcoming_tasks_flat += result["project_tasks"]

    if view == "agenda":
        all_upcoming_tasks_flat = result["tasks"]

    sorted_by_age = sorted(all_upcoming_tasks_flat, key=lambda t: t.get("days_old", 0), reverse=True)
    result["longest_tasks"] = sorted_by_age[:5]

    # Calculate available months (months that have tasks)
    # Query all tasks with future due dates
    all_future_important = db.query(Task.due_date).filter(
        Task.follow_up_frequency != 'daily',
        Task.due_date > today,
        Task.is_completed == False,
        Task.is_active == True,
        Task.due_date.isnot(None)
    ).all()
    
    all_future_project_tasks = db.query(ProjectTask.due_date).filter(
        ProjectTask.due_date > today,
        ProjectTask.is_completed == False,
        ProjectTask.due_date.isnot(None)
    ).all()
    
    all_future_goal_tasks = db.query(Task.due_date).join(
        GoalProjectTaskLink, Task.id == GoalProjectTaskLink.task_id
    ).filter(
        Task.due_date > today,
        Task.is_completed == False,
        Task.due_date.isnot(None)
    ).all()
    
    all_future_misc = db.query(MiscTaskItem.due_date).filter(
        MiscTaskItem.due_date > today,
        MiscTaskItem.is_completed == False,
        MiscTaskItem.due_date.isnot(None)
    ).all()
    
    # Collect unique year-month combinations
    months_set = set()
    for (due_date,) in all_future_important + all_future_project_tasks + all_future_goal_tasks + all_future_misc:
        if due_date:
            months_set.add((due_date.year, due_date.month))
    
    # Define count_tasks_in_range function first
    def count_tasks_in_range(start, end, include_important=True):
        count = 0
        end = datetime.combine(end + timedelta(days=1), datetime.min.time())  # exclusive upper bound
        # Important tasks (excluding daily, habits, challenges, misc frequency, and Daily: prefix)
        count += db.query(Task).filter(
            Task.follow_up_frequency.notin_(['daily', 'habit', 'challenge', 'misc']),
            Task.due_date >= start,
            Task.due_date < end,
            Task.is_completed == False,
            Task.is_active == True,
            Task.due_date.isnot(None),
            ~Task.name.like('Daily:%')
        ).count() if include_important else 0
        # Project tasks
        count += db.query(ProjectTask).filter(
            ProjectTask.due_date >= start,
            ProjectTask.due_date < end,
            ProjectTask.is_completed == False,
            ProjectTask.due_date.isnot(None)
        ).count()
        # Goal tasks (excluding Daily: prefix)
        count += db.query(Task).join(
            GoalProjectTaskLink, Task.id == GoalProjectTaskLink.task_id
        ).filter(
            Task.due_date >= start,
            Task.due_date < end,
            Task.is_completed == False,
            Task.due_date.isnot(None),
            ~Task.name.like('Daily:%')
        ).count()
        # Misc tasks from misc_task_items
        count += db.query(MiscTaskItem).filter(
            MiscTaskItem.due_date >= start,
            MiscTaskItem.due_date < end,
            MiscTaskItem.is_completed == False,
            MiscTaskItem.due_date.isnot(None)
        ).count()
        # Misc tasks from tasks table with follow_up_frequency='misc'
        count += db.query(Task).filter(
            Task.follow_up_frequency == 'misc',
            Task.due_date >= start,
            Task.due_date < end,
            Task.is_completed == False,
            Task.due_date.isnot(None)
        ).count()
        return count
    
    # Sort and format with task counts for each month
    sorted_months = sorted(list(months_set))
    result["available_months"] = []
    
    for y, m in sorted_months:
        # Calculate start and end of this month
        month_start = date(y, m, 1)
        if m == 12:
            month_end = date(y, 12, 31)
        else:
            month_end = date(y, m + 1, 1) - timedelta(days=1)
        
        # Count tasks for this month
        task_count = count_tasks_in_range(month_start, month_end)
        
        result["available_months"].append({
            "year": y,
            "month": m,
            "label": date(y, m, 1).strftime("%B %Y"),
            "count": task_count
        })
    
    # Next month calculation
    if today.month == 12:
        next_month_start = date(today.year + 1, 1, 1)
        next_month_end = date(today.year + 1, 1, 31)
    else:
        next_month_start = date(today.year, today.month + 1, 1)
        # Calculate last day of next month
        if today.month + 1 == 12:
            next_month_end = date(today.year, 12, 31)
        else:
            next_month_end = date(today.year, today.month + 2, 1) - timedelta(days=1)
    
    result["overdue_count"] = count_tasks_in_range(overdue_start, overdue_end, include_important=False)
    result["this_week_count"] = count_tasks_in_range(this_week_start, this_week_end)
    result["this_month_count"] = count_tasks_in_range(this_month_start, this_month_end)
    result["next_week_count"] = count_tasks_in_range(next_week_start, next_week_end)
    result["next_month_count"] = count_tasks_in_range(next_month_start, next_month_end)
    
    # Calculate total count of all future tasks (for "All Tasks" button)
    all_tasks_start = today + timedelta(days=1)
    all_tasks_end = date(2099, 12, 31)
    result["all_tasks_count"] = count_tasks_in_range(all_tasks_start, all_tasks_end)
    
    return result
