"""Tests for the sub-task hierarchy info added to the Upcoming agenda"""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database.config import Base
from app.models.models import Task
from app.routes.upcoming_tasks import _add_hierarchy


def _session():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(bind=engine)
    return sessionmaker(bind=engine)()


def _task(db, name, parent=None, completed=False):
    task = Task(
        name=name, pillar_id=1, category_id=1, follow_up_frequency="misc", allocated_minutes=30,
        parent_task_id=parent.id if parent else None, is_completed=completed,
    )
    db.add(task)
    db.commit()
    return task


def test_add_hierarchy_reports_ancestors_and_open_subtasks():
    db = _session()
    a = _task(db, "a")
    b = _task(db, "b", a)
    c = _task(db, "c", b)
    _task(db, "done child", b, completed=True)

    # Only the deepest task is "upcoming"; its ancestors are not in the list
    items = [{"id": c.id, "source": "task"}, {"id": b.id, "source": "task"}]
    _add_hierarchy(db, items)
    by_id = {i["id"]: i for i in items}

    assert by_id[c.id]["ancestor_names"] == ["a", "b"]
    assert by_id[c.id]["parent_task_id"] == b.id
    assert by_id[c.id]["open_subtask_count"] == 0
    assert by_id[b.id]["ancestor_names"] == ["a"]
    # c is open, the completed sibling does not count
    assert by_id[b.id]["open_subtask_count"] == 1


def test_add_hierarchy_keeps_sources_apart():
    db = _session()
    a = _task(db, "a")
    items = [{"id": a.id, "source": "task"}, {"id": a.id, "source": "misc_item"}]
    _add_hierarchy(db, items)

    assert items[0]["ancestor_names"] == []
    assert items[1]["open_subtask_count"] == 0
