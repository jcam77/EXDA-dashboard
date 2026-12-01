"""Project team, part of the project description (Plan/project_description.json).

    "team": {
        "members": [
            {"id": "member-ab12cd", "name": "...", "organisation": "...",
             "roles": ["Test lead", "DAQ operator"],
             "responsibilities": "...",
             "days": {"2026-06-29": "present", "2026-07-02": "absent"}}
        ],
        "notes": "2 Jul: A absent; B covered Safety officer."
    }

- Members keep the order they are given (the order is meaningful: lead first).
- Roles are free terms; STANDARD_ROLES are only suggestions.
- Days on site are recorded per date. A test date with no entry is "not
  confirmed": EXDA never assumes someone was there.
- Campaign dates are every day from the plan's Start to its Deadline, plus
  any run Schedule Date outside that window (see campaign_dates).
"""

from __future__ import annotations

import re
from datetime import date, timedelta

STANDARD_ROLES = (
    "Project lead", "Test lead", "Safety officer", "DAQ operator", "Gas handling",
    "Camera operator", "First aider", "Technician", "Student/observer",
)

MAX_MEMBERS = 50
MAX_ROLES = 12
MAX_ROLE = 60
MAX_NAME = 120
MAX_ORGANISATION = 120
MAX_RESPONSIBILITIES = 1000
MAX_NOTES = 4000
MAX_DAYS = 400
MAX_RANGE_DAYS = 62  # Start..Deadline longer than this is not listed day by day

DAY_STATES = ("present", "absent")
_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class TeamError(ValueError):
    pass


def empty_team():
    return {"members": [], "notes": ""}


def has_content(team):
    return bool(team and (team.get("members") or str(team.get("notes") or "").strip()))


def _text(value, what, limit):
    if value is None:
        return ""
    if not isinstance(value, str):
        raise TeamError(f"{what} must be text.")
    text = value.strip()
    if len(text) > limit:
        raise TeamError(f"{what} is too long (at most {limit} characters).")
    return text


def _iso_date(value):
    """The date for a 'YYYY-MM-DD' text, or None."""
    text = str(value or "").strip()
    if not _DATE_RE.match(text):
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def _roles(value, who):
    if value is None:
        return []
    if not isinstance(value, list):
        raise TeamError(f"The roles of {who} must be a list.")
    roles, seen = [], set()
    for item in value:
        role = " ".join(_text(item, f"A role of {who}", MAX_ROLE).split())
        if not role or role.lower() in seen:
            continue
        seen.add(role.lower())
        roles.append(role)
    if len(roles) > MAX_ROLES:
        raise TeamError(f"{who} has too many roles (at most {MAX_ROLES}).")
    return roles


def _days(value, who):
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise TeamError(f"The days on site of {who} are not valid.")
    if len(value) > MAX_DAYS:
        raise TeamError(f"{who} has too many days on site (at most {MAX_DAYS}).")
    days = {}
    for key, state in value.items():
        if _iso_date(key) is None:
            raise TeamError(f'"{key}" is not a date (YYYY-MM-DD) in the days of {who}.')
        if state not in DAY_STATES:
            raise TeamError(f'The day {key} of {who} must be "present" or "absent".')
        days[str(key)] = state
    return dict(sorted(days.items()))


def validate(value):
    """Clean the team sent by the app; raises TeamError with a readable message."""
    if value is None:
        return empty_team()
    if not isinstance(value, dict):
        raise TeamError("The project team must be an object.")
    members_in = value.get("members") or []
    if not isinstance(members_in, list):
        raise TeamError("The team members must be a list.")
    if len(members_in) > MAX_MEMBERS:
        raise TeamError(f"Too many team members (at most {MAX_MEMBERS}).")
    members, ids = [], set()
    for index, item in enumerate(members_in, start=1):
        if not isinstance(item, dict):
            raise TeamError(f"Team member {index} is not valid.")
        member_id = str(item.get("id") or "")
        if not _ID_RE.match(member_id) or member_id in ids:
            raise TeamError(f"Team member {index} has an invalid id.")
        name = " ".join(_text(item.get("name"), f"The name of team member {index}", MAX_NAME).split())
        if not name:
            raise TeamError(f"Team member {index} needs a name.")
        ids.add(member_id)
        members.append({
            "id": member_id,
            "name": name,
            "organisation": _text(item.get("organisation"), f"The organisation of {name}", MAX_ORGANISATION),
            "roles": _roles(item.get("roles"), name),
            "responsibilities": _text(item.get("responsibilities"), f"The responsibilities of {name}", MAX_RESPONSIBILITIES),
            "days": _days(item.get("days"), name),
        })
    return {"members": members, "notes": _text(value.get("notes"), "The team notes", MAX_NOTES)}


def campaign_dates(experiments, plan_meta=None):
    """Sorted campaign dates ('YYYY-MM-DD') on which people can be on site.

    Every day from the plan's Start to its Deadline (set-up days included), plus
    any run Schedule Date outside that window. Without a usable Start..Deadline
    the runs' Schedule Dates are used, with the Start date when it is set.
    Returns (dates, source): source is 'campaign', 'runs', 'range-too-long' or 'none'.
    """
    found = set()
    for exp in experiments or []:
        meta = exp.get("meta") if isinstance(exp, dict) else None
        day = _iso_date((meta or {}).get("plannedDate"))
        if day:
            found.add(day.isoformat())
    meta = plan_meta or {}
    start, end = _iso_date(meta.get("startDate")), _iso_date(meta.get("deadline"))
    source = "runs"
    if start and end and end >= start:
        span = (end - start).days + 1
        if span <= MAX_RANGE_DAYS:
            found.update((start + timedelta(days=offset)).isoformat() for offset in range(span))
            source = "campaign"
        else:
            source = "range-too-long"
    if source != "campaign" and start:
        found.add(start.isoformat())
    if not found:
        return [], "none"
    return sorted(found), source


def short_day(iso_text):
    """'2026-06-29' -> 'Mon 2026-06-29': the app's date format, with the weekday."""
    day = _iso_date(iso_text)
    if not day:
        return str(iso_text)
    return f"{('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')[day.weekday()]} {day.isoformat()}"


def member_days(member, dates):
    """{'present': [...], 'absent': [...], 'unconfirmed': [...], 'other': [...]} for one member.

    present/absent/unconfirmed are about the test dates; 'other' holds recorded
    dates that are no longer test dates (kept, never dropped).
    """
    days = member.get("days") or {}
    test = set(dates)
    out = {"present": [], "absent": [], "unconfirmed": [], "other": []}
    for day in dates:
        state = days.get(day)
        out[state if state in DAY_STATES else "unconfirmed"].append(day)
    out["other"] = sorted(f"{day} ({state})" for day, state in days.items() if day not in test)
    return out


RESPONSIBLE_ROLES = ("Project lead", "Test lead")
RESPONSIBLE_MISSING = "Not set (add a Project lead or Test lead in Project Description > Project Team)"


def responsible_text(team):
    """Who is responsible, for report headers: the Project lead(s) and Test lead(s) with their roles.

    '' when the team has neither, so the caller shows RESPONSIBLE_MISSING (never a made-up name).
    """
    wanted = {role.lower(): role for role in RESPONSIBLE_ROLES}
    people = []
    for member in (team or {}).get("members") or []:
        roles = [wanted[role.lower()] for role in member.get("roles") or [] if role.lower() in wanted]
        if roles:
            ordered = [role for role in RESPONSIBLE_ROLES if role in roles]
            people.append((RESPONSIBLE_ROLES.index(ordered[0]), f"{member.get('name', '')} ({', '.join(ordered)})"))
    return "; ".join(text for _rank, text in sorted(people, key=lambda item: item[0]))


def export_rows(team, dates):
    """Rows for the Metadata Report: one per member, in the team's order. Dates as YYYY-MM-DD."""
    rows = []
    for position, member in enumerate((team or {}).get("members") or [], start=1):
        days = member_days(member, dates)
        rows.append({
            "position": position,
            "name": member.get("name", ""),
            "organisation": member.get("organisation", ""),
            "roles": ", ".join(member.get("roles") or []),
            "present": ", ".join(days["present"]),
            "absent": ", ".join(days["absent"]),
            "unconfirmed": ", ".join(days["unconfirmed"]),
            "days_summary": f"{len(days['present'])} of {len(dates)}" if dates else "",
            "responsibilities": member.get("responsibilities", ""),
        })
    return rows


def search_text(team):
    parts = []
    for member in (team or {}).get("members") or []:
        parts.extend([member.get("name", ""), member.get("organisation", ""), *(member.get("roles") or [])])
    return " ".join(part for part in parts if part)
